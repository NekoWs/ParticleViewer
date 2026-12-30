import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { routeMessage } from '../src/ui/particle-routes.ts'
import { t } from '../src/i18n/locale.ts'

const base = '/pdraw particle emitter wave at 0 79 26 sample count 100000 spawn set scale "0.5" ' +
  'move set scale "0.28+0.07*sin(time.s*2)" set color.r "0.5+0.4*cos(time.s*2)" ' +
  'look color aqua glow normal life -1 rate all max all window 0 until 1 start instanced'
const prefix = '/pdraw particle emitter '
const alpha = prefix + 'edit wave with change color.a "0.5"'
const apply = prefix + 'apply wave where "i < 100"'
const motion = prefix + 'motion wave set color.g "color.g" where "i == 0"'

function inspect(...lines: string[]) {
  const source = lines.join('\n')
  const { command, issue } = parseCommand(source)
  assert.ok(command, issue?.key + ' at ' + issue?.offset)
  const preview = createPreview(command)
  const hints = preview.routeHints ?? []
  const targets = hints.map(hint => source.slice(hint.from, hint.to))
  return { hints, targets, preview }
}

test('per-tick RGB and scale and one-off color changes are eligible for direct rendering', () => {
  assert.deepEqual(inspect(base).hints, [])
  assert.deepEqual(inspect(base, alpha.replace('color.a', 'color.b'), apply).hints, [])
  assert.deepEqual(inspect(base.replace('color.r "0.5+0.4*cos(time.s*2)"', 'color "hsv(time.s, 1, 1)"')).hints, [])
  assert.deepEqual(inspect(base.replace('scale "0.5"', 'a "1"')).hints, [])
  assert.deepEqual(inspect(base.replace('scale "0.5"', 'color.a "color.a"')).hints, [])
  assert.deepEqual(inspect(base.replace('instanced', 'standard'), alpha, apply).hints, [])
  assert.deepEqual(inspect(base.replace(' instanced', ''), alpha, apply).hints, [])
})

test('nonblocking hints point to the authored field across declarations, comments and edit fragments', () => {
  const { hints, targets } = inspect('# example', base, alpha, apply)
  assert.deepEqual(targets, ['color.a'])
  assert.deepEqual(hints.map(h => [h.cause, h.conditional, h.selected, h.total]), [['alpha', false, 100, 100000]])
  assert.match(routeMessage(hints[0]).scope, /100.*100,000/)
  assert.deepEqual(inspect(base, alpha.replace('color.a "0.5"', '{ a = 0.5; }'), apply).targets, ['a'])
  assert.deepEqual(inspect(base, alpha.replace('color.a "0.5"', 'color.a "1"'), apply).hints, [])
  const small = inspect(base.replace('100000', '1024'), alpha, apply)
  const frame = small.preview.frame(1)
  assert.equal(frame.count, 1024)
  assert.equal(frame.points.filter(p => p.color[3] < 1).length, 100)
})

test('selection counts use the expression tree and never enumerate particles', () => {
  for (const predicate of ['i < 0', 'i == -1', 'i == 100000', 'false', 'i >= 12 && i < 10']) {
    assert.deepEqual(inspect(base, alpha, apply.replace('i < 100', predicate)).hints, [])
  }
  assert.equal(inspect(base, alpha, apply.replace('i < 100', 'i >= 300 && i < 303')).hints[0].selected, 3)
  const { hints } = inspect(base, alpha, apply.replace('i < 100', 'pos.y > 0'))
  assert.equal(hints[0].selected, undefined)
  assert.equal(hints[0].conditional, true)
  assert.equal(routeMessage(hints[0]).scope, t('routes.runtime'))
  assert.equal(inspect(base, alpha.replace('0.5', '0.5+0.1*sin(t)'), apply).hints[0].conditional, true)
})

test('motion affects simulation separately and warnings disappear on reset, restoration or deletion', () => {
  const { hints, targets } = inspect(base, motion, motion)
  assert.deepEqual(targets, ['motion'])
  assert.equal(hints[0].cause, 'serial')
  assert.equal(hints[0].selected, 1)
  assert.deepEqual(inspect(base, motion, prefix + 'motion wave reset where "i == 0"').hints, [])
  assert.deepEqual(inspect(base, motion.replace('i == 0', 'i < 0')).hints, [])
  assert.deepEqual(inspect(base, alpha, apply, alpha.replace('0.5', '1'), apply).hints, [])
  assert.deepEqual(inspect(base, alpha, apply, apply.replace('apply', 'remove_selected')).hints, [])
  assert.deepEqual(inspect(base, alpha, apply, '/pdraw particle delete emitter wave').hints, [])
  const mixed = inspect(base, prefix + 'motion wave { color.a = 0.5; } where "i < 100"')
  assert.deepEqual(mixed.targets, ['motion', 'color.a'])
  assert.deepEqual(mixed.hints.map(h => h.cause), ['serial', 'alpha'])
})

test('selection recovery counts the remaining intervals, including edits after removal', () => {
  const remove = apply.replace('apply', 'remove_selected')
  const restore = alpha.replace('0.5', '1')
  const middle = apply.replace('i < 100', 'i >= 30 && i < 60')
  assert.deepEqual(inspect(base, remove, alpha, apply, motion).hints, [])
  assert.equal(inspect(base, middle.replace('apply', 'remove_selected'), alpha, apply).hints[0].selected, 70)
  assert.equal(inspect(base, alpha, apply, restore, middle).hints[0].selected, 70)
  assert.deepEqual(inspect(base, alpha, apply, restore, middle, apply.replace('i < 100', 'i < 30'),
    apply.replace('i < 100', 'i >= 60')).hints, [])
  const edit = (value: string) => alpha.replace('color.a "0.5"', 'color "' + value + '"')
  const translucent = edit('vec4(0, 1, 1, 0.5)')
  assert.deepEqual(inspect(base, translucent, apply, edit('vec4(0, 1, 1, 1)'), apply).hints, [])
  assert.equal(inspect(base, translucent, apply, edit('vec3(0, 1, 1)'), apply).hints[0].selected, 100)
  // A separate change color.a stays in the declaration until it is explicitly removed.
  assert.equal(inspect(base, alpha, apply, edit('vec4(0, 1, 1, 1)'), apply).hints[0].selected, 100)
  assert.equal(inspect(base, alpha, apply, alpha.replace('0.5', 'color.a'), apply).hints[0].selected, 100)
  assert.equal(inspect(base, remove.replace('i < 100', 'pos.x < 0'), alpha, apply).hints[0].conditional, true)
})

test('flat emission, tick and look formulas honor RGBA and independent alpha precedence', () => {
  const start = prefix + 'probe at 0 79 26 sample count 2048 '
  const end = ' glow normal life -1 rate all max all window 0 until 1 start instanced'
  const rgba = '"vec4(0.25,0.5,0.75,0.5)"'
  for (const body of ['spawn set color ' + rgba + ' look', 'move set color ' + rgba + ' look', 'look color expr ' + rgba]) {
    const { hints, targets, preview } = inspect(start + body + end)
    assert.deepEqual(targets, ['color'])
    assert.equal(hints[0].cause, 'alpha')
    assert.deepEqual(preview.frame(3).points[0].color, [0.25, 0.5, 0.75, 0.5])
  }
  for (const assignments of ['color ' + rgba + ' set color.a 1', 'color.a 1 set color ' + rgba]) {
    const { hints, preview } = inspect(start + 'spawn set ' + assignments + ' look' + end)
    assert.deepEqual(hints, [])
    assert.deepEqual(preview.frame(3).points[0].color, [0.25, 0.5, 0.75, 1])
  }
  const dynamic = inspect(start + 'move set color "vec4(0.25, 0.5, 0.75, i < 100 ? 0.5 : 1)" look' + end)
  assert.equal(dynamic.hints[0].conditional, true)
  assert.equal(dynamic.preview.frame(3).points.filter(p => p.color[3] < 1).length, 100)
  const opaque = inspect(start + 'move set color "vec4(sample.u, 0.5, 0.75, 1)" look' + end)
  assert.deepEqual(opaque.hints, [])
})

test('invalid literal colors fail at the formula before choosing a route', () => {
  for (const expr of ['vec2(0,1)', 'vec4(0.5)', 'color(0,1,1)', '[0,1,1,1]', 'vec4(1,0,0,1.5)']) {
    const line = base.replace('scale "0.5"', 'color "' + expr + '"')
    const { issue } = parseCommand(line)
    assert.equal(issue?.key, 'issue.particleColor', expr)
    assert.ok(Math.abs((issue.offset ?? 0) - line.indexOf(expr)) <= 1, expr)
  }
})

test('automatic phased emitters use display outputs for both frame and look, but not init', () => {
  const block = (body: string) => prefix + 'lake at 0 0 0 { emit burst count 4097; life 140 ticks; ' + body + ' }'
  const init = block('init { scale = 1; color.r = sample.u; } look { glow normal; }')
  assert.deepEqual(inspect(init).hints, [])
  const frame = inspect(block('frame { scale = 0.75; } look { glow normal; }'))
  assert.deepEqual(frame.targets, ['scale'])
  assert.equal(frame.hints[0].cause, 'frame')
  assert.deepEqual(inspect(block('look { glow normal; alpha = 1; }')).targets, ['alpha'])
  assert.deepEqual(inspect(block('look { glow normal; scale = 1; } frame { scale = 2; }')).targets, ['scale'])
  assert.deepEqual(inspect(block('init { color.a = 0.5; } look { glow normal; }')).targets, ['color.a'])
})

test('one warning per repeated field, including template expansion and indirect start', () => {
  assert.deepEqual(inspect(base.replace('spawn', 'both').replace('scale "0.5"', 'color.a "0.6"')).targets, ['color.a'])
  const declaration = base.replace('scale "0.5"', 'color.a "0.6"').replace(' start instanced', '')
  assert.deepEqual(inspect(declaration, '/pdraw particle start wave instanced').targets, ['color.a'])
  const template = declaration.replace('emitter wave', 'template wave')
  assert.deepEqual(inspect(template, '/pdraw particle use wave as alias start instanced').targets, ['color.a'])
  for (const [from, to, cause] of [['glow normal', 'glow none', 'shading'], ['glow normal', 'glow additive', 'geometry'],
    ['scale "0.5"', 'light "3"', 'light'], ['rate all', 'rate 5000', 'stream']]) {
    const { hints } = inspect(base.replace(from, to))
    assert.equal(hints[0].cause, cause)
    for (const locale of ['zh-CN', 'en'] as const) assert.ok(!t('routes.' + cause, {}, locale).startsWith('routes.'))
  }
})
