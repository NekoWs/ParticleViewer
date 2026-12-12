import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { MAX_COMPOSE_SAMPLES } from '../src/command/input.ts'
import { composePackedSampleProgram, composeSampleProgram, useComposeSampleCache } from '../src/command/compose.ts'
import { copyCommands, compileFormulaDraft, formulaAt, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { emission } from '../src/preview/emission.ts'
import { armillaryRails, armillaryMarks, armillaryRailsAndMarks } from './fixtures/armillary-compose.ts'
import type { Point } from '../src/preview/model.ts'
const legacyRails = readFileSync(new URL('./fixtures/armillary-rails-legacy.mcfunction', import.meta.url), 'utf8')
const legacyMarks = readFileSync(new URL('./fixtures/armillary-marks-legacy.mcfunction', import.meta.url), 'utf8')

function read(source: string) {
  const parsed = parseCommand(source)
  assert.ok(parsed.command, JSON.stringify(parsed.issue))
  return parsed.command
}

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-9, [actual, expected].join(' vs '))
}

function compare(a: Point, b: Point) {
  a.position.forEach((v, i) => near(v, b.position[i]))
  a.color.forEach((v, i) => near(v, b.color[i]))
  near(a.scale, b.scale)
  assert.deepEqual(a.look, b.look)
}

test('packed compose preserves lexical vector and boolean bindings across repeat and time changes', () => {
  const command = read(`pdraw particle compose packed at ~ ~ ~ {
    let wave = vec3(time.s + 0.17, 0, -0.4);
    repeat 3 as row {
      let visible = row.index >= 1 && row.index < 3;
      let shift = wave.rotateZ(row.index * 0.21);
      repeat 2 as column {
        let dy = row.index * column.index + time.s;
        let positionValue = shift + (visible ? vec3(sample.u, dy, 0) : vec3(-sample.u, 0, dy));
        draw curve positionValue render points samples 5 {
          look {
            let shifted = rgb(positionValue.x, positionValue.y, positionValue.z);
            color = mix(shifted, rgb(1, 0, 0), sample.u);
            alpha = visible ? 0.8 : 0.4;
            scale = 1 + column.index;
          }
        }
      }
    }
    life 100
  }`)
  assert.equal(command.kind, 'compose')
  const emitter = command.emitters[0]
  const packed = composePackedSampleProgram(emitter)
  const reference = composeSampleProgram(emitter)!
  assert.ok(packed)
  const values = new Float64Array(8)
  for (const time of [0, 50, 1500, 25, 50]) for (let index = 29; index >= 0; index--) {
    packed(index, time, values, 0)
    const { pos, color, alpha, scale } = reference(index, time)
    assert.deepEqual(Array.from(values), [...pos as number[], ...color as number[], alpha, scale])
  }
})

test('packed renderer data keeps exact canonical points after history buffers are reused', () => {
  const preview = createPreview(read(`pdraw particle compose packed at 2 3 4 {
    draw curve vec3(time.s * 0.147, sample.u, 0) render points samples 3 {
      look { glow additive; emission 0.24; color = rgb(0.28, sample.u, 1); }
    }
    life 80
  }`))
  const frame = preview.frame(3.5)
  const packed = frame.densePoints?.[0]
  assert.ok(packed)
  assert.equal(packed.count, 3)
  assert.equal(packed.look.emission, 0.24)
  assert.equal(frame.regularPoints?.length, 0)
  assert.equal(packed.values[0], Math.fround(0.175 * 0.147))
  for (let tick = 4; tick < 12; tick++) preview.frame(tick)
  const point = frame.points[1]
  assert.deepEqual(point.color, [0.28, 0.5, 1, 1])
  assert.equal(point.position[0], packed.origin[0] + 0.175 * 0.147)
  assert.equal(point.position[1], packed.origin[1] + 0.5)
})

test('large compose recipes keep declaration order and clamp animated appearance', () => {
  const lets = Array.from({ length: 700 }, (_, i) =>
    `let v${i} = ${i ? `v${i - 1}` : 'time.s'} + ${' '.repeat(36)}0.125;`).join('\n')
  const parsed = read(`pdraw particle compose many at ~ ~ ~ {
    ${lets}
    draw curve vec3(v699, sample.u, 0) render ribbon samples 2 {
      look { let tint = rgb(-0.2, sample.u, 1.4); color = tint; alpha = 1.2; }
    }
    life 40
  }`)
  assert.equal(parsed.kind, 'compose')
  const preview = createPreview(parsed)
  const frame = preview.frame(10)
  assert.equal(frame.count, 2)
  assert.equal(frame.segments.length, 1)
  const { from, to } = frame.segments[0]
  assert.deepEqual(from.position, [88, 0, 0])
  assert.deepEqual(to.position, [88, 1, 0])
  assert.deepEqual(from.color, [0, 0, 1, 1])
  assert.deepEqual(to.color, [0, 1, 1, 1])
  assert.equal(preview.frame(40).count, 0)
})

test('compose playback interpolates between cached and locally computed samples', () => {
  const command = read(`pdraw particle compose cached at ~ ~ ~ {
    draw curve vec3(time.s, sample.u, 0) render points samples 2
    look { alpha = 0.5; }
    life 80
    burst instanced
  }`)
  assert.equal(command.kind, 'compose')
  const preview = emission(command.emitters[0])
  const expected = [.5, 1, 1.5, 2].map(tick => emission(command.emitters[0]).frame(tick))
  const ticks: number[] = []
  useComposeSampleCache(command.emitters[0], tick => {
    ticks.push(tick)
    if (tick === 1) return new Float64Array([
      .05, 0, 0, NaN, NaN, NaN, .5, NaN,
      .05, 1, 0, NaN, NaN, NaN, .5, NaN,
    ])
  })
  assert.deepEqual([.5, 1, 1.5, 2].map(tick => preview.frame(tick)), expected)
  assert.deepEqual(ticks, [1, 2])
})

test('preparing a compose frame across multiple slices preserves interpolation and expiry', t => {
  const source = `pdraw particle compose prepared at ~ ~ ~ {
    draw curve vec3(time.s, sample.u, 0) render points samples 2
    draw curve vec3(sample.u, time.s, 1) render ribbon samples 3 {
      look { color = rgb(0, time.s, sample.u); }
    }
    life 40
  }`
  let clock = 0
  t.mock.method(performance, 'now', () => ++clock)
  const prepared = createPreview(read(source))
  const synchronous = createPreview(read(source))
  for (const tick of [20.5, 2, 39.5, 40]) {
    let ready = false
    let slices = 0
    while (!ready && slices++ < 50) ready = prepared.prepareFrame!(tick, clock + 4)
    assert.equal(ready, true)
    if (tick === 20.5) assert.ok(slices > 1)
    assert.deepEqual(prepared.frame(tick), synchronous.frame(tick))
  }
})

const longCompose = `pdraw particle compose long_animation at ~2 ~3 ~4 {
  draw curve vec3(time.s, sample.u, 0) render points samples 2 {
    look { glow additive; color = rgb(time.s / 40, sample.u, 0); }
  }
  life 640
}`

test('compose previews a full 640-tick lifetime with fractional frames and backward seeks', () => {
  const preview = createPreview(read(longCompose))
  assert.equal(preview.duration, 641)
  assert.ok(!preview.warnings.includes('warning.emitterWindow'))
  for (const tick of [400.5, 585.25, 638.5, 639.75, 640, 17.25, 585.25]) {
    assert.equal(preview.prepareFrame!(tick, Infinity), true)
    const frame = preview.frame(tick)
    if (tick === 640) {
      assert.equal(frame.count, 0)
      continue
    }
    const seconds = Math.min(tick, 639) / 20
    assert.equal(frame.count, 2)
    assert.equal(frame.densePoints?.[0].count, 2)
    frame.points.forEach((point, i) => {
      near(point.position[0], 2 + seconds)
      assert.deepEqual(point.position.slice(1), [3 + i, 4])
      near(point.color[0], seconds / 40)
      assert.equal(point.age, tick)
      assert.equal(point.life, 640)
    })
  }
})

test('normal-blended ribbons keep their late positions, colors and connections', () => {
  const preview = createPreview(read(longCompose
    .replace('points samples 2', 'ribbon samples 3')
    .replace('glow additive', 'glow none')))
  for (const tick of [399.5, 420, 582.5, 401.25]) {
    const { count, segments } = preview.frame(tick)
    assert.equal(count, 3)
    assert.equal(segments.length, 2)
    near(segments[0].from.position[0], 2 + tick / 20)
    near(segments[1].to.color[0], tick / 800)
    assert.deepEqual(segments[0].to.position, segments[1].from.position)
  }
  assert.equal(preview.frame(640).segments.length, 0)
})

test('a longer drawing keeps its own frames and expiry beside long compose', () => {
  const preview = createPreview(read(longCompose +
    '\npdraw particle draw line from ~-3 ~ ~ to ~-2 ~ ~ count 2 life 700'))
  assert.equal(preview.duration, 700)
  const frame = preview.frame(585.25)
  assert.equal(frame.count, 4)
  assert.deepEqual(frame.regularPoints?.map(point => point.position), [[-3, 0, 0], [-2, 0, 0]])
  near(frame.points[2].position[0], 2 + 585.25 / 20)
  assert.equal(preview.frame(640).count, 2)
  assert.equal(preview.frame(700).count, 0)
})

test('long compose seeks validate the original window and sample only requested later ticks', () => {
  const command = read(longCompose.replace('life 640', 'life 1000000'))
  assert.equal(command.kind, 'compose')
  const ticks: number[] = []
  useComposeSampleCache(command.emitters[0], tick => {
    ticks.push(tick)
    return undefined
  })
  const preview = createPreview(command)
  const tick = 999998.5
  assert.equal(preview.prepareFrame!(tick, Infinity), true)
  near(preview.frame(tick).points[0].position[0], 2 + tick / 20)
  assert.deepEqual(ticks, [...Array.from({ length: 400 }, (_, i) => i), 999998, 999999])
  assert.equal(preview.frame(1000000).count, 0)
  assert.equal(ticks.length, 402)
})

test('stateful emitter previews still report their limited window and reject late updates', () => {
  const emitter = 'pdraw particle emitter stateful sample count 1 with variable phase 0 ' +
    'update set phase "phase + 1" move { pos.x = phase; } life 640 rate 1 '
  const preview = createPreview(read(emitter + 'window 0 for 1 start'))
  assert.equal(preview.duration, 400)
  assert.deepEqual(preview.warnings, ['warning.emitterWindow'])
  const late = read(emitter + 'window 401 for 1 start')
  assert.throws(() => createPreview(late), { key: 'issue.emitterWindow' })
})

test('compose that reads particle state keeps its simulation window', () => {
  const preview = createPreview(read(longCompose.replace('vec3(time.s,', 'vec3(particle.ageTicks / 20,')))
  assert.equal(preview.duration, 400)
  assert.deepEqual(preview.warnings, ['warning.emitterWindow'])
  assert.equal(preview.frame(20).points[0].position[0], 3)
})

test('composed Armillary reproduces every legacy rail and tick at multiple times', () => {
  for (const [modern, legacy, count, edges] of [
    [armillaryRails, legacyRails, 1458, 1440],
    [armillaryMarks, legacyMarks, 960, 768],
  ] as const) {
    const parsed = read(modern)
    assert.equal(parsed.kind, 'compose')
    if (parsed.kind !== 'compose') continue
    assert.equal(parsed.emitters.length, 1)
    assert.equal(parsed.emitters[0].sample.count, count)
    const next = createPreview(parsed)
    const before = createPreview(read(legacy))
    assert.equal(next.duration, before.duration)
    for (const tick of [0, 13, 27.5, 75, 118, 127, 128]) {
      const a = next.frame(tick)
      const b = before.frame(tick)
      assert.equal(a.count, b.count)
      assert.equal(a.segments.length, b.segments.length)
      if (tick === 75) assert.equal(a.segments.length, edges)
      a.segments.forEach(({ from, to }, i) => {
        compare(from, b.segments[i].from)
        compare(to, b.segments[i].to)
      })
    }
  }
})

test('one shared ring pose keeps rails and marks attached when counts or sampling change', () => {
  const source = armillaryRailsAndMarks.replace('repeat 6 as ring', 'repeat 8 as ring')
    .replace('repeat 3 as rail', 'repeat 5 as rail').replace('count 32 as mark', 'count 48 as mark')
    .replace('ribbon samples 81', 'ribbon samples 62')
  const command = read(source)
  assert.equal(command.kind, 'compose')
  if (command.kind !== 'compose') return
  assert.deepEqual(command.emitters.map(e => [e.name, e.sample.count, e.strand]),
    [['pd3d_armillary', 2480, 62], ['pd3d_armillary.2', 1920, 5]])
  const { segments } = createPreview(command).frame(40)
  assert.equal(segments.length, 8 * 5 * 61 + 8 * 48 * 4)
  const origin = [0, 7, 0]
  const radius = (p: Point) => Math.hypot(...p.position.map((v, i) => v - origin[i]))
  near(radius(segments[2 * 61].from), 2.3) // middle rail
  const firstMark = segments[8 * 5 * 61].from
  near(radius(firstMark), 2.3 - .16)
  near(radius(segments[8 * 5 * 61 + 3].to), 2.3 + .23)
  const lastOuter = segments[(8 * 5 - 3) * 61].from
  near(radius(lastOuter), 2.3 + 7 * .62)
  assert.ok(lastOuter.color.every(v => v >= 0 && v <= 1))
})

test('curves can override shape with scoped formulas and offsets without changing attachment', () => {
  const model = createPreview(read(`pdraw particle compose demo at ~ ~ ~ {
    repeat 2 as ring {
      path circle radius (radius)
      transform rotate_y(PI/2)
      along path count 4 as mark {
        draw curve (vec3(sample.u * 0.5,0,0)) offset local.tangent (sample.u * bend) render ribbon samples 3
        look {
          alpha = opacity
          let opacity = 0.75
        }
      }
      let radius = ring.count + ring.index
      let bend = 0.2
    }
  }`))
  const { segments } = model.frame(0)
  assert.equal(segments.length, 16)
  const close = (actual: number[], expected: number[]) => actual.forEach((v, i) => near(v, expected[i]))
  close(segments[0].from.position, [0, 0, -2])
  close(segments[1].to.position, [.2, 0, -2.5])
  close(segments[2].from.position, [2, 0, 0])
  close(segments[8].from.position, [0, 0, -3])
  near(segments[0].from.color[3], .75)
})

test('compose stays one logical command in editor and preserves separators when copied', () => {
  const source = 'pdraw camera look 12 10 16 0 7 0 40 0\n\n' + armillaryRailsAndMarks + '\n\npdraw draw circle'
  const command = read(source)
  assert.equal(command.kind, 'sequence')
  if (command.kind !== 'sequence') return
  assert.deepEqual(command.commands.map(entry => entry.command.kind), ['camera', 'compose', 'draw'])
  const lines = copyCommands(source).split('\n')
  assert.equal(lines.length, 3)
  assert.ok(lines[1].startsWith('/pdraw particle compose'))
  assert.match(lines[1], /offset local.y \(0.083 \* side\) render ribbon/)
  const copied = read(lines[1])
  assert.equal(copied.kind, 'compose')
  const at = source.indexOf('0.083 * side')
  const formula = formulaAt(source, at)
  assert.ok(formula?.inBlock)
  const change = compileFormulaDraft(source, formula, '0.21 * side')
  assert.equal(change.issue, undefined)
  assert.equal(change.formula?.source, '0.21 * side')
})

test('compose rejects unsupported combinations and caps the entire expansion before playback', () => {
  const wrap = (body: string) => 'pdraw particle compose demo at ~ ~ ~ { ' + body + ' }'
  const range = parseCommand(wrap(`repeat 2 as ring { draw circle radius (2) render points samples ${MAX_COMPOSE_SAMPLES / 2 + 1}; }`)).issue
  assert.equal(range?.key, 'issue.range')
  assert.equal(parseCommand(wrap('draw line radial from 0 to 1 render ribbon samples 5;')).issue?.key, 'issue.expected')
  assert.equal(parseCommand(wrap('draw curve (vec3(0)) render points samples 1 seam duplicate;')).issue?.key, 'issue.option')
  const invalid = parseCommand(wrap('draw circle radius (missing) render ribbon samples 3;')).issue
  assert.equal(invalid?.key, 'issue.formula')
  const dryrun = createPreview(read(wrap('draw circle radius (2) render ribbon samples 3;') + ' dryrun'))
  assert.equal(dryrun.frame(0).count, 0)
})

test('compose lowers each ribbon after resolving glow and additive inheritance', () => {
  const ribbon = 'draw line from 0 0 0 to 1 0 0 render ribbon samples 3'
  const command = read(`pdraw particle compose blend at ~ ~ ~ {
    look { glow normal; }
    ${ribbon};
    ${ribbon} { look { glow additive; } }
    ${ribbon} { look { glow none; } }
    ${ribbon} { look { additive false; glow additive; } }
    ${ribbon} { look { glow additive; additive false; } }
    ${ribbon} { look { glow additive; emission 0.5; } }
    burst instanced;
  }`)
  assert.equal(command.kind, 'compose')
  assert.deepEqual(command.emitters.map(({ name, action, mode, look }) => [name, action, mode, look.glow, look.additive]), [
    ['blend', 'burst', 'standard', true, false],
    ['blend.2', 'burst', 'instanced', true, true],
    ['blend.3', 'burst', 'standard', false, false],
    ['blend.4', 'burst', 'standard', true, false],
    ['blend.5', 'burst', 'standard', true, false],
    ['blend.6', 'burst', 'standard', true, true],
  ])
  for (const [look, mode, additive] of [['', 'instanced', true], ['look { additive false; }', 'standard', false]] as const) {
    const result = read(`pdraw particle compose ribbon at ~ ~ ~ { ${ribbon}; ${look} }`)
    assert.equal(result.kind, 'compose')
    assert.equal(result.emitters[0].mode, mode)
    assert.deepEqual(result.emitters[0].look, { additive, glow: true })
  }
})

test('ordinary centerline ribbons break at invalid or invisible samples and reconnect on recovery', () => {
  const command = read(`pdraw particle compose gaps at 0.0 0.0 0.0 {
    draw curve vec3(sample.index == 2 && time.s < 1 ? pow(-1, 0.5) : sample.index, 0, 0)
      render ribbon samples 8 { look { glow normal; alpha = sample.index == 5 && time.s < 1 ? 0.001 : 0.5; } }
  }`)
  const preview = createPreview(command)
  const broken = preview.frame(0).segments
  assert.deepEqual(broken.map(({ from, to }) => [from.position[0], to.position[0]]), [[0, 1], [3, 4], [6, 7]])
  for (const segment of broken) {
    assert.ok(!('edge' in segment))
    assert.equal(segment.before, undefined)
    assert.equal(segment.after, undefined)
  }
  assert.equal(preview.frame(20).segments.length, 7)
})


test('compose counts every declared draw and permits the expanded sampling boundary', () => {
  const prefix = 'pdraw particle compose large at ~ ~ ~ { '
  const dot = 'draw dot render points samples 1; '
  const manyDraws = read(prefix + dot.repeat(33) + '}')
  assert.equal(manyDraws.kind, 'compose')
  assert.equal(manyDraws.emitters.length, 33)
  const expanded = read(prefix + `repeat 2 as row { draw dot render points samples ${MAX_COMPOSE_SAMPLES / 2}; } }`)
  assert.equal(expanded.kind, 'compose')
  assert.equal(expanded.emitters[0].sample.count, MAX_COMPOSE_SAMPLES)
})

test('compose previews every sample beyond the ordinary emitter capacity', () => {
  const source = 'pdraw particle compose dense at 0 0 0 { life 2; draw curve vec3(sample.index, 0, 0) render points samples 65537; }'
  const preview = createPreview(read(source))
  const frame = preview.frame(0)
  assert.equal(frame.count, 65_537)
  assert.deepEqual(frame.points.at(-1)?.position, [65_536.5, 0, .5])
  assert.ok(!preview.warnings.includes('warning.emitterCapacity'))
})

test('phase moves one attachment along a guide without changing its siblings', () => {
  const command = read(`pdraw particle compose orbit at ~ ~ ~ {
    path circle plane xy radius (3)
    along path count 2 as mark {
      draw line radial from 0 to 1 render ribbon samples 2
    }
    along path count 1 as star phase (0.25 * time.s + star.u) {
      draw curve (vec3(0)) render points samples 1
      look { glow none; style square; }
    }
  }`)
  const model = createPreview(command)
  const a = model.frame(0), b = model.frame(20)
  assert.equal(a.count, 5)
  assert.deepEqual(a.segments.map(({ from, to }) => [from.position, to.position]),
    b.segments.map(({ from, to }) => [from.position, to.position]))
  assert.deepEqual(a.points[0].position, [3, 0, 0])
  near(b.points[0].position[0], 0)
  near(b.points[0].position[1], 3)
  assert.equal(b.points[0].look.style, 'square')
})

test('compose carries scene material through to points and ribbon with draw-local overrides', () => {
  const source = 'pdraw particle compose material_check at 0 0 0 { look { emission 2; depth_fade 0.5; distortion 4; dispersion 0.5; refraction_tint 0.25; } draw line from 0 0 0 to 1 0 0 render ribbon samples 3; draw dot render points samples 1 { look { emission 0; depth_fade 0; distortion 0; } } }'
  const { command, issue, warnings } = parseCommand(source)
  assert.ok(command, JSON.stringify(issue))
  assert.deepEqual(warnings, ['warning.worldLook'])
  const { count, points, segments } = createPreview(command).frame(0)
  assert.equal(count, 4)
  assert.equal(points.length, 1)
  assert.equal(segments.length, 2)
  const inherited = { emission: 2, depth_fade: .5, distortion: 4, dispersion: .5, refraction_tint: .25 }
  assert.deepEqual(points[0].look, { ...inherited, emission: 0, depth_fade: 0, distortion: 0 })
  for (const { from, to } of segments) {
    assert.deepEqual(from.look, { ...inherited, additive: true, glow: true })
    assert.deepEqual(to.look, from.look)
  }
})

test('compose and block emitter use the same static material ranges and reject duplicates', () => {
  const commands = [
    (look: string) => 'pdraw particle compose material_check at 0 0 0 { look { ' + look + ' } draw dot render points samples 1; }',
    (look: string) => 'pdraw particle emitter material_block at 0 0 0 { emit burst count 1; look { ' + look + ' } }',
  ]
  for (const wrap of commands) {
    const source = wrap('emission 2;')
    const { command, issue, warnings } = parseCommand(source)
    assert.ok(command, JSON.stringify(issue))
    assert.deepEqual(warnings, [])
    assert.equal(createPreview(command).frame(0).points[0].look.emission, 2)
    const spaced = parseCommand(wrap('emission 2 depth_fade 0.5 distortion 4 dispersion 0.5 refraction_tint 0.25'))
    assert.ok(spaced.command, JSON.stringify(spaced.issue))
    assert.deepEqual(spaced.warnings, ['warning.worldLook'])
    for (const [field, limit] of Object.entries({ emission: 8, depth_fade: 16, distortion: 32, dispersion: 1, refraction_tint: 1 })) {
      assert.ok(parseCommand(wrap(field + ' ' + limit + ';')).command)
      assert.equal(parseCommand(wrap(field + ' ' + (limit + 1) + ';')).issue?.key, 'issue.range')
      assert.equal(parseCommand(wrap(field + ' -1;')).issue?.key, 'issue.range')
    }
    assert.equal(parseCommand(wrap('emission 1; emission 2;')).issue?.key, 'issue.duplicate')
    assert.equal(parseCommand(wrap('emission "2";')).issue?.key, 'issue.number')
  }
})
