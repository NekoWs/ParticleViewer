import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { editorLink, previewIframe, previewLink, previewLocation } from '../src/ui/preview-location.ts'
import { playbackShortcut } from '../src/ui/player-controls.ts'
import { hidesTrailHead } from '../src/command/appearance.ts'
import { chatCommand } from '../src/command/input.ts'
import { copyCommands, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { emission } from '../src/preview/emission.ts'
import { exampleGroups, examples } from '../src/ui/examples.ts'
import { Timeline, timecode } from '../src/ui/timeline.ts'

function preview(source: string) {
  const parsed = parseCommand(source)
  assert.ok(parsed.command, parsed.issue?.key + ' at ' + parsed.issue?.offset)
  return createPreview(parsed.command)
}

test('a one-tick instanced start keeps its full batch moving after the window closes', () => {
  const source = 'pdraw particle emitter wave at 0.0 3 0.0 sample count 65537 ' +
    'spawn set pos.x "sample.ordinal" move set velocity.y "0.125" ' +
    'life -1 rate all max all window 0 until 1 start instanced'
  const model = preview(source)
  assert.ok(model.duration > 8)
  assert.ok(!model.warnings.includes('warning.emitterCapacity'))
  const frame = model.frame(2)
  assert.equal(frame.count, 65_537)
  assert.deepEqual(frame.points.at(-1)?.position, [65_536, 3.25, 0])
  for (const capped of [source.replace('instanced', 'standard'), source.replace('until 1', 'until 3')]) {
    const limited = preview(capped)
    assert.ok(limited.warnings.includes('warning.emitterCapacity'))
    assert.equal(limited.frame(0).count, 65_536)
  }
})

test('cube UV cells follow the original emitter sample after filtering and across emission cycles', () => {
  const source = 'pdraw particle emitter uv_test sample count 5 filter "mod(i, 2) == 0" ' +
    'look model particledrawing:builtin/cube uv_grid 1 2 2 life 12 rate all max 20 start instanced'
  const model = preview(source)
  assert.deepEqual(model.frame(1).points.map(point => point.uvGridIndex), [0, 2, 4, 0, 2, 4])
  for (const invalid of [
    source.replace('1 2 2', '0 2 2'), source.replace('1 2 2', '1 17 2'), source.replace('1 2 2', '1 2 1.5'),
    source.replace('builtin/cube', 'builtin/octahedron'), source.replace('start instanced', 'burst gpu'),
    source.replace('start instanced', 'start synced'), source.replace('life 12', 'strand 5 life 12'),
    source.replace('sample count 5', 'sample curve "vec3(u,0,0)" count 5'),
  ]) assert.ok(parseCommand(invalid).issue, invalid)
  const definition = source.replace('start instanced', '')
  for (const launch of ['start uv_test synced', 'burst uv_test gpu']) {
    assert.throws(() => preview(definition + '\npdraw particle ' + launch), /uv_grid|issue.option/)
  }
})

test('the built-in examples are localized and independently previewable', () => {
  assert.equal(examples.length, 16)
  assert.equal(new Set(examples.map(example => example.id)).size, examples.length)
  assert.deepEqual(exampleGroups.map(group => group.id), ['basics', 'compose', 'emitter', 'showcase'])
  const locales = ['en', 'zh-CN'].map(tag =>
    JSON.parse(readFileSync(new URL('../src/i18n/' + tag + '.json', import.meta.url), 'utf8')) as Record<string, string>)

  for (const locale of locales) {
    assert.ok(!Object.keys(locale).some(key => key.startsWith('lesson.') || key.endsWith('.step1') || key.endsWith('.step2')))
  }

  for (const { id, entries } of exampleGroups) {
    assert.ok(locales.every(locale => locale['examples.group.' + id]?.trim()), id)
    for (const example of entries) {
      assert.ok(example.id.startsWith(id + '-'), example.id)
      const key = 'examples.' + example.id
      assert.ok(locales.every(locale => locale[key]?.trim()), example.id)
      const copied = copyCommands(example.command)
      const model = preview(copied)
      assert.equal(model.camera, undefined, example.id)
      assert.ok(example.poster >= 0 && example.poster < model.duration, example.id)
      const frame = model.frame(example.poster)
      assert.equal(frame.nonFinite, undefined, example.id)
      const visible = (point: typeof frame.points[number]) => point.color[3] > .025 && point.scale > 0 && !point.look.light_only
      assert.ok(frame.points.some(point => visible(point) && !hidesTrailHead(point.look)) ||
        frame.segments.some(({ from, to }) => visible(from) || visible(to)) || frame.trails?.length, example.id)
    }
  }
})

test('braided torus ribbons stay separate and firework shells trigger subemitted trails', () => {
  const ribbons = examples.find(example => example.id === 'compose-ribbons')!
  const ribbonFrame = preview(ribbons.command).frame(ribbons.poster)
  assert.equal(ribbonFrame.count, 4 * 145)
  assert.equal(ribbonFrame.segments.length, 4 * 144)

  const fireworks = examples.find(example => example.id === 'emitter-fireworks')!
  const burst = preview(fireworks.command)
  assert.equal(burst.frame(1).count, 2)
  assert.ok(burst.frame(fireworks.poster).count > 80)
  assert.ok(burst.frame(fireworks.poster).trails?.length)
})

test('the supernova showcase combines core rings, ignition flash, shockwaves, and seeded plasma jets', () => {
  const nova = examples.find(example => example.id === 'showcase-supernova')!
  const copied = copyCommands(nova.command)
  const { command } = parseCommand(copied)
  assert.ok(command?.kind === 'compose')
  const frame = createPreview(command).frame(nova.poster)
  assert.equal(frame.count, 8 * 73 + 1 + 3 * 97 + 44 * 25)
  assert.equal(frame.segments.length, 8 * 72 + 3 * 96 + 44 * 24)
  assert.deepEqual(preview(copied).frame(nova.poster).segments.at(-1), frame.segments.at(-1))
})

test('repeat_each expands pointset seeds consecutively before resolving rate all and max all', () => {
  const setup = 'pdraw particle pointset define seeds points 2 0 0 0 5 0 0\n'
  const emitter = 'pdraw particle emitter sample_test sample pointset seeds repeat_each '
  const frame = preview(setup + emitter + '3 spawn { pos.y = i; scale = n } rate all max all burst').frame(0)
  assert.deepEqual(frame.points.map(point => point.position), [[0, 0, 0], [0, 1, 0], [0, 2, 0], [5, 3, 0], [5, 4, 0], [5, 5, 0]])
  assert.ok(frame.points.every(point => point.scale === 6))
  assert.equal(parseCommand(emitter + '0 burst').issue?.key, 'issue.range')
  assert.throws(() => preview(setup + emitter + '65536 burst'), { key: 'issue.particleLimit' })
})

test('strand launches use a burst or a single batch and restrict instanced rendering', () => {
  const band = 'pdraw particle emitter strand_mode at 0.0 0.0 0.0 sample count 8 spawn vec3(u*3,0,0) strand 8 life 60'
  assert.equal(parseCommand(band + ' burst instanced').issue?.key, 'issue.strandLaunch')
  assert.equal(parseCommand(band + ' start standard').issue?.key, 'issue.strandLaunch')
  assert.equal(parseCommand(band + ' look glow additive soft 1 burst instanced').issue?.key, 'issue.strandLaunch')
  assert.throws(() => preview(band + '\npdraw particle start strand_mode standard'), { key: 'issue.strandLaunch' })
  for (const launch of ['burst', 'look glow additive burst instanced', 'rate all max all window 0 until 1 start standard']) {
    const model = preview(`${band} ${launch}`)
    const frame = model.frame(0)
    assert.equal(frame.count, 8)
    assert.equal(frame.segments.length, 7)
    assert.deepEqual(frame.segments.map(({ from }) => from.position),
      Array.from({ length: 7 }, (_, i) => [i / 7 * 3, 0, 0]))
    assert.deepEqual(frame.segments[6].to.position, [3, 0, 0])
    assert.equal(model.frame(60).count, 0)
  }
})

test('closing an emitter fades its strand before removing its particles', () => {
  const closing = preview(`pdraw particle emitter closing_test sample count 3
    with variable closing 0 update { closing = t >= 2000 ? 1 : 0 }
    with state leave_ticks 0
    let { brightness = 1 - smoothstep(0, 9, leave_ticks) }
    both { pos.x = i; color.r = brightness; color.g = brightness; color.b = brightness }
    move { leave_ticks = leave_ticks + closing }
    kill "leave_ticks >= 10"
    look glow additive strand 3 life 60 rate all max all burst instanced`)
  assert.equal(closing.frame(39).count, 3)
  assert.ok(closing.frame(39).segments.some(segment => segment.from.color[0] > 0))
  const midFade = closing.frame(44).segments[0].from.color[0]
  assert.ok(midFade > 0 && midFade < 1)
  const faded = closing.frame(49)
  assert.equal(faded.count, 3)
  assert.ok(faded.segments.every(segment => segment.from.color.slice(0, 3).every(channel => channel === 0)))
  assert.equal(closing.frame(50).count, 0)
})

test('syntax spans follow the game categories, including escaped formula whitespace', () => {
  assert.equal(chatCommand('pdraw draw text "A  B\nC"'), '/pdraw draw text "A  B\\nC"')
  const source = '/pdraw draw expr count 4 "vec3(u,\\nPI,0)" look style square glow true emission 1 size 0.2'
  const parsed = parseCommand(source)
  assert.ok(parsed.command)
  const span = (token: string, kind: string) => assert.ok(parsed.spans.some(
    item => source.slice(item.from, item.to) === token && item.kind === kind,
  ), token)
  span('expr', 'keyword')
  span('4', 'number')
  span('vec3', 'function')
  span('u', 'variable')
  span('PI', 'number')
  span(',', 'operator')
  span('square', 'keyword')
  span('true', 'keyword')
  span('1', 'value')
  span('0.2', 'number')
  assert.equal(parseCommand('/pdraw animation play meteor').issue?.key, 'issue.animation')
  assert.equal(parseCommand('/pdraw draw circle radius').issue?.kind, 'incomplete')
})

test('draw samples position, staggered births, action delay and lifetime in game ticks', () => {
  const model = preview('/pdraw particle draw line from 0 1 0 to ~2 ~1 ~ count 3 life 12 stagger 2 then delay 1 then move 0 3 0 6')
  assert.equal(model.duration, 16)
  assert.equal(model.frame(0).count, 1)
  assert.deepEqual(model.frame(0).points[0].position, [.5, 1, .5])
  assert.equal(model.frame(4).count, 3)
  assert.equal(model.frame(6).points[1].position[1], 1)
  assert.equal(model.frame(9).points[1].position[1], 2.5)
  assert.equal(model.frame(12).count, 2)
  assert.equal(model.frame(16).count, 0)
})

test('lifetime curves apply destination easing and multiply the base appearance', () => {
  const model = preview('/pdraw draw dot look color #ff000080 alpha_curve 0:0,10:1:step,20:0')
  assert.equal(model.frame(9).points[0].color[3], 0)
  assert.equal(model.frame(10).points[0].color[3], 128 / 255)
  assert.equal(model.frame(15).points[0].color[3], 64 / 255)
})

test('group actions recover from zero scale and use relative path displacement', () => {
  const model = preview('/pdraw draw circle at ~ ~ ~ count 2 then scale_to 0 0 then delay 1 then scale_to 1 4 then move_path 4 2,3,4;2,7,4')
  assert.equal(model.frame(0).points[0].scale, 0)
  assert.equal(model.frame(3).points[0].scale, .5)
  assert.deepEqual(model.frame(5).points[0].position, [1.5, 4, 0])
})

test('emitter interpolation and rewind reproduce the same frame', () => {
  const model = preview('/pdraw particle emitter rising sample count 4 with variable phase 0 update set phase "phase + 1" spawn vec3(phase,0,u) move vec3(0,0.1,0) life 8 rate 1 window 0 for 30 start')
  const frame = model.frame(1)
  assert.equal(frame.count, 2)
  assert.deepEqual(frame.points[0].position, [1, .1, 0])
  assert.ok(Math.abs(model.frame(1.5).points[0].position[1] - .15) < 1e-10)
  model.frame(24)
  assert.deepEqual(model.frame(1), frame)
  assert.equal(model.frame(model.duration).count, 0)
})

test('reverse scrubbing reuses visited emitter ticks and their fractional frames', () => {
  const { command } = parseCommand('/pdraw particle emitter rewind sample count 16 move { pos.y = t / 50 + u } rate all life 180 burst')
  assert.ok(command?.kind === 'emitter')
  const motion = command.motion.get('pos.y')!
  let evaluations = 0
  command.motion.set('pos.y', vars => {
    evaluations++
    return motion(vars)
  })
  const model = createPreview(command)
  const frames = Array.from({ length: 170 }, (_, tick) => model.frame(tick + .5))
  const afterForward = evaluations
  for (let tick = frames.length - 1; tick >= 0; tick--) assert.deepEqual(model.frame(tick + .5), frames[tick])
  assert.equal(evaluations, afterForward)
})

test('emitter seeks resume from a checkpoint with update, trail and subemitter state', () => {
  const { command, issue } = parseCommand('/pdraw particle emitter sparks sample count 4 with variable phase 0 ' +
    'update set phase "phase + 1" move { pos.y = phase / 50 + u } rate 2 life 8 window 0 for 180 ' +
    'subemit count 1 life 4 speed 1 scale 1 look trail 4 trail_linger 3 start')
  assert.ok(command?.kind === 'emitter', issue?.key)
  const update = command.updates.get('phase')!
  let evaluations = 0
  command.updates.set('phase', vars => {
    evaluations++
    return update(vars)
  })
  const model = emission(command, undefined, undefined, [], 700)
  const expected = model.frame(57.5)
  assert.ok(expected.trails?.length)
  assert.ok(expected.points.some(point => point.life === 4))
  model.frame(179)

  const beforeRewind = evaluations
  model.frame(48)
  assert.equal(evaluations, beforeRewind)
  assert.deepEqual(model.frame(57.5), expected)
  assert.equal(evaluations - beforeRewind, 10)
})

test('rewinding past retained ticks never blends two random emitter histories', () => {
  const { command } = parseCommand('/pdraw particle emitter rewind sample count 1000 spawn { pos.x = random() } rate all life 100 burst')
  assert.ok(command?.kind === 'emitter')
  assert.equal(command.birth.get('pos.x')?.usesRandom, true)
  let serial = 0
  command.birth.set('pos.x', Object.assign(() => ++serial, { usesRandom: true as const }))
  const model = createPreview(command)
  model.frame(85)
  const position = model.frame(0).points[0].position
  for (let tick = .5; tick <= 12; tick += .5) assert.deepEqual(model.frame(tick).points[0].position, position)
})

test('emitter interpolation keeps serials aligned across a removal', () => {
  const model = preview('/pdraw particle emitter sparks sample count 4 spawn vec3(i,0,0) move vec3(0,1,0) kill "i==1 && age>=2" rate all life 10 burst')
  assert.deepEqual(model.frame(1.5).points.map(point => point.position), [
    [0, 1.5, 0], [1, 1, 0], [2, 1.5, 0], [3, 1.5, 0],
  ])
  assert.deepEqual(model.frame(2).points.map(point => point.position), [[0, 2, 0], [2, 2, 0], [3, 2, 0]])
})

test('timeline steps by frame and second and keeps the frame when changing commands', () => {
  const timeline = new Timeline()
  timeline.replace(100, true)
  timeline.step(1)
  timeline.step(20)
  assert.equal(timecode(timeline.frame), '00:01.05')
  timeline.toggle()
  timeline.advance(.025)
  assert.equal(timeline.frame, 21.5)
  timeline.replace(80, false)
  assert.equal(timeline.frame, 21.5)
  timeline.seek(80)
  timeline.toggle()
  assert.equal(timeline.frame, 0)
  assert.equal(timeline.playing, true)
  timeline.advance(.05)
  timeline.replay()
  assert.equal(timeline.frame, 0)
  assert.equal(timeline.playing, true)
  timeline.seek(0)
  assert.equal(timeline.playing, false)
  timeline.replace(0, true)
  timeline.replay()
  assert.equal(timeline.playing, false)
})

test('embed parameters keep command characters and control timeline visibility and playback', () => {
  const command = '/pdraw draw circle look color #AACCEE\n/pdraw draw expr "vec3(u+1,0,0)"'
  const search = new URLSearchParams({ preview: '1', timeline: '0', autoplay: 'false', command })
  assert.deepEqual(previewLocation('?' + search), { only: true, timeline: false, autoplay: false, command })
  assert.deepEqual(previewLocation('?preview=true'), { only: true, timeline: true, autoplay: true, command: undefined })
  assert.deepEqual(previewLocation('?timeline=0&command='), { only: false, timeline: true, autoplay: false, command: '' })
})

test('embedded playback wraps without stopping and regular playback ends at its duration', () => {
  const player = new Timeline()
  player.replace(10, true)
  player.seek(9.5)
  player.toggle()
  player.advance(.05, true)
  assert.equal(player.frame, .5)
  assert.equal(player.playing, true)
  player.seek(9.5)
  player.toggle()
  player.advance(.05)
  assert.equal(player.frame, 10)
  assert.equal(player.playing, false)
})

test('compressed preview links keep long scripts, camera and time in the fragment', () => {
  const source = Array.from({ length: 4000 }, (_, index) =>
    `/pdraw draw circle look color #12345680\n# 示例 & + ${index}\r\n`).join('')
  const camera = [12.34567, -3.2211, 9, 0, 1.10023, 2, 38.1234] as const
  const tick = 487.125
  const url = new URL(previewLink('https://example.test/studio?autoplay=0#editor', { source, camera, tick }, true))
  assert.equal(url.search, '?preview=1&timeline=1')
  assert.match(url.hash, /^#p=[a-zA-Z0-9_-]+$/)
  assert.ok(url.href.length < source.length / 5)
  assert.deepEqual(previewLocation(url.search, url.hash), {
    only: true, timeline: true, autoplay: false, command: source,
    camera: [12.346, -3.221, 9, 0, 1.1, 2, 38.123], tick,
  })
  assert.match(previewIframe(url.href, '3D "scene"'), /timeline=1#p=/)
  assert.match(previewIframe(url.href, '3D "scene"'), /title="3D &quot;scene&quot;"/)
})

test('opening a shared preview in the editor preserves the script, camera and tick', () => {
  const source = '/pdraw draw circle look color #12345680\n# 示例 & +'
  const camera = [10, -3, 9, 0, 1, 2, 42] as const
  const tick = 17.5
  const shared = new URL(previewLink('https://example.test/studio/', { source, camera, tick }, false))
  assert.equal(previewLocation(shared.search, shared.hash).autoplay, true)
  shared.searchParams.set('autoplay', '1')
  shared.searchParams.set('ref', 'gallery')
  const editor = new URL(editorLink(shared.href))
  assert.equal(editor.hash, shared.hash)
  assert.deepEqual(previewLocation(editor.search, editor.hash), {
    only: false, timeline: true, autoplay: false, command: source, camera, tick,
  })
  assert.deepEqual([...editor.searchParams.keys()], ['ref'])
  assert.equal(editor.searchParams.get('ref'), 'gallery')
  assert.equal(editor.pathname, '/studio/')
})

test('standalone and embedded legacy command queries still work with other fragments', () => {
  const command = '/pdraw draw circle look color #12345680\n# 示例 & +'
  const old = new URL('https://example.test/studio/?preview=1&autoplay=0&timeline=0')
  old.searchParams.set('command', command)
  assert.deepEqual(previewLocation(old.search, '#p=corrupt'), { only: true, timeline: false, autoplay: false, command })
  const editor = new URL(editorLink(old.href))
  assert.deepEqual(previewLocation(editor.search, '#section'), { only: false, timeline: true, autoplay: false, command })
  assert.equal(editor.searchParams.get('command'), command)
  const shared = new URL(previewLink(old.href, { source: command }, false))
  const iframe = previewIframe(shared.href, 'PV')
  assert.match(iframe, /preview=1&amp;timeline=0#p=/)
  assert.deepEqual(previewLocation(shared.search, shared.hash), { only: true, timeline: false, autoplay: true, command })
})

test('player shortcuts skip one second while playing, or pause on a shifted single-frame step', () => {
  const modifiers = { shiftKey: false, metaKey: false, ctrlKey: false, altKey: false }
  assert.deepEqual(playbackShortcut({ ...modifiers, key: ' ' }), { type: 'toggle' })
  assert.deepEqual(playbackShortcut({ ...modifiers, key: 'r' }), { type: 'replay' })
  assert.deepEqual(playbackShortcut({ ...modifiers, key: 'R', shiftKey: true }), { type: 'replay' })
  assert.equal(playbackShortcut({ ...modifiers, key: 'r', ctrlKey: true }), undefined)
  assert.deepEqual(playbackShortcut({ ...modifiers, key: 'ArrowRight' }), { type: 'step', ticks: 20, keepPlaying: true })
  assert.deepEqual(playbackShortcut({ ...modifiers, key: 'ArrowLeft', shiftKey: true }), { type: 'step', ticks: -1, keepPlaying: false })
  assert.equal(playbackShortcut({ ...modifiers, key: 'ArrowLeft', altKey: true }), undefined)
  const player = new Timeline()
  player.replace(80, true)
  player.toggle()
  player.step(20, true)
  assert.equal(player.frame, 20)
  assert.equal(player.playing, true)
  player.step(-1)
  assert.equal(player.frame, 19)
  assert.equal(player.playing, false)
})

test('locale files expose identical keys and placeholders', () => {
  const read = (locale: string): Record<string, string> =>
    JSON.parse(readFileSync(new URL('../src/i18n/' + locale + '.json', import.meta.url), 'utf8'))
  const zh = read('zh-CN')
  const en = read('en')
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const [key, value] of Object.entries(en)) {
    const tokens = (message: string) => (message.match(/\{\w+}/g) ?? []).sort()
    assert.deepEqual(tokens(value), tokens(zh[key]), key)
  }
})
