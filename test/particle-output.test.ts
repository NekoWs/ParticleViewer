import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { useComposeSampleCache } from '../src/command/compose.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import type { Point } from '../src/preview/model.ts'
import { ParticleOutput } from '../src/preview/particle-output.ts'

const compose = readFileSync(new URL('./fixtures/nonfinite-output.mcfunction', import.meta.url), 'utf8')
function read(source: string) {
  const { command, issue } = parseCommand(source)
  assert.ok(command, JSON.stringify(issue))
  return command
}

test('compose hides invalid positions and safely reports and clamps appearance across independent layers', () => {
  const scene = createPreview(read(compose))
  const first = scene.frame(0)
  assert.equal(first.count, 2)
  assert.deepEqual(first.points.map(point => point.position), [[1, 0, 0], [0, 1, 0]])
  assert.deepEqual(first.points.map(point => point.color), [[0, 1, 0, 0], [1, 1, 1, 1]])
  assert.equal(first.points[0].scale, Math.fround(3.4028234663852886e38))
  assert.equal(first.nonFinite?.nan, 5)
  assert.equal(first.nonFinite?.positiveInfinity, 4)
  assert.equal(first.nonFinite?.negativeInfinity, 2)
  assert.deepEqual(first.nonFinite?.fields.map(value => [value.layer, value.field]),
    ['color.r', 'color.g', 'color.b', 'color.a', 'pos.x', 'scale'].map(field => ['finite_output', field]))
  assert.ok(scene.bounds.every(position => position.every(Number.isFinite)))
  const recovered = scene.frame(1)
  assert.equal(recovered.count, 3)
  assert.deepEqual(recovered.points[0].color, [.25, .5, .75, 1])
  assert.equal(recovered.nonFinite, undefined)
  assert.deepEqual(scene.frame(0), first)
})

test('cached compose samples distinguish unwritten channels from a written NaN', () => {
  const command = read(compose.replaceAll('time.ms < 50', 'time.ms <= 50'))
  assert.equal(command.kind, 'compose')
  const expected = createPreview(command).frame(1)
  useComposeSampleCache(command.emitters[0], tick => tick === 1 ? new Float64Array([
    NaN, 0, 0, NaN, Infinity, -Infinity, NaN, Infinity,
    1, 0, 0, NaN, Infinity, -Infinity, NaN, Infinity,
  ]) : undefined)
  assert.deepEqual(createPreview(command).frame(1), expected)
})

test('phased and group output can recover independently from invalid previous samples', () => {
  const phased = createPreview(read(`pdraw particle emitter phase_test at ~ ~ ~ {
    emit burst count 2; life 5 ticks
    frame { pos = vec3(sample.index == 0 && time.ms == 25 ? pow(-0.01, 2.2) : sample.index, 0, 0) }
    look { color = rgb(exp(1000), sqrt(-1), -exp(1000)); alpha = .6; scale = -exp(1000); }
  }`))
  assert.equal(phased.frame(.5).count, 1)
  assert.deepEqual(phased.frame(.5).points[0].color, [1, 0, 0, .6])
  assert.equal(phased.frame(.5).points[0].scale, 0)
  assert.equal(phased.frame(.75).count, 2)

  const drawn = createPreview(read('pdraw draw line from ~ ~ ~ to ~1 ~ ~ count 2 life 20 then expression 4 ' +
    '"pos.x = i == 0 && t == 50 ? pow(-0.01, 2.2) : i; color.r = sqrt(-1); scale = exp(1000)"'))
  assert.equal(drawn.frame(.5).count, 2)
  assert.equal(drawn.frame(1).count, 1)
  assert.equal(drawn.frame(1.5).count, 1)
  assert.equal(drawn.frame(2).count, 2)
  assert.equal(drawn.frame(2).nonFinite?.fields.find(value => value.field === 'scale')?.positiveInfinity, 2)
})

test('particle output prevents non-finite emission from reaching the scene material', () => {
  const output = new ParticleOutput('scene')
  for (const [emission, expected] of [[NaN, 0], [-Infinity, 0], [Infinity, 8]]) {
    const point: Point = { position: [0, 0, 0], look: { emission }, color: [1, 1, 1, 1], scale: 1 }
    output.finish(point)
    assert.equal(point.look.emission, expected)
  }
  const report = output.attach({ points: [], segments: [], count: 0 }).nonFinite
  assert.deepEqual(report?.fields, [{
    layer: 'scene', field: 'emission', nan: 1, positiveInfinity: 1, negativeInfinity: 1, floatOverflow: 0,
  }])
})

test('stored emitter appearance reads match sanitized formula outputs on the next tick', () => {
  const source = 'pdraw particle emitter channels sample count 1 spawn { color.r = sqrt(-1); scale = exp(1000); } ' +
    'move { color.g = color.r == 0 ? .5 : 0; scale = scale > 1e30 ? .75 : .25; } life 20 burst'
  const model = createPreview(read(source))
  assert.equal(model.frame(0).nonFinite?.nan, 1)
  assert.deepEqual(model.frame(1).points[0].color, [0, .5, 1, 1])
  assert.equal(model.frame(1).points[0].scale, .75)
})

test('direct draw placements with invalid components keep their finite siblings', () => {
  const source = 'pdraw draw curve count 2 "vec3(i == 0 ? pow(-0.01, 2.2) : i, 0, 0)" life 20'
  const direct = createPreview(read(source)).frame(0)
  assert.equal(direct.count, 1)
  assert.equal(direct.nonFinite?.nan, 1)
  const sequence = createPreview(read(source + '\n' + source)).frame(0)
  assert.deepEqual(sequence.nonFinite?.fields.map(value => value.layer), ['draw', 'draw.2'])
  const morph = createPreview(read(source + ' then morph slots all "vec3(2+i,0,0)" max_speed 1 ticks 2'))
  assert.equal(morph.frame(1).count, 1)
  assert.equal(morph.frame(1).nonFinite?.nan, 1)
  assert.ok(Number.isFinite(morph.duration))
  const programmed = createPreview(read(source + ' then expression 4 "pos.x = i; pos.y = 0; pos.z = 0"')).frame(1)
  assert.deepEqual(programmed.points.map(point => point.position), [[0, 0, 0]])
  assert.equal(programmed.nonFinite?.nan, 1)
})
