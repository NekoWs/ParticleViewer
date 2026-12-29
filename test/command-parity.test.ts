import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { commandCompletion, formulaDraftCompletion } from '../src/command/completion.ts'
import { completionHint } from '../src/command/hints.ts'
import { previewEmission } from '../src/command/appearance.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { diagnosticText } from '../src/i18n/diagnostics.ts'

type Fixture = { id: string; kind: 'compose' | 'emitter'; source: string; expected?: [number, number, number]; reject?: 'reservedName' }
// Mirror the same inputs and expected results in ParticleDrawing's core tests.
const fixtures: Fixture[] = JSON.parse(readFileSync(new URL('./fixtures/command-parity.json', import.meta.url), 'utf8'))
const compose = (body: string) => 'pdraw particle compose parity at ~ ~ ~ ' + body

function preview(source: string) {
  const parsed = parseCommand(source)
  assert.ok(parsed.command, JSON.stringify(parsed.issue))
  return createPreview(parsed.command)
}

for (const fixture of fixtures) test('ParticleDrawing parity: ' + fixture.id, () => {
  const source = fixture.kind === 'compose' ? compose(fixture.source) : fixture.source
  if (fixture.reject) {
    const { issue } = parseCommand(source)
    assert.equal(issue?.key, 'issue.reservedFormulaName')
    assert.match(diagnosticText(issue!, 'zh-CN'), /公式保留名/)
    return
  }
  const model = preview(source)
  const [point] = model.frame(0).points
  assert.ok(point)
  fixture.expected!.forEach((expected, i) => {
    const actual = point.position[i] - model.anchor[i]
    assert.ok(Math.abs(actual - expected) < 1e-9, `axis ${i}: ${actual} vs ${expected}`)
  })
})

test('compose repeat paths remain distinct from a bare local of the same name', () => {
  const model = preview(compose(
    '{ repeat 2 as ring { let ring = 2; draw curve vec3(ring, ring.index, sample.ordinal) render points samples 2; } }'))
  assert.deepEqual(model.frame(0).points.map(({ position }) => position.map((n, i) => n - model.anchor[i])),
    [[2, 0, 0], [2, 0, 1], [2, 1, 0], [2, 1, 1]])
})

test('phased and legacy emitter locals coexist with dotted particle inputs', () => {
  const phased = preview('pdraw particle emitter parity at ~ ~ ~ { emit burst count 2; life 20 ticks; ' +
    'init { let t = 3; let sample = 4; } frame { pos = vec3(t + time.s, sample + sample.index, particle.lifeTicks); } }')
  const legacy = preview('pdraw particle emitter parity at ~ ~ ~ sample count 2 with variable t 3 ' +
    'let { sample = 4; } both { pos = vec3(t + time.s, sample + sample.ordinal, particle.lifeTicks); } life 20 rate all burst')
  for (const model of [phased, legacy]) {
    assert.deepEqual(model.frame(0).points.map(({ position }) => position.map((n, i) => n - model.anchor[i])),
      [[3, 4, 20], [3, 5, 20]])
  }
})

test('draw expr and emitter sample curve read the qualified sampling aliases', () => {
  const direct = preview('pdraw particle draw expr at ~ ~ ~ count 2 "vec3(sample.ordinal, sample.u, sample.count)"')
  const sampled = preview('pdraw particle emitter parity at ~ ~ ~ ' +
    'sample curve "vec3(sample.u, time.s, 0)" count 2 rate all burst')
  for (const [model, points] of [[direct, [[0, 0, 2], [1, 1, 2]]], [sampled, [[0, 0, 0], [1, 0, 0]]]] as const) {
    assert.deepEqual(model.frame(0).points.map(({ position }) => position.map((n, i) => n - model.anchor[i])), points)
  }
})

test('formula editor deprecates builtin i without deprecating a local i', () => {
  function suggestion(body: string) {
    const source = compose(body)
    const formula = parseCommand(source).formulas.at(-1)!
    return formulaDraftCompletion(source, formula, 'index', 1)?.options.find(option => option.label === 'i')
  }
  assert.equal(suggestion('{ draw curve vec3(i, 0, 0) render points samples 1; }')?.replacement, 'sample.ordinal')
  assert.equal(suggestion('{ let i = 2; draw curve vec3(i, 0, 0) render points samples 1; }')?.replacement, undefined)
})

test('flat draw and emitter glow modes match compose and retain legacy flags', () => {
  const modes = [
    ['glow additive', true, true], ['glow normal', true, false], ['glow none', false, false],
    ['glow', true, undefined], ['glow true', true, undefined], ['glow false', false, undefined],
    ['glow additive false', true, false], ['glow normal additive true', true, true], ['additive true glow normal', true, true],
  ] as const
  for (const [options, glow, additive] of modes) {
    for (const source of [
      `pdraw particle draw line from ~ ~ ~ to ~1 ~ ~ count 2 look ${options}`,
      `pdraw particle emitter gl at ~ ~ ~ sample count 2 look ${options} rate all burst instanced`,
    ]) {
      const { look } = preview(source).frame(0).points[0]
      assert.equal(look.glow, glow, source)
      assert.equal(look.additive, additive, source)
    }
  }
  const prefix = 'pdraw particle emitter gl look glow '
  const labels = commandCompletion(prefix, prefix.length)?.options.map(option => option.label)
  assert.ok(labels)
  assert.ok(labels.includes('additive') && labels.includes('normal') && labels.includes('none'))
  assert.ok(!labels.includes('true') && !labels.includes('false'))
})

test('emitter edits resolve implied glow blending against explicit overrides', () => {
  const base = 'pdraw particle emitter edited at ~ ~ ~ sample count 1 look '
  for (const [initial, edit, glow, additive] of [
    ['glow additive', 'look glow normal', true, false],
    ['glow additive', 'without look.glow', undefined, undefined],
    ['additive true glow none', 'look glow normal', true, true],
    ['additive false glow additive', 'without look.additive', true, true],
  ] as const) {
    const source = `${base}${initial}\npdraw particle emitter edit edited ${edit}\npdraw particle burst edited instanced`
    const { look } = preview(source).frame(0).points[0]
    assert.deepEqual([look.glow, look.additive], [glow, additive], source)
  }
})

test('bloom policy is independent of the authored intensity and glow flag', () => {
  const dot = 'pdraw particle draw dot at 0 0 0 look color aqua'
  for (const mode of ['auto', 'native', 'custom']) {
    const raw = 'pdraw particle draw dot as aqua_check at 2.5 82.5 7.5 look color aqua emission 1.6 bloom ' + mode + ' life 100'
    const { points } = preview(raw).frame(0)
    assert.equal(points.length, 1)
    assert.deepEqual(points[0].position, [2.5, 82.5, 7.5])
    assert.deepEqual(points[0].color, [0, 1, 1, 1])
    assert.equal(points[0].life, 100)
    assert.equal(points[0].scale, 1)
    assert.equal(points[0].look.light ?? 0, 0)
    assert.ok(!points[0].look.glow)
    for (const source of [
      raw, dot + ' emission 1.6 bloom ' + mode,
      'pdraw particle draw beam from -1 0 0 to 1 0 0 look emission 1.6 bloom ' + mode,
      'pdraw particle emitter halo at 0 0 0 sample count 1 look bloom ' + mode + ' emission 1.6 rate all burst',
      'pdraw particle emitter halo at 0 0 0 { emit burst count 1; look { emission 1.6; bloom ' + mode + '; } }',
      'pdraw particle compose halo at 0 0 0 { look { emission 1.6; bloom ' + mode + '; } draw dot render points samples 1; }',
    ]) {
      const { look } = preview(source).frame(0).points[0]
      assert.equal(look.bloom, mode, source)
      assert.equal(look.emission, 1.6, source)
      assert.equal(previewEmission(look), mode === 'native' ? 0 : 1.6, source)
      assert.ok(!look.glow)
    }
  }
  const zero = preview(dot + ' bloom native').frame(0).points[0]
  assert.equal(previewEmission(zero.look), 0)
  assert.equal(previewEmission(preview(dot + ' emission 1.6').frame(0).points[0].look), 1.6)
  for (const invalid of ['bloom', 'bloom bad', 'bloom auto bloom native', 'bloom native emission 9']) {
    assert.ok(parseCommand(dot + ' ' + invalid).issue, invalid)
  }
  for (const prefix of [dot + ' bloom ', 'pdraw particle compose halo at 0 0 0 { look { bloom ',
    'pdraw particle emitter halo at 0 0 0 { look { bloom ']) {
    const items = commandCompletion(prefix, prefix.length)?.options
    for (const mode of ['auto', 'native', 'custom']) {
      const item = items?.find(option => option.label === mode)
      assert.ok(item, prefix + mode)
      assert.ok(completionHint(item)?.messages['zh-CN'], prefix + mode)
    }
  }
})
