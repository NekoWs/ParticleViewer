import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { commandCompletion } from '../src/command/completion.ts'
import { copyCommands, formulaAt, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { armillaryCore, armillaryFull, armillaryStars, armillaryTails } from './fixtures/armillary-compose.ts'
import type { Point } from '../src/preview/model.ts'

const old = (name: string) => readFileSync(new URL('./fixtures/armillary-' + name + '-legacy.mcfunction', import.meta.url), 'utf8')
function read(source: string) {
  const { command, issue } = parseCommand(source)
  assert.ok(command, JSON.stringify(issue))
  return command
}
function compare(a: Point, b: Point, eps = 1e-10) {
  for (const key of ['position', 'color'] as const) {
    a[key].forEach((v, i) => assert.ok(Math.abs(v - b[key][i]) < eps, key + ' ' + [v, b[key][i]].join(' != ')))
  }
  assert.ok(Math.abs(a.scale - b.scale) < eps)
  assert.deepEqual(a.look, b.look)
}

test('direct guide paths reproduce the original Armillary stars and every tail segment, including a seam crossing', () => {
  const stars = createPreview(read(armillaryStars))
  const tails = createPreview(read(armillaryTails))
  const legacyStars = createPreview(read(old('stars')))
  const legacyTails = createPreview(read(old('tails')))
  for (const tick of [0, 7, 8.375, 16.5, 27.5, 60.25, 118.75, 127.25, 128]) {
    const a = stars.frame(tick), b = tails.frame(tick)
    assert.equal(a.count, tick === 128 ? 0 : 6)
    assert.equal(b.count, tick === 128 ? 0 : 228)
    assert.equal(b.segments.length, tick === 128 ? 0 : 6 * 37)
    a.points.forEach((point, index) => {
      compare(point, legacyStars.frame(tick).points[index])
      assert.deepEqual(point.position, b.segments[index * 37].from.position)
    })
    const legacySegments = legacyTails.frame(tick).segments
    b.segments.forEach(({ from, to }, index) => {
      compare(from, legacySegments[index].from)
      compare(to, legacySegments[index].to)
    })
  }
})

test('tail length can be edited locally; directed turns cross zero without taking a shortcut', () => {
  const frame = (source: string) => createPreview(read(source)).frame(30.125)
  const a = frame(armillaryFull)
  const b = frame(armillaryFull.replace('let tailTurns = 0.44', 'let tailTurns = 1.44'))
  const tailAt = 18 * 80 + 6 * 32 * 4
  assert.deepEqual(a.points, b.points)
  assert.deepEqual(a.segments.slice(0, tailAt), b.segments.slice(0, tailAt))
  assert.deepEqual(a.segments[tailAt].from.position, b.segments[tailAt].from.position)
  assert.notDeepEqual(a.segments[tailAt + 36].to.position, b.segments[tailAt + 36].to.position)

  const snippet = `pdraw particle compose seam at ~ ~ ~ {
    repeat 1 as ring {
      path circle plane xy radius (2)
      transform rotate_x(PI / 2)
      draw path from (0.1) to (-0.1) offset local.radial (sample.u) render ribbon samples 3 {
        look { alpha = 1 - sample.u; scale = 1 + path.u; }
      }
      draw path at (0.25) render points samples 1 { look { scale = 2; } }
      look { glow additive; size 0.2; color = rgb(0, 0.5, 1); }
    }
  }`
  const result = frame(snippet)
  assert.equal(result.count, 4)
  assert.deepEqual(result.points[0].color, [0, 0.5, 1, 1])
  assert.equal(result.points[0].scale, 2)
  const [start, middle, end] = [result.segments[0].from, result.segments[0].to, result.segments[1].to]
  assert.equal(start.color[3], 1)
  assert.equal(middle.color[3], .5)
  assert.equal(end.color[3], 0)
  assert.deepEqual(middle.position, [2.5, 0, 0])
  assert.equal(start.scale, 1.1)
  assert.equal(end.scale, .9)
  assert.ok(start.position[2] > 1 && end.position[2] < -1)
  assert.equal(parseCommand(snippet.replace('path circle plane xy radius (2)', '')).issue?.key, 'issue.expected')
  assert.equal(parseCommand(snippet.replace('at (0.25) render points samples 1', 'at (0.25) render points samples 3')).issue?.key, 'issue.option')
})

test('phased Armillary core retains the exact seed/appearance and evaluates the old formulas at fractional time', () => {
  const model = createPreview(read(armillaryCore))
  const source = old('core')
  for (const tick of [0, 7.25, 16, 30.5, 59.375, 117.75, 127]) {
    const base = Math.floor(tick)
    // Evaluate legacy equations at the exact requested time, instead of comparing to legacy endpoint interpolation.
    const offset = (tick - base) / 20
    const before = createPreview(read(source.replace('sec = t/1000;', 'sec = t/1000+' + offset + ';'))).frame(base)
    const after = model.frame(tick)
    assert.equal(after.count, 460)
    before.points.forEach((point, index) => compare(after.points[index], point))
  }
})

test('init runs once per birth; tick updates are simultaneous; frame reads fixed state and exact time', () => {
  const demo = `pdraw particle emitter phase_demo at ~ ~ ~ {
    emit burst count 2
    life 4 ticks
    frame {
      let yFrame = time.ms / 50
      let forward = yFrame >= 0
      let target = vec3(xState, yFrame, base.z)
      pos = forward ? target : vec3(0)
      color.a = 0.85
    }
    tick {
      let nextX = yState + 1
      xState = nextX
      yState = xState + 4
    }
    state { xState = initialX + yState; yState = 7 + xState; }
    init {
      let initialX = 3 + sample.index + time.s
      let base = vec3(0, 0, rand01(2))
      color = vec4(0.2, 0.4, 0.6, 0.7)
    }
    look { alpha = 0.2; size 0.42; glow additive; }
  }`
  const model = createPreview(read(demo))
  const position = (tick: number) => model.frame(tick).points.map(point => point.position.slice(0, 2))
  assert.deepEqual(position(0), [[3, 0], [4, 0]])
  assert.deepEqual(position(.5), [[3, .5], [4, .5]])
  assert.deepEqual(position(1.5), [[8, 1.5], [8, 1.5]])
  assert.deepEqual(position(2.125), [[8, 2.125], [9, 2.125]])
  assert.deepEqual(position(.5), [[3, .5], [4, .5]])
  assert.equal(model.frame(4).count, 0)
  assert.deepEqual(model.frame(1.75).points[0].color, [.2, .4, .6, .85])
  const noAlphaOverride = demo.replace('color.a = 0.85', '').replace('alpha = 0.2;', '')
  assert.equal(createPreview(read(noAlphaOverride)).frame(0).points[0].color[3], .7)
  const z = (i: number) => {
    const hash = Math.sin((i + 1) * 12.9898 + 3 * 78.233) * 43758.5453
    return hash - Math.floor(hash)
  }
  assert.deepEqual(model.frame(3).points.map(point => point.position[2]), [z(0), z(1)])
  assert.deepEqual(model.frame(.25).points.map(point => point.position[2]), [z(0), z(1)])
  for (const bad of [
    demo.replace('rand01(2)', 'rand01(-2)'),
    demo.replace('rand01(2)', 'rand01(2147483648)'),
    demo.replace('rand01(2)', 'rand01(sample.index)'),
    demo.replace('pos = forward', 'xState = forward'),
    demo.replace('pos = forward', 'velocity = forward'),
    demo.replace('yState = xState + 4', 'unknown = xState + 4'),
    demo.replace('color.a = 0.85', 'color.a = nextX'),
  ]) assert.ok(parseCommand(bad).issue)
  assert.equal(createPreview(read(demo + ' dryrun')).frame(0).count, 0)
})

test('component writes preserve the other channels and keep rewound particle state intact', () => {
  const demo = `pdraw particle emitter output_components at ~ ~ ~ {
    emit burst count 2
    life 4 ticks
    init { pos = vec3(sample.index, 4, 5); }
    look { alpha = 0.375; }
    frame {
      pos.x = pos.x + time.ms / 50;
      color.a = 0.625;
      color = vec4(1.25, -0.125, 0.5, 0.875);
    }
  }`
  const model = createPreview(read(demo))
  for (const tick of [0, 2.5, 0.25, 0]) {
    const points = model.frame(tick).points
    assert.deepEqual(points.map(point => point.position), [[tick, 4, 5], [1 + tick, 4, 5]])
    assert.deepEqual(points.map(point => point.color), [[1, 0, .5, .625], [1, 0, .5, .625]])
  }
  const rgbOnly = demo.replace('color.a = 0.625;', '').replace('vec4(1.25, -0.125, 0.5, 0.875)', 'vec3(1.25, -0.125, 0.5)')
  assert.deepEqual(createPreview(read(rgbOnly)).frame(0).points[0].color, [1, 0, .5, .375])
})

test('streams cap alive particles and give every new particle a stable birth index and time', () => {
  const model = createPreview(read(`pdraw particle emitter stream_demo at ~ ~ ~ {
    emit stream rate 2 max 3
    life 2 ticks
    init { let birth = time.s; }
    frame { pos = vec3(sample.index, birth, sample.count); color.a = 1 - progress; }
  }`))
  for (const [tick, indices, births] of [
    [0, [0, 1], [0, 0]],
    [1, [0, 1, 2], [0, 0, .05]],
    [2.75, [2, 3, 4], [.05, .1, .1]],
    [3, [3, 4, 5], [.1, .1, .15]],
  ] as const) {
    const points = model.frame(tick).points
    assert.deepEqual(points.map(point => point.position[0]), indices)
    assert.deepEqual(points.map(point => point.position[1]), births)
    assert.ok(points.every(point => point.position[2] === 1))
  }
  assert.deepEqual(model.frame(2.75).points.map(point => point.color[3]), [.5, 1, 1])
})

test('Editor Tab, formula inspection and Copy Commands support both new blocks', () => {
  const labels = (source: string) => commandCompletion(source, source.length)?.options.map(option => option.label)
  assert.ok(labels('pdraw particle compose test at ~ ~ ~ { path circle radius (2); draw pa')?.includes('path'))
  assert.ok(labels('pdraw particle compose test at ~ ~ ~ { path circle radius (2); draw path fr')?.includes('from'))
  assert.ok(labels('pdraw particle emitter test at ~ ~ ~ { emit bur')?.includes('burst'))
  assert.ok(labels('pdraw particle emitter test at ~ ~ ~ { emit burst count 4; fra')?.includes('frame'))
  assert.ok(labels('pdraw particle emitter test at ~ ~ ~ { init { let a = ran')?.includes('rand01'))
  assert.ok(labels('pdraw particle emitter test at ~ ~ ~ { frame { pos.x = time.m')?.includes('time.ms'))
  assert.ok(labels('pdraw particle compose test at ~ ~ ~ { path circle radius (2); draw path at (1) render points samples 1 { look { alpha = path.')?.includes('path.u'))
  assert.equal(formulaAt(armillaryCore, armillaryCore.indexOf('longitude +'))?.source, 'longitude + 1.03 * sec')
  assert.equal(copyCommands(armillaryFull).split('\n').length, 4)
  const clean = createPreview(read(copyCommands(armillaryFull)))
  const source = readFileSync(new URL('../examples/armillary-full.mcfunction', import.meta.url), 'utf8')
  const fixture = createPreview(read(source))
  const raw = createPreview(read(armillaryFull))
  assert.deepEqual(fixture.frame(31.25), raw.frame(31.25))
  assert.deepEqual(clean.frame(31.25), raw.frame(31.25))
})
