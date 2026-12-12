import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { makeMorph } from '../src/preview/morph.ts'

function view(source: string) {
  const result = parseCommand(source)
  assert.ok(result.command, result.issue?.key + ':' + result.issue?.offset)
  return createPreview(result.command)
}

test('a leading pivot preserves spawn position and rotates about the bound axis', () => {
  const command = '/pdraw draw dot at ~2 ~1 ~ life 50'
  const around = view(command + ' then delay 5 then pivot ~ ~1 ~ then rotate 0 1 0 90 20')
  assert.deepEqual(around.frame(0).points[0].position, [2, 1, 0])
  assert.deepEqual(around.frame(5).points[0].position, [2, 1, 0])
  const [x, y, z] = around.frame(25).points[0].position
  assert.ok(Math.abs(x) < 1e-9)
  assert.equal(y, 1)
  assert.equal(z, -2)
  const inPlace = view(command + ' then pivot ~2 ~1 ~ then spin 0 1 0 4')
  assert.deepEqual(inPlace.frame(20).points[0].position, [2, 1, 0])
})

test('a pivot rebound after the program starts moves its existing local offsets', () => {
  const demo = view('/pdraw draw dot at ~2 ~1 ~ life 50 then rotate 0 1 0 0 0 then delay 10 then pivot ~ ~1 ~')
  assert.deepEqual(demo.frame(9).points[0].position, [2, 1, 0])
  assert.deepEqual(demo.frame(10).points[0].position, [0, 1, 0])
})

test('group expressions use milliseconds, per-member defaults, and hold at the end', () => {
  const demo = view('/pdraw particle draw line from ~ ~2 ~ to ~1 ~2 ~ count 2 look size 0.2 life 30 then variable set speed 2 then expression local 8 "pos=vec3(i + t/100*speed,0,0); color=color(0.25,0.5,1,0.75); scale=2"')
  assert.deepEqual(demo.frame(3.5).points[1].position, [4.5, 2, 0])
  assert.deepEqual(demo.frame(10).points[1].position, [9, 2, 0])
  assert.deepEqual(demo.frame(10).points[0].color, [.25, .5, 1, .75])
  assert.equal(demo.frame(10).points[0].scale, 2)
})

test('group expressions support ordered component writes and destructuring', () => {
  const demo = view('/pdraw draw dot look color red life 30 then expression 0 "[u,v]=vec2(2,3); pos.x=u\\npos.y=v; pos.x+=pos.y; color.a=0.5"')
  assert.deepEqual(demo.frame(14).points[0].position, [5, 3, 0])
  assert.deepEqual(demo.frame(14).points[0].color, [1, 1, 1, .5])
  assert.equal(parseCommand('/pdraw draw dot then expression 10 velocity.x=1').issue?.key, 'issue.output')
})

test('group RGB vectors preserve alpha while RGBA replaces it', () => {
  const prefix = '/pdraw draw dot life 30 then expression local 20 "color.a=0.5; color='
  const color = (value: string) => view(prefix + value + '"').frame(1).points[0].color
  assert.deepEqual(color('hsv(1/3,1,1)'), [0, 1, 0, .5])
  assert.deepEqual(color('vec3(1,0,0)'), [1, 0, 0, .5])
  assert.deepEqual(color('color(1,0,0,0.25)'), [1, 0, 0, .25])
  assert.throws(() => color('vec2(1,0)'))
})

test('lifetime curves multiply the group expression color and size', () => {
  const demo = view('pdraw draw field at ~ ~14 ~ count 1 look size .2 alpha_curve 0:0,4:2 size_curve 0:1,4:.5 ' +
    'red_curve 0:.5 life 30 then expression local 8 "pos=vec3(0,0,0); color=mix(color(1,0,0,0),color(0,1,0,.5),.5); scale=2"')
  const first = demo.frame(0).points[0]
  const next = demo.frame(4).points[0]
  assert.equal(first.color[3], 0)
  assert.deepEqual(next.color, [.25, .5, 0, .5])
  assert.equal(next.scale, 1)
  assert.deepEqual(next.position, [0, 14, 0])
})

test('morph uses the client tick, path controls, and normalized far-first stagger', () => {
  const demo = view('/pdraw particle draw line from ~ ~1 ~ to ~2 ~1 ~ count 2 life 40 then morph slots all "vec3(i*4,0,0)" path quadratic control1 "vec3(i*3,2,0)" allocation index space local ticks 4 stagger 2')
  assert.deepEqual(demo.frame(0).points[0].position, [0, 1, 0])
  assert.deepEqual(demo.frame(0).points[1].position, [2.5, 1.75, 0])
  assert.deepEqual(demo.frame(8).points.map(point => point.position), [[0, 1, 0], [4, 1, 0]])
  assert.deepEqual(demo.frame(0).points[1].position, [2.5, 1.75, 0])
})

test('dynamic morph keeps game step limits, rewind, and short-angle attribute blending', () => {
  const parsed = parseCommand('/pdraw draw dot then morph slots 1 "vec3(4,0,0)" ticks 3 max_speed 1 yaw 10 size 2 dynamic true')
  assert.ok(parsed.command?.kind === 'draw')
  const action = parsed.command.actions[0]
  assert.equal(action.type, 'morph')
  const simulation = makeMorph(action.options, [{ position: [0, 0, 0], yaw: 350, size: 1 }], [0, 0, 0])
  const a = simulation.sample(1, [0, 0, 0])(0)!
  assert.deepEqual(a.position, [2, 0, 0])
  assert.equal(a.yaw, 360)
  assert.equal(a.size, 1.5)
  assert.deepEqual(simulation.sample(5, [0, 0, 0])(0)!.position, [4, 0, 0])
  assert.deepEqual(simulation.sample(1, [0, 0, 0])(0), a)
})

test('morph rejects incompatible expression and point-source options', () => {
  assert.equal(parseCommand('/pdraw draw dot then expression 0 pos.x=1 then morph slots all vec3(0)').issue?.key, 'issue.morphExpression')
  assert.equal(parseCommand('/pdraw draw dot then morph target text "Hi" dynamic true').issue?.key, 'issue.morphStatic')
})

test('a named group chains local point targets from its current position and keeps the last same-tick target', () => {
  const source = [
    'pdraw draw dot as named group_pivot ~1000 ~64 ~-300 at ~1000.2 ~64 ~-300 life 50',
    'pdraw particle group named program then morph target points 2 0 0 0 8 0 0 space local ticks 4',
    '  then delay 4 then morph target points 1 -8 0 0 space local ticks 4',
    '  then morph target points 2 8 0 0 0 2 0 space local ticks 4',
  ].join('\n')
  const model = view(source)
  assert.deepEqual(model.frame(3).points[0].position, [1000, 64, -300])
  assert.deepEqual(model.frame(4).points[0].position, [1000, 64.5, -300])
  assert.deepEqual(model.frame(7).points[0].position, [1000, 66, -300])
  assert.deepEqual(model.frame(4).points[0].position, [1000, 64.5, -300])
})

test('morph uses the point set at command time and reads it again for a new stage', () => {
  const model = view([
    'pdraw particle pointset define target points 1 4 0 0',
    'pdraw draw dot as named at ~10 ~2 ~ life 50',
    'pdraw particle group named program then morph target pointset target ticks 4 then delay 4',
    'pdraw particle pointset define target points 1 0 4 0',
    'pdraw particle group named program then morph target pointset target ticks 4',
  ].join('\n'))
  assert.deepEqual(model.frame(3).points[0].position, [14, 2, 0])
  assert.deepEqual(model.frame(7).points[0].position, [10, 6, 0])
})

test('members without a slot in a later morph stay at their previous position', () => {
  const model = view('pdraw draw line from ~ ~ ~ to ~2 ~ ~ count 2 life 50 ' +
    'then morph target points 2 4 0 0 8 0 0 allocation index ticks 4 ' +
    'then delay 4 then morph target points 1 4 2 0 allocation index ticks 4')
  assert.deepEqual(model.frame(3).points.map(point => point.position), [[4, 0, 0], [8, 0, 0]])
  assert.deepEqual(model.frame(7).points.map(point => point.position), [[4, 2, 0], [8, 0, 0]])
})

test('a delayed group expression holds its final output while lifetime curves keep sampling', () => {
  const model = view('pdraw draw dot at ~2 ~ ~ look alpha_curve 0:1,10:0 life 30 ' +
    'then delay 2 then expression 4 "pos=lerp(vec3(2,0,0),vec3(6,0,0),t/200); color=color(0,1,0,1)"')
  assert.deepEqual(model.frame(1).points[0].position, [2, 0, 0])
  assert.deepEqual(model.frame(4).points[0].position, [4, 0, 0])
  assert.deepEqual(model.frame(6.5).points[0].position, [6, 0, 0])
  assert.deepEqual(model.frame(9.5).points[0].position, [6, 0, 0])
  assert.ok(model.frame(6.5).points[0].color[3] > model.frame(9.5).points[0].color[3])
})

test('group expressions expose qualified sample and millisecond clock reads and protect constants', () => {
  const base = '/pdraw draw line from ~ ~ ~ to ~1 ~ ~ count 2 life 30 then expression 8 '
  const demo = view(base + '"pos=vec3(sample.index + sample.count, sample.u, time.ms / 1000 + time.s)"')
  assert.deepEqual(demo.frame(4).points.map(point => point.position), [[2, 0, .4], [3, 1, .4]])
  for (const name of ['PI', 'E', 'TAU']) assert.equal(parseCommand(base + '"' + name + '=2"').issue?.key, 'issue.output')
})
