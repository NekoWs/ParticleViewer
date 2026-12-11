import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { composePackedSampleProgram } from '../src/command/compose.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import type { Frame } from '../src/preview/model.ts'

const fixture = readFileSync(new URL('./fixtures/compose-context-parity.mcfunction', import.meta.url), 'utf8')
const [valid, invalid] = fixture.split('# reject')
const commands = (source: string) => source.trim().split(/\r?\n/).filter(line => !line.startsWith('#'))
const accepted = commands(valid)
const rejected = commands(invalid)

function modelFor(raw: string) {
  const { command, issue, warnings } = parseCommand(raw)
  assert.ok(command, JSON.stringify(issue))
  assert.deepEqual(warnings, [], raw)
  assert.equal(command.kind, 'compose')
  if (accepted.slice(0, 3).includes(raw)) assert.ok(composePackedSampleProgram(command.emitters[0]), raw)
  const preview = createPreview(command)
  assert.deepEqual(preview.warnings, [], raw)
  return preview
}

function ribbonVertices(frame: Frame) {
  return frame.segments.flatMap(({ from, to }, index) =>
    frame.segments[index - 1]?.to === from ? [to] : [from, to])
}

function groupByGreen(frame: Frame, ribbon = false) {
  const vertices = ribbon ? ribbonVertices(frame) : frame.points
  const groups = new Map<number, typeof vertices>()
  for (const point of vertices) {
    const key = point.color[1]
    const group = groups.get(key)
    if (group) group.push(point)
    else groups.set(key, [point])
  }
  return [...groups.values()]
}

function distance(a: number[], b: number[]) {
  return Math.hypot(...a.map((x, i) => x - b[i]))
}

test('adaptive repeat points refine each ring independently at its scoped radius', () => {
  const preview = modelFor(accepted[0])
  const rings = groupByGreen(preview.frame(0))
  assert.equal(rings.length, 20)
  assert.ok(rings[0].length < rings[19].length)
  for (const [index, points] of rings.entries()) {
    const radius = .2 * (index + 1)
    for (const [i, point] of points.entries()) {
      const [x, y, z] = point.position.map((v, axis) => v - preview.anchor[axis])
      assert.ok(Math.abs(Math.hypot(x, z) - radius) < 1e-12)
      assert.ok(Math.abs(y - .3 * Math.sin(radius)) < 1e-12)
      if (i > 0) assert.ok(distance(point.position, points[i - 1].position) <= .15 + 1e-12)
    }
  }
  assert.equal(preview.frame(20).count, 0)
})

test('adaptive five-turn arms resolve the asymmetric wave without warnings', () => {
  const preview = modelFor(accepted[1])
  for (const tick of [0, 4, 19]) {
    const arms = groupByGreen(preview.frame(tick))
    assert.equal(arms.length, 16)
    for (const [index, points] of arms.entries()) {
      for (const [i, point] of points.entries()) {
        const u = point.color[0]
        const r = .25 + 2.2 * u
        const a = 2 * Math.PI * (5 * u + index / 16)
        const x = r * Math.cos(a)
        const z = r * Math.sin(a)
        const y = .35 * Math.sin(2 * Math.hypot(x - 2.35, z - 1.35) - 4 * tick / 20)
        assert.ok(distance(point.position, [x + preview.anchor[0], y + preview.anchor[1], z + preview.anchor[2]]) < 1e-12)
        if (i > 0) {
          assert.ok(u > points[i - 1].color[0])
          if (tick === 0) assert.ok(distance(point.position, points[i - 1].position) <= .1 + 1e-12)
        }
      }
    }
  }
  assert.equal(preview.frame(20).count, 0)
})

test('all adaptive Bezier strands share the envelope of parameters and remain disconnected', () => {
  const preview = modelFor(accepted[2])
  const frame = preview.frame(0)
  const waves = groupByGreen(frame, true)
  assert.equal(waves.length, 4)
  const parameters = waves[0].map(point => point.color[0])
  assert.equal(parameters[0], 0)
  assert.equal(parameters.at(-1), 1)
  const isolated = waves.map((_, wave) => {
    const raw = accepted[2].replace('repeat 4 as wave', 'repeat 1 as wave').replaceAll('wave.index', String(wave))
    return ribbonVertices(modelFor(raw).frame(0)).map(point => point.color[0])
  })
  assert.deepEqual(parameters, [...new Set(isolated.flat())].sort((a, b) => a - b))
  assert.ok(isolated.some(knots => knots.length < parameters.length))
  assert.equal(frame.segments.length, 4 * (parameters.length - 1))
  for (const points of waves) assert.deepEqual(points.map(point => point.color[0]), parameters)
  for (const { from, to } of frame.segments) {
    assert.equal(from.color[1], to.color[1])
    assert.ok(from.color[0] < to.color[0])
    assert.ok(distance(from.position, to.position) <= .08 + 1e-12)
  }
  assert.equal(preview.frame(20).count, 0)
})

test('adaptive where preserves each filtered nested attachment and its local sample index', () => {
  const preview = modelFor(accepted[3])
  for (const tick of [0, 1, 2]) {
    const marks = groupByGreen(preview.frame(tick))
    assert.equal(marks.length, 3)
    let flatStart = 0
    for (const [mark, points] of marks.entries()) {
      const angle = 2 * Math.PI * mark / 3
      for (const row of [0, 1]) {
        const selected = points.filter(point => point.color[2] === row)
        const radius = .2 + .6 * (mark + row) + .03 * mark / 3
        const intervals = mark + row < 2 ? 32 : 64
        const indices = Array.from({ length: intervals + 1 }, (_, index) => index)
          .filter(index => index > 1 && index % 3 !== 0 && flatStart + index !== 35)
        assert.deepEqual(selected.map(point => point.color[0]), indices.map(index => index / intervals))
        for (const [i, point] of selected.entries()) {
          assert.equal(point.color[3], ((intervals + 1) * 1024 + flatStart + indices[i]) / 100000)
          const [x, y, z] = point.position.map((v, axis) => v - preview.anchor[axis])
          const expected = [
            2 * Math.cos(angle) - row * Math.sin(angle),
            (radius + tick / 20) * point.color[0],
            2 * Math.sin(angle) + row * Math.cos(angle),
          ]
          assert.ok(distance([x, y, z], expected) < 1e-12)
        }
        flatStart += intervals + 1
      }
    }
  }
  assert.equal(preview.frame(3).count, 0)
})

test('adaptive contextual commands reject invalid gaps, sample dependencies and total sample overflow', () => {
  const keys = ['issue.composeGap', 'issue.composeAdaptiveInput', 'issue.range',
    'issue.composeAdaptiveInput', 'issue.composeAdaptiveInput', 'issue.composeAdaptiveInput']
  assert.deepEqual(rejected.map(raw => parseCommand(raw).issue?.key), keys)
})

test('copy-dependent adaptive points can exceed the per-curve limit in aggregate', () => {
  const { command, issue } = parseCommand('pdraw particle compose ctx_large at 10 20 30 { ' +
    'repeat 2000 as row { draw curve vec3(row.count * 0, 0, 0) render points max_gap 1; } }')
  assert.ok(command, JSON.stringify(issue))
  assert.equal(command.kind, 'compose')
  assert.equal(command.emitters[0].sample.count, 66_000)
})

type ServerFrame = { tick: number; vertices: number[][] }
type ServerCase = { raw: string; interpreterFallback: number; strands: number[]; frames: ServerFrame[] }

// Set PD_COMPOSE_PARITY_REPORT to the path used by NeoForge's -PpdSelfTest server.
const report = process.env.PD_COMPOSE_PARITY_REPORT
test('PV and NeoForge match ordered vertices on every tick through expiry', { skip: !report }, () => {
  const results: ServerCase[] = JSON.parse(readFileSync(report!, 'utf8'))
  assert.deepEqual(results.map(({ raw }) => raw), accepted)
  for (const { raw, interpreterFallback, strands, frames } of results) {
    assert.equal(interpreterFallback, 0)
    const preview = modelFor(raw)
    assert.deepEqual(strands, raw === accepted[2] ? groupByGreen(preview.frame(0), true).map(points => points.length) : [])
    assert.deepEqual(frames.map(({ tick }) => tick), Array.from({ length: raw === accepted[3] ? 4 : 21 }, (_, i) => i))
    for (const { tick, vertices } of frames) {
      const frame = preview.frame(tick)
      const points = raw === accepted[2] ? ribbonVertices(frame) : frame.points
      assert.equal(frame.count, vertices.length, `${raw} tick ${tick}`)
      assert.equal(points.length, vertices.length, `${raw} tick ${tick}`)
      for (const [i, point] of points.entries()) {
        const expected = vertices[i]
        // JVM and JavaScript trig can differ by a few ULPs.
        assert.ok(point.position.every((value, axis) => Math.abs(value - expected[axis]) <= 1e-10),
          `${raw} tick ${tick} vertex ${i}: ${point.position} vs ${expected.slice(0, 3)}`)
        assert.deepEqual(point.color, expected.slice(3, 7))
        assert.equal(point.life, expected[7])
        assert.equal(point.age, expected[8])
      }
    }
  }
})
