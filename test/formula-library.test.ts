import assert from 'node:assert/strict'
import test from 'node:test'
import { composePackedSampleProgram } from '../src/command/compose.ts'
import { compileFormula, evaluateFormula, FormulaSlotLayout } from '../src/command/formula.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

// Mirrored by ParticleDrawing's dedicated-server self-test through the game dispatcher.
const flat = 'pdraw particle emitter formula_library_flat at 0.0 0.0 0.0 sample count 3 ' +
  'both { pos = vec3(length(vec2(3,u*4)), math.hypot(3,4) + distance(vec2(0,0),vec2(3,4)), ' +
  'hypot(2,3,6) + math.distance(vec3(0,0,0),vec3(2,3,6))); color = mix(hsv(u - 1/3,1,1), math.rgb(0,0,0), 0); } life 20 burst'
const ribbon = 'pdraw particle compose formula_library_ribbon at 10.0 20.0 30.0 { ' +
  'draw curve math.bezier(vec3(0,0,0), vec3(0,2,time.s), vec3(2,2,time.s), vec3(2,0,0), sample.u) ' +
  'render ribbon max_gap 0.05 { look { color = math.hsv(-sample.u,1,1); alpha = 0.5; } }; life 20; }'

test('flat emitter formula library matches the dedicated-server particles', () => {
  const { command, issue } = parseCommand(flat)
  assert.ok(command, JSON.stringify(issue))
  const preview = createPreview(command)
  for (const tick of [0, 4, 19]) {
    const { points, count } = preview.frame(tick)
    assert.equal(count, 3)
    assert.deepEqual(points.map(point => point.position), [[3, 10, 14], [Math.sqrt(13), 10, 14], [5, 10, 14]])
    assert.deepEqual(points.map(point => point.color), [[0, 0, 1, 1], [1, 1, 0, 1], [0, 0, 1, 1]])
    assert.deepEqual(points.map(point => point.life), [20, 20, 20])
  }
  assert.equal(preview.frame(20).count, 0)
  const invalid = parseCommand('pdraw particle emitter formula_library_invalid at 0.0 0.0 0.0 sample count 1 ' +
    'both { pos.x = distance(vec2(0,0), vec3(0,0,0)); } life 20 burst')
  assert.equal(invalid.issue?.key, 'issue.formulaArguments')
})

test('the packed adaptive Bézier ribbon matches the dedicated-server particles', () => {
  const { command, issue } = parseCommand(ribbon)
  assert.ok(command, JSON.stringify(issue))
  assert.equal(command.kind, 'compose')
  assert.ok(composePackedSampleProgram(command.emitters[0]))
  const parameters = Array.from({ length: 129 }, (_, i) => i)
    .filter(i => i % 2 === 0 || i <= 47 || i >= 81).map(i => i / 128)
  const preview = createPreview(command)
  for (const tick of [0, 4, 19]) {
    const { segments, count } = preview.frame(tick)
    assert.equal(count, 113)
    assert.equal(segments.length, 112)
    const particles = [segments[0].from, ...segments.map(segment => segment.to)]
    for (const [index, point] of particles.entries()) {
      const u = parameters[index], v = 1 - u
      const expected = [10 + 6 * v * u * u + 2 * u * u * u, 20 + 6 * v * u, 30 + 3 * v * u * tick / 20]
      assert.ok(point.position.every((value, axis) => Math.abs(value - expected[axis]) < 1e-12), `${tick}/${index}: ${point.position}`)
      const sector = ((1 - u) * 6) % 6, f = sector % 1
      const rgb = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][Math.floor(sector)]
      assert.deepEqual(point.color, [...rgb, 0.5], `${tick}/${index}`)
      assert.equal(point.life, 20)
    }
  }
  assert.equal(preview.frame(20).count, 0)
})

test('slot formulas cover HSV primaries, vector dimensions and Bézier extrapolation', () => {
  const cases = [
    ['hsv(0,1,1)', [1, 0, 0]], ['math.hsv(1/3,1,1)', [0, 1, 0]], ['hsv(2/3,1,1)', [0, 0, 1]],
    ['hsv(-0.5,2,1.2)', [0, 1, 1]], ['math.hsv(1.5,-1,0.5)', [0.5, 0.5, 0.5]],
    ['hypot(1e200,1e200)', Infinity], ['math.length(vec4(1,2,2,4))', 5],
    ['distance(vec4(1,2,2,4),vec4(0))', 5], ['bezier(0,1,4,t)', 12],
    ['math.bezier(vec2(0),vec2(1),vec2(4),t)', [12, 12]], ['bezier(vec4(0),vec4(1),vec4(2),vec4(3),t)', [6, 6, 6, 6]],
  ] as const
  const slots = new FormulaSlotLayout(new Set(['t']))
  for (const [source, expected] of cases) {
    const formula = compileFormula(source)
    const compiled = slots.bind(formula)
    assert.notEqual(compiled, formula, source)
    assert.deepEqual(formula({ t: 2 }), expected, source)
    assert.deepEqual(compiled(slots.attach({ t: 2 })), expected, source)
  }
  for (const invalid of ['length(1)', 'distance(1,2)', 'math.distance(vec2(0),vec3(0))',
    'bezier(vec2(0),1,vec2(2),0.5)', 'hsv(vec2(1),1,1)', 'length(color(0,0,0,1))']) {
    assert.throws(() => compileFormula(invalid), { key: 'issue.formulaArguments' })
  }
  const distance = slots.bind(compileFormula('distance(a,b)'))
  assert.throws(() => evaluateFormula(distance, slots.attach({ a: [1, 2], b: [1, 2, 3] }), 'value'), { key: 'issue.formulaResult' })
})

test('packed compose carries vec2 and vec4 Bézier bindings as component slots', () => {
  const { command, issue } = parseCommand('pdraw particle compose vector_slots at 0.0 0.0 0.0 { ' +
    'let planar = bezier(vec2(0,0), vec2(2,0), vec2(4,0), sample.u); ' +
    'let four = bezier(vec4(0,0,0,0), vec4(0,0,0,1), vec4(0,0,0,2), vec4(0,0,0,3), sample.u); ' +
    'draw curve vec3(length(planar), distance(four, vec4(0,0,0,0)), four.w) render points samples 3; }')
  assert.ok(command, JSON.stringify(issue))
  assert.equal(command.kind, 'compose')
  assert.ok(composePackedSampleProgram(command.emitters[0]))
  assert.deepEqual(createPreview(command).frame(0).points.map(point => point.position), [[0, 0, 0], [2, 1.5, 1.5], [4, 3, 3]])
})
