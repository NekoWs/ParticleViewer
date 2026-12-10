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
  assert.throws(() => invalid.frame(6), { key: 'issue.formulaResult' })

  const ordinal = parse(source.replace('to 1 0 1 step 1', 'to 60 0 1 step 1').replace('pos.y = p + sample.u', 'pos.y = sample.ordinal'))
  const fastOrdinal = emission(ordinal)
  const genericOrdinal = emission(ordinal, undefined, () => [0, 0, 0])
  assert.deepEqual(fastOrdinal.bounds, genericOrdinal.bounds)
  assert.deepEqual(fastOrdinal.frame(0), genericOrdinal.frame(0))
})
