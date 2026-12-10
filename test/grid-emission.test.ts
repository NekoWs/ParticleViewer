import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { emission } from '../src/preview/emission.ts'

test('the Sombrero Wave command keeps ordered seeds and can seek directly through its lifetime', () => {
  const source = String.raw`pdraw particle emitter sombrero_wave at ~ ~ ~ \
  sample grid from -8 0 -8 to 8 0 8 step 0.1 \
  let { \
    r = sqrt(pos.x * pos.x + pos.z * pos.z); \
    u = r - 0.06 * particle.ageTicks; \
  } \
  filter "(pos.x * pos.x + pos.z * pos.z) < 64" \
  both { \
    pos.y = 0.5 * exp(-(u * u) / 3.24) * cos(5.236 * u); \
  } \
  look texture particle:minecraft:end_rod color #FFF2E3 glow none \
  life 200 rate all max all burst instanced`
  const { command, issue } = parseCommand(source)
  assert.equal(command?.kind, 'emitter', JSON.stringify(issue))
  assert.equal(command.sample.count, 25921)
  const model = createPreview(command)
  assert.equal(model.duration, 201)
  assert.deepEqual(model.textures, ['particle:minecraft:end_rod'])
  for (const tick of [0, 80, 199, 25]) {
    const frame = model.frame(tick)
    assert.equal(frame.count, 20069)
    const first = frame.points[0]
    const last = frame.points.at(-1)!
    for (const [point, x, z] of [[first, -1.2, -7.9], [last, 1.2, 7.9]] as const) {
      assert.ok(Math.abs(point.position[0] - x) < 1e-12)
      assert.ok(Math.abs(point.position[2] - z) < 1e-12)
      const u = Math.sqrt(x * x + z * z) - .06 * tick
      assert.ok(Math.abs(point.position[1] - .5 * Math.exp(-(u * u) / 3.24) * Math.cos(5.236 * u)) < 1e-12)
      assert.deepEqual(point.color, [1, 242 / 255, 227 / 255, 1])
      assert.equal(point.scale, 1)
      assert.equal(point.age, tick)
      assert.equal(point.life, 200)
      assert.equal(point.look.glow, false)
      assert.equal(point.look.additive, false)
    }
  }
  assert.equal(model.frame(200).count, 0)
})

test('independent grid bursts reproduce generic interpolation, while history-dependent writes keep simulating', () => {
  const source = 'pdraw particle emitter grid at ~2 ~4 ~-3 sample grid from -1 0 -1 to 1 0 1 step 1 ' +
    'let { amp = pos.x * pos.x + .25; p = amp * time.s; } filter "pos.z >= 0" ' +
    'both { pos.y = p + sample.u; } look color #4488cc glow normal life 8 rate all max all burst instanced'
  const parse = (source: string) => {
    const { command, issue } = parseCommand(source)
    assert.equal(command?.kind, 'emitter', JSON.stringify(issue))
    return command
  }
  const command = parse(source)
  const fast = emission(command)
  const generic = emission(command, undefined, () => [0, 0, 0])
  for (const tick of [0, .25, 3.5, 7.9, 8, 2.2]) assert.deepEqual(fast.frame(tick), generic.frame(tick))
  const feedback = emission(parse(source.replace('pos.y = p + sample.u', 'pos.y = pos.y + 1')))
  assert.equal(feedback.frame(4.5).points[0].position[1], 9.5)
  const invalid = emission(parse(source.replace('pos.y = p + sample.u', 'pos.y = age == 3 ? sqrt(-1) : p + sample.u')))
  assert.equal(invalid.frame(3).count, 0)
  assert.equal(invalid.frame(3).nonFinite?.fields[0].field, 'pos.y')
  assert.equal(invalid.frame(3).nonFinite?.nan, fast.frame(3).count)
  assert.deepEqual(invalid.frame(6), fast.frame(6))

  const ordinal = parse(source.replace('to 1 0 1 step 1', 'to 60 0 1 step 1').replace('pos.y = p + sample.u', 'pos.y = sample.ordinal'))
  const fastOrdinal = emission(ordinal)
  const genericOrdinal = emission(ordinal, undefined, () => [0, 0, 0])
  assert.deepEqual(fastOrdinal.bounds, genericOrdinal.bounds)
  assert.deepEqual(fastOrdinal.frame(0), genericOrdinal.frame(0))
})

test('the cb2pdraw wave filters every grid candidate on the same tick and expires as a single burst', () => {
  const source = String.raw`pdraw particle emitter cb_cond_1 at ~ ~ ~ \
  sample grid from -8 -0.6 -8 to 8 0.6 8 step 0.1 \
  let { cb_c1 = ((pos.x * pos.x) + (pos.z * pos.z)); cb_c2 = ((sqrt(((initial.pos.x * initial.pos.x) + (initial.pos.z * initial.pos.z))) - (0.06 * (particle.ageTicks + 1))) - 0.03); cb_c3 = (5.236 * cb_c2) } \
  filter "((abs((pos.y - ((0.5 * exp((-(cb_c1 / 3.24)))) * cos((5.236 * sqrt(cb_c1)))))) < 0.05) && (sqrt(cb_c1) < 8)) != 0" \
  move { velocity.y = (0.5 * exp((-((cb_c2 * cb_c2) / 3.24)))) * ((0.3142 * sin(cb_c3)) + ((0.03704 * cb_c2) * cos(cb_c3))) } \
  look texture particle:minecraft:end_rod color #fff2e3 glow none \
  life 200 \
  rate all max all burst instanced`
  const { command, issue } = parseCommand(source)
  assert.equal(command?.kind, 'emitter', JSON.stringify(issue))
  assert.equal(command.sample.count, 336973)
  const model = createPreview(command)
  assert.equal(model.duration, 201)
  assert.deepEqual(model.warnings, [])
  for (const tick of [0, 80, 199, 1, 199.5, 0]) {
    const { count, points } = model.frame(tick)
    assert.equal(count, 20069)
    assert.ok(points.every(point => point.age === tick && point.life === 200))
    assert.equal(points[0].position[2], -7.9)
    assert.equal(points.at(-1)?.position[2], 7.9)
  }
  assert.equal(model.frame(200).count, 0)
  assert.equal(model.frame(202).count, 0)
})

test('single-component velocity integration matches generic motion across seeks and fractional ticks', () => {
  const source = 'pdraw particle emitter grid at ~2 ~4 ~-3 sample grid from -1 0 -1 to 1 2 1 step 1 ' +
    'let { height = pos.y + 0.1 * initial.pos.y; kick = height * 0.02 + age * 0.01; } filter "height < 2 && age == 0" ' +
    'move { velocity.y = kick + sample.ordinal * 0.01; } look color #4488cc glow none life 20 rate all max all burst instanced'
  const { command, issue } = parseCommand(source)
  assert.equal(command?.kind, 'emitter', JSON.stringify(issue))
  const fast = emission(command)
  const generic = emission(command, undefined, () => [0, 0, 0])
  for (const tick of [0, 0.25, 3.5, 9, 19.9, 20, 1, 7.75, 13, 11, 0]) {
    assert.deepEqual(fast.frame(tick), generic.frame(tick))
  }

  const invalid = parseCommand(source.replace('velocity.y = kick', 'velocity.y = (age == 3 ? sqrt(-1) : kick)')).command
  assert.equal(invalid?.kind, 'emitter')
  const invalidFast = emission(invalid)
  const invalidGeneric = emission(invalid, undefined, () => [0, 0, 0])
  assert.deepEqual(invalidFast.frame(3), invalidGeneric.frame(3))
  assert.equal(invalidFast.frame(3).count, 0)
  assert.ok(invalidFast.frame(3).nonFinite?.nan)
  assert.equal(invalidFast.frame(20).count, 0)
})
