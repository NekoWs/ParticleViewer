import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { previewIframe, previewLink, previewLocation } from '../src/ui/preview-location.ts'
import { playbackShortcut } from '../src/ui/player-controls.ts'
import { hidesTrailHead } from '../src/command/appearance.ts'
import { chatCommand } from '../src/command/input.ts'
import { copyCommands, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { exampleGroups, examples } from '../src/ui/examples.ts'
import { Timeline, timecode } from '../src/ui/timeline.ts'

function preview(source: string) {
  const parsed = parseCommand(source)
  assert.ok(parsed.command, parsed.issue?.key + ' at ' + parsed.issue?.offset)
  return createPreview(parsed.command)
}

test('all 92 effect recipes have localized instructions and a runnable, visible comparison', () => {
  assert.equal(examples.length, 92)
  assert.equal(new Set(examples.map(example => example.id)).size, examples.length)
  assert.deepEqual(exampleGroups.map(group => group.id), [
    'geometry', 'appearance', 'choreography', 'emitters', 'morphs', 'pointsets', 'fields', 'scripts', 'runtime',
  ])
  const locales = ['en', 'zh-CN'].map(tag =>
    JSON.parse(readFileSync(new URL('../src/i18n/' + tag + '.json', import.meta.url), 'utf8')) as Record<string, string>)
  for (const group of exampleGroups) {
    assert.ok(group.entries.length)
    assert.ok(locales.every(locale => locale['examples.group.' + group.id]), group.id)
  }
  for (const example of examples) {
    const key = 'examples.' + example.id
    assert.ok(locales.every(locale => ['', '.step1', '.step2', '.try'].every(suffix => locale[key + suffix]?.trim())), example.id)
    assert.equal(example.command.split(example.before).length, 2, example.id)
    assert.notEqual(example.command, example.comparison, example.id)
    const observations = [example.command, example.comparison].map(source => {
      const parsed = parseCommand(source)
      const copied = parseCommand(copyCommands(source))
      assert.ok(parsed.command && !parsed.issue, example.id + ': ' + parsed.issue?.key)
      assert.ok(copied.command && !copied.issue, example.id + ': copied ' + copied.issue?.key)
      // Text sampling uses the browser's canvas and fonts.
      if (parsed.command.kind === 'draw' && parsed.command.figures.some(figure => figure.shape === 'text')) return
      const model = createPreview(parsed.command)
      assert.ok(example.poster >= 0 && example.poster < Math.max(1, model.duration), example.id)
      const poster = model.frame(example.poster)
      const visible = poster.points.some(point => point.color[3] > .025 && point.scale > 0 && !hidesTrailHead(point.look))
      assert.ok(visible || poster.segments.length || poster.trails?.length, example.id)
      const copiedModel = createPreview(copied.command)
      assert.deepEqual(copiedModel.camera, model.camera, example.id)
      assert.ok(JSON.stringify(copiedModel.frame(example.poster)) === JSON.stringify(poster), example.id + ': copied frame')
      model.frame(Math.floor(model.duration * .85))
      return { poster, camera: model.camera }
    })
    if (observations[0]) assert.ok(JSON.stringify(observations[0]) !== JSON.stringify(observations[1]), example.id)
  }
  assert.equal(chatCommand('pdraw draw text "A  B\nC"'), '/pdraw draw text "A  B\\nC"')
})

test('the gear stays open, the well pulses, and the meteor leaves a tail', () => {
  const atObservation = (id: typeof examples[number]['id']) => {
    const item = examples.find(example => example.id === id)!
    return [item.command, item.comparison].map(source => preview(source).frame(item.poster))
  }
  const [nearest, index] = atObservation('allocation-map')
  const radii = (frame: typeof nearest) => frame.points.slice(0, -1).map(({ position: [x, y] }) => Math.hypot(x, y - 3.2))
  assert.ok(Math.min(...radii(nearest)) > 1.5)
  assert.ok(Math.max(...radii(index)) < .65)

  const [pulsed, continuous] = atObservation('emission-interval')
  const heights = (frame: typeof pulsed) => new Set(frame.points.map(({ position }) => position[1])).size
  assert.ok(heights(pulsed) < 7)
  assert.ok(heights(continuous) > 40)

  const [retained, removed] = atObservation('trail-afterlife')
  assert.ok(retained.trails?.length)
  assert.equal(removed.trails?.length ?? 0, 0)
  assert.equal(retained.count, removed.count)
})

test('syntax spans follow the game categories, including escaped formula whitespace', () => {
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

test('shared preview links round-trip the entire editor source and iframe attributes are escaped', () => {
  const command = '/pdraw draw circle look color #12345680\n# 示例 & +'
  const url = previewLink('https://example.test/studio?autoplay=0#editor', command, false)
  assert.deepEqual(previewLocation(new URL(url).search), { only: true, timeline: false, autoplay: true, command })
  assert.equal(new URL(url).hash, '')
  assert.match(previewIframe(url, '3D "scene"'), /timeline=0&amp;command=/)
  assert.match(previewIframe(url, '3D "scene"'), /title="3D &quot;scene&quot;"/)
})

test('player shortcuts skip one second while playing, or pause on a shifted single-frame step', () => {
  const modifiers = { shiftKey: false, metaKey: false, ctrlKey: false, altKey: false }
  assert.deepEqual(playbackShortcut({ ...modifiers, key: ' ' }), { type: 'toggle' })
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
