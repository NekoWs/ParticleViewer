import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFormulaDraft, formulaAt, parseCommand } from '../src/command/parse.ts'
import { formulaParameters, sampleFormula } from '../src/command/formula-curves.ts'

test('the formula inspector uses the command expression program and groups component and intermediate curves', () => {
  const source = '/pdraw draw circle\nthen expression local 40\n"u=i/max(1,n-1); pos=vec3(6*u-3,sin(t/100),0); color=color(u,0.8,1,0.9); scale=2"'
  const formula = formulaAt(source, source.indexOf('sin'))!
  const layout = formulaParameters(formula, 150, 160)
  assert.deepEqual(layout.axes, ['t', 'i', 'n'])
  assert.equal(layout.parameters.find(parameter => parameter.name === 't')?.value, 150)
  const curves = sampleFormula(formula, 'i', 0, 4, { t: 0, n: 5 }, 5)
  assert.deepEqual(curves.series.find(series => series.name === 'pos.x')?.values, [-3, -1.5, 0, 1.5, 3])
  assert.deepEqual(curves.series.find(series => series.name === 'color.r')?.values, [0, .25, .5, .75, 1])
  assert.deepEqual(curves.series.find(series => series.name === 'u')?.values, [0, .25, .5, .75, 1])
  assert.deepEqual(curves.series.find(series => series.name === 'scale')?.values, [2, 2, 2, 2, 2])
})

test('formula positions resolve in multi-command input and non-finite samples remain gaps', () => {
  const source = '/pdraw draw dot\n/pdraw draw expr count 3 "vec3(1/(u-0.5),u,0)"'
  const formula = formulaAt(source, source.indexOf('1/('))!
  assert.equal(formula.from, source.indexOf('"'))
  const curves = sampleFormula(formula, 'u', 0, 1, { n: 3 }, 3)
  assert.deepEqual(curves.series[0].values, [-2, null, 2])
  assert.deepEqual(curves.series[1].values, [0, .5, 1])
  assert.equal(formulaAt(source, source.indexOf('count')), undefined)
})

test('compose curves plot every vector component driven by the draw sample position', () => {
  const source = `/pdraw particle compose wave at ~ ~ ~ {
    repeat 2 as row {
      draw curve (vec3(12*sample.u, sin(2*PI*sample.u), 0)) render ribbon samples 81
    }
  }`
  const formula = formulaAt(source, source.indexOf('vec3'))!
  const model = formulaParameters(formula, 0, 162)
  assert.deepEqual(model.axes, ['sample.u'])
  assert.equal(model.parameters.find(parameter => parameter.name === 'sample.count')?.value, 81)
  const curves = sampleFormula(formula, model.axes[0], 0, 1, {}, 5)
  assert.deepEqual(curves.series.map(series => series.name), ['value.x', 'value.y', 'value.z'])
  assert.deepEqual(curves.series[0].values, [0, 3, 6, 9, 12])
  assert.deepEqual(curves.series[1].values, [0, .25, .5, .75, 1].map(u => Math.sin(2 * Math.PI * u)))
  assert.deepEqual(curves.series[2].values, [0, 0, 0, 0, 0])
  assert.equal(curves.failures, 0)
})

test('structured time tracks the time axis and draw sample coordinates are separate from particle coordinates', () => {
  const source = `/pdraw particle compose wave at ~ ~ ~ {
    draw curve (vec3(t + time.ms + 1000*time.s + sample.u, i + sample.index, n + sample.count)) render points samples 5
  }`
  const formula = formulaAt(source, source.indexOf('vec3'))!
  const model = formulaParameters(formula, 500, 81)
  assert.deepEqual(model.axes, ['t', 'sample.u', 'i', 'sample.index', 'n', 'sample.count'])
  const defaults = Object.fromEntries(model.parameters.map(parameter => [parameter.name, parameter.value]))
  const curves = sampleFormula(formula, 'sample.index', 0, 4, { ...defaults, i: 40 }, 3)
  assert.deepEqual(curves.series.map(series => series.values), [[1500, 1500.5, 1501], [40, 42, 44], [86, 86, 86]])
  const time = sampleFormula(formula, 't', 0, 1000, { ...defaults, 'sample.u': .5 }, 3)
  assert.deepEqual(time.series[0].values, [.5, 1500.5, 3000.5])
})

test('path turns and repeat group members are available as editable parameters', () => {
  const source = `/pdraw particle compose wave at ~ ~ ~ {
    path circle radius (2)
    repeat 2 as ring {
      draw path from (0) to (1) offset local.y (path /* turns */ .u + ring.index / ring.count)
        render ribbon samples 5
    }
  }`
  const formula = formulaAt(source, source.indexOf('path /* turns */'))!
  const model = formulaParameters(formula, 0, 10)
  assert.deepEqual(model.axes, ['path.u', 'ring.index', 'ring.count'])
  const fixed = Object.fromEntries(model.parameters.map(parameter => [parameter.name, parameter.value]))
  const curves = sampleFormula(formula, 'path.u', -.5, .5, { ...fixed, 'ring.index': 1, 'ring.count': 2 }, 3)
  assert.deepEqual(curves.series[0].values, [0, .5, 1])
})

test('nested input components preserve their siblings and unrelated vectors', () => {
  const source = `/pdraw particle emitter wave at ~ ~ ~ {
    emit burst count 1
    frame { pos = vec3(sample.uv.u + sample.uv.v, initial.pos.x + seed.pos.x, initial.pos.y); }
  }`
  const formula = formulaAt(source, source.indexOf('vec3'))!
  assert.deepEqual(formulaParameters(formula, 0, 1).axes,
    ['sample.uv.u', 'sample.uv.v', 'initial.pos.x', 'seed.pos.x', 'initial.pos.y'])
  const curves = sampleFormula(formula, 'initial.pos.x', 0, 4, {
    'sample.uv.u': .125, 'sample.uv.v': .25, 'seed.pos.x': 1, 'initial.pos.y': -2,
  }, 3)
  assert.deepEqual(curves.series.map(series => series.values), [[.375, .375, .375], [1, 3, 5], [-2, -2, -2]])
})

test('emitter template bodies highlight the source and keep parameter references in formula edits', () => {
  const source = '/pdraw draw dot\n/pdraw particle template wave param angle "t/100"\n' +
    '  let height "sin({angle})+1"\n  spawn set y "height" dryrun'
  const parsed = parseCommand(source)
  assert.equal(parsed.issue, undefined)
  for (const [token, kind] of [['let', 'keyword'], ['sin', 'function'], ['{angle}', 'variable'], ['+', 'operator'], ['1', 'number']]) {
    const from = source.indexOf(token, source.indexOf('let '))
    assert.ok(parsed.spans.some(span => span.from === from && span.to === from + token.length && span.kind === kind), token)
  }
  const formula = formulaAt(source, source.indexOf('sin'))!
  assert.equal(formula.source, 'sin({angle})+1')
  assert.deepEqual(formulaParameters(formula, 0, 1).axes, ['t'])
  assert.equal(formula.evaluate?.({ t: 0 }), 1)
  const draft = compileFormulaDraft(source, formula, 'cos({angle})+2')
  assert.equal(draft.formula?.source, 'cos({angle})+2')
  assert.equal(draft.formula?.evaluate?.({ t: 0 }), 3)
  assert.equal(compileFormulaDraft(source, formula, 'sin(').issue?.key, 'issue.formula')
})

test('emitter template overrides highlight inherited options and resolve local parameter values', () => {
  const source = '/pdraw particle template wave param rate 3 param angle "t/100"\n' +
    '  with variable shift 0 rate 1\n' +
    '/pdraw particle use wave as left arg angle "t/200"\n' +
    '  without rate rate {rate} update set shift "sin({angle})" look color #FF0000 burst instanced'
  const parsed = parseCommand(source)
  assert.equal(parsed.issue, undefined)
  const from = source.indexOf('without')
  for (const [token, kind] of [['without', 'keyword'], ['{rate}', 'number'], ['sin', 'function'],
    ['{angle}', 'variable'], ['#FF0000', 'color'], ['instanced', 'keyword']]) {
    assert.ok(parsed.spans.some(span => span.from >= from && source.slice(span.from, span.to) === token && span.kind === kind), token)
  }
  const formula = formulaAt(source, source.indexOf('sin'))!
  assert.equal(formula.source, 'sin({angle})')
  assert.equal(formula.evaluate?.({ t: 100 * Math.PI }), 1)
})

test('formula edits preview in their command context and replace only the targeted argument', () => {
  const source = '/pdraw draw dot\n/pdraw draw circle then expression local 4 pos=vec3(i,0,0)\n/pdraw draw dot'
  const original = formulaAt(source, source.indexOf('vec3'))!
  const invalid = compileFormulaDraft(source, original, 'pos=vec3(')
  assert.equal(invalid.formula?.evaluate, undefined)
  assert.equal(invalid.issue?.kind, 'error')
  const text = 'pos=vec3(2*i,0,0);\nscale=2'
  const draft = compileFormulaDraft(source, original, text)
  assert.equal(draft.formula?.source, text)
  assert.deepEqual(draft.formula?.evaluate?.({ i: 3 }), { pos: [6, 0, 0], scale: 2 })
  const updated = source.slice(0, original.from) + draft.insert + source.slice(original.to)
  assert.equal(updated, '/pdraw draw dot\n/pdraw draw circle then expression local 4 "pos=vec3(2*i,0,0);\\nscale=2"\n/pdraw draw dot')
  assert.equal(parseCommand(updated).issue, undefined)
  const quoted = compileFormulaDraft(updated, draft.formula!, 'pos=vec3(i,0,0) /* "draft" */')
  assert.equal(quoted.formula?.source, 'pos=vec3(i,0,0) /* "draft" */')
  assert.ok(quoted.formula?.evaluate)
})

test('the formula inspector edits an assignment without quoting or changing the rest of the block', () => {
  const source = 'pdraw particle template wave param height 2 spawn { pos.y = {height} + 1; scale = 1 }'
  const original = formulaAt(source, source.indexOf('{height}'))!
  assert.equal(original.evaluate?.({}), 3)
  const draft = compileFormulaDraft(source, original, '{height} * 3')
  assert.equal(draft.insert, '{height} * 3')
  assert.equal(draft.formula?.evaluate?.({}), 6)
  assert.equal(draft.issue, undefined)
  assert.equal(compileFormulaDraft(source, original, '1; pos.x = 4').issue?.key, 'issue.formula')
})
