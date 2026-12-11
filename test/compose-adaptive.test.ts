import assert from 'node:assert/strict'
import test from 'node:test'
import { commandCompletion } from '../src/command/completion.ts'
import { composePackedSampleProgram } from '../src/command/compose.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

const root = 'pdraw particle compose adaptive_parity at 10 20 30'

test('adaptive compose matches the dedicated-server acceptance case', () => {
  const raw = root + ' { let u0 = sample.u; draw curve polar(1, 2 * PI * u0 * u0, time.s) ' +
    'where (sample.index >= 1) render points max_gap 0.2 { look { color = rgb(sample.u, 0, 1); alpha = 0.5; } }; life 20; }'
  const { command, issue } = parseCommand(raw)
  assert.ok(command, JSON.stringify(issue))
  assert.equal(command.kind, 'compose')
  assert.ok(composePackedSampleProgram(command.emitters[0]))
  const preview = createPreview(command)
  for (const tick of [0, 4, 19]) {
    const { points } = preview.frame(tick)
    assert.equal(points.length, 48)
    for (const [i, point] of points.entries()) {
      const u = i < 16 ? (i + 1) / 32 : (i + 17) / 64
      const angle = 2 * Math.PI * u * u
      const expected = [10.5 + Math.cos(angle), 20 + tick / 20, 30.5 + Math.sin(angle)]
      assert.ok(Math.hypot(...point.position.map((v, axis) => v - expected[axis])) < 1e-8)
      assert.deepEqual(point.color, [u, 0, 1, 0.5])
    }
  }
  assert.equal(preview.frame(20).count, 0)
})

test('adaptive ribbons keep the curve in parameter order in every copy', () => {
  const { command, issue } = parseCommand(root + ' { repeat 2 as row { ' +
    'draw curve spherical(1, 0, PI / 2 * sample.u * sample.u) offset local.z (row.index) render ribbon max_gap 0.06; } }')
  assert.ok(command, JSON.stringify(issue))
  const { segments } = createPreview(command).frame(0)
  assert.ok(segments.length > 0 && segments.length % 2 === 0)
  for (const { from, to } of segments) {
    assert.equal(from.position[2], to.position[2])
    assert.ok(to.position[1] > from.position[1])
    assert.ok(Math.hypot(...to.position.map((v, axis) => v - from.position[axis])) <= 0.06 + 1e-9)
  }
})

test('adaptive where can read the position built from a lexical vector member', () => {
  const { command, issue } = parseCommand(root + ' { let v = polar(sample.u, 0); ' +
    'draw curve vec3(v.x, time.deltaTicks, v.z) where (sample.pos.x > 0.5 && sample.pos.y == 1) render points max_gap 0.1; }')
  assert.ok(command, JSON.stringify(issue))
  const { points } = createPreview(command).frame(0)
  assert.equal(points.length, 16)
  assert.deepEqual(points[0].position, [11.03125, 21, 30.5])
})

test('flat emitter refines its largest gap first and keeps seed order', () => {
  const { command, issue } = parseCommand('pdraw particle emitter coordinates_parity at 0 0 0 ' +
    'sample curve "polar(u*u*u,0)" adaptive max_gap 0.02 limit 34 rate all burst')
  assert.ok(command, JSON.stringify(issue))
  const { points } = createPreview(command).frame(0)
  const parameters = [...Array.from({ length: 33 }, (_, i) => i / 32), 63 / 64]
  assert.deepEqual(points.map(point => point.position), parameters.map(u => [0.5 + u * u * u, 0, 0.5]))
})

test('adaptive sampling is suggested only for formula curves and rejects invalid inputs', () => {
  const curve = root + ' { draw curve polar(1, sample.u) render points ma'
  assert.deepEqual(commandCompletion(curve, curve.length)?.options.map(option => option.label), ['max_gap'])
  const dot = root + ' { draw dot render points ma'
  assert.equal(commandCompletion(dot, dot.length)?.options.some(option => option.label === 'max_gap') ?? false, false)
  for (const [body, key] of [
    ['draw curve vec3(sample.u, 0, 0) render points max_gap 0', 'issue.composeGap'],
    ['draw curve vec3(sample.u, 0, 0) render points max_gap 1e-4 samples 10', 'issue.expected'],
    ['let bad = sample.count; draw curve vec3(bad, 0, 0) render points max_gap 1', 'issue.composeAdaptiveInput'],
    ['draw curve vec3(random(), sample.u, 0) render points max_gap 0.1', 'issue.composeAdaptiveInput'],
    ['repeat 65536 as row { draw curve vec3(0) render points max_gap 0.1; }', 'issue.composeAdaptiveLimit'],
  ]) {
    assert.equal(parseCommand(root + ' { ' + body + ' }').issue?.key, key)
  }
})
