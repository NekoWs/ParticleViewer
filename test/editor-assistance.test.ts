import assert from 'node:assert/strict'
import test from 'node:test'
import { argumentHintAt, commandHintAt, completionHint, hintText } from '../src/command/hints.ts'
import { commandCompletion, isPendingCompletion } from '../src/command/completion.ts'
import { parseCommand } from '../src/command/parse.ts'
import { gameError } from '../src/i18n/diagnostics.ts'

const labels = (source: string) => commandCompletion(source, source.length)?.options.map(option => option.insert)

test('math helpers have matching bilingual completion and hover hints in ordinary formulas', () => {
  const emitter = '/pdraw particle emitter wave sample count 3 spawn "'
  const signatures = [
    ['hypot', '3,4'], ['length', 'vec2(3,4)'], ['distance', 'vec2(0,0),vec2(3,4)'],
    ['hsv', '0,1,1'], ['bezier', '0,1,2,.5'], ['rgb', '1,0,0'], ['mix', '0,1,.5'],
  ]
  for (const [name, args] of signatures) {
    for (const namespace of ['', 'math.']) {
      const head = emitter + 'vec3(' + namespace
      const draft = head + name.slice(0, 2)
      const completion = commandCompletion(draft, draft.length)!
      const candidate = completion.options.find(option => option.label === namespace + name)!
      assert.equal(completion.from, head.length)
      assert.equal(candidate.insert, name)
      const component = name === 'hsv' || name === 'rgb' ? '.x' : ''
      const source = head + name + '(' + args + ')' + component + ',0,0)" burst'
      const result = parseCommand(source)
      assert.equal(result.issue, undefined)
      assert.ok(result.spans.some(span => span.from === head.length && span.kind === 'function'))
      const hover = commandHintAt(source, head.length, 1)!
      assert.ok(hintText(hover, 'en').startsWith(name + '('))
      assert.match(hintText(hover, 'zh-CN'), /\p{Script=Han}/u)
      for (const locale of ['en', 'zh-CN'] as const) {
        assert.equal(hintText(hover, locale), hintText(completionHint(candidate)!, locale))
      }
    }
  }
  assert.ok(labels(emitter + 'math.')?.includes('bezier'))
})

test('caret hints track the current or pending argument on the active command branch', () => {
  const cases = [
    ['/pdraw draw circle at |', 'arg.positionX'],
    ['/pdraw draw circle at ~ |~ ~ radius 5', 'arg.positionY'],
    ['/pdraw draw circle at ~ ~|', 'arg.positionY'],
    ['/pdraw draw circle at ~ ~ |', 'arg.positionZ'],
    ['/pdraw draw circle radius|', undefined],
    ['/pdraw draw circle radius |  5 count 8', 'radius'],
    ['/pdraw draw circle radius -|', 'radius'],
    ['/pdraw draw circle radius 5 |count 8', undefined],
    ['/pdraw draw circle radius 5 count 1|2', 'count'],
    ['/pdraw draw text text "Hello |world', 'arg.text'],
    ['/pdraw draw text text "Hello\n# |world"', 'arg.text'],
    ['/pdraw draw dot\nthen expression local 4 "pos=vec3(0, |0,0)"', 'arg.formula'],
    ['/pdraw draw circle radius 5\n# |comment\ncount 8', undefined],
    ['/pdraw draw nonsense\n/pdraw draw circle radius |', 'radius'],
    ['/pdraw draw circle \\\n  radius |', 'radius'],
    ['/pdraw particle compose wave at ~ ~ ~ {\n draw curve (|vec3(0,0,0)) render points samples 5\n}', 'arg.formula'],
    ['/pdraw particle compose wave at ~ ~ ~ {\n draw dot render points samples |\n}', 'samples'],
    ['/pdraw particle compose wave at ~ ~ ~ { look { texture |particle/foo; } }', 'arg.texture'],
  ] as const
  for (const [marked, expected] of cases) {
    assert.equal(argumentHintAt(marked.replace('|', ''), marked.indexOf('|')), expected, marked)
  }
})

test('command completions follow the active branch, including continued and multiple commands', () => {
  assert.deepEqual(labels('/pdr'), ['/pdraw'])
  assert.deepEqual(labels('/pdraw draw ci'), ['circle'])
  assert.deepEqual(labels('/pdraw particle draw circle at ~ ~ '), ['~'])
  assert.ok(labels('/pdraw draw circle\nthen ')?.includes('expression'))
  assert.ok(labels('/pdraw particle emitter demo ')?.includes('sample'))
  assert.ok(labels('/pdraw draw circle then morph slots all vec3(u,0,0) ')?.includes('allocation'))
  assert.deepEqual(labels('/pdraw draw circle\n# /pdr'), undefined)
  assert.deepEqual(labels('/pdraw draw circle\n/pdr'), ['/pdraw'])
  assert.deepEqual(labels('pdr'), ['pdraw'])
  assert.deepEqual(labels('pdraw draw circle\npdr'), ['pdraw'])
})

test('completion keeps its token range across explicit continuations', () => {
  const source = 'pdraw draw circle \\\r\n  rad'
  const result = commandCompletion(source, source.length)
  assert.deepEqual(result?.options.map(option => option.insert), ['radius'])
  assert.equal(result?.from, source.indexOf('rad'))
  assert.equal(result?.to, source.length)
  assert.equal(labels('pdraw draw circle \\\n  pdr'), undefined)
  assert.deepEqual(labels('pdraw draw circle\n# ignored \\\n  pdr'), ['pdraw'])
})

test('completion replaces only the token under the caret and preserves formula quotes and later commands', () => {
  const source = '/pdraw draw cix at ~ ~ ~\n/pdraw draw dot'
  const result = commandCompletion(source, source.indexOf('cix') + 2)
  assert.equal(source.slice(result?.from, result?.to), 'cix')
  assert.equal(result?.options[0].insert, 'circle')
  const formula = '/pdraw draw expr count 4 "veclocal(u,0,0)" then spin 0 1 0 2'
  const query = commandCompletion(formula, formula.indexOf('veclocal') + 3)
  assert.equal(formula.slice(query?.from, query?.to), 'veclocal')
  assert.ok(query?.options.some(option => option.kind === 'formula' && option.insert === 'vec3'))
  const texture = '/pdraw draw dot look texture "particle:minecraft:end_rod#'
  assert.equal(commandCompletion(texture, texture.length)?.options.length, 8)
})

test('completion suggests objects of the expected kind from earlier commands in the script', () => {
  const definitions = '/pdraw particle pointset define points formula 3 vec3(i,0,0)\n/pdraw draw circle as pool\n'
  assert.deepEqual(labels(definitions + '/pdraw draw pointset po'), ['points'])
  assert.deepEqual(labels(definitions + '/pdraw particle group po'), ['pool'])
  assert.deepEqual(labels(definitions + '/pdraw draw circle then morph target group po'), ['pool'])
})

test('assignment block completion replaces compact targets and formula identifiers independently', () => {
  const source = '/pdraw particle emitter demo let { spread = 2 } both {pos.x=spread; velocit=vec3(0)}'
  const target = commandCompletion(source, source.indexOf('velocit') + 'velocit'.length)!
  assert.equal(source.slice(target.from, target.to), 'velocit')
  assert.ok(target.options.some(option => option.insert === 'velocity'))
  const value = commandCompletion(source, source.indexOf('=spread') + '=spre'.length)!
  assert.equal(source.slice(value.from, value.to), 'spread')
  assert.ok(value.options.some(option => option.insert === 'spread'))
  assert.ok(labels('/pdraw particle emitter demo with variable drift 0 update { dr')?.includes('drift'))
  assert.ok(labels('/pdraw draw dot then morph target po')?.includes('points'))
})

test('numeric diagnostics use the game translations and an unfinished keyword stays pending', () => {
  const badCount = parseCommand('/pdraw draw circle count 2.5').issue!
  assert.equal(gameError(badCount, 'zh-CN'), '需要有效整数')
  assert.equal(gameError(badCount, 'en'), 'Expected a valid integer')
  const extra = parseCommand('/pdraw draw circle count 2 garbage').issue!
  assert.equal(gameError(extra, 'zh-CN'), '此处有多余的参数')
  const partial = '/pdraw draw circle then mo'
  assert.equal(isPendingCompletion(partial, parseCommand(partial).issue!), true)
  assert.equal(parseCommand('/pdraw draw circle radius -').issue?.kind, 'incomplete')
})
test('command hints follow parsed token ranges and use the same translations for completions', () => {
  const source = '# radius\n/pdraw draw circle at ~ ~ ~ radius 5 count 8\nthen expression local 4 "pos=vec3(sin(PI*t),0,0)"'
  const at = source.lastIndexOf('radius')
  const radius = commandHintAt(source, at + 'radius'.length, -1)!
  assert.equal(radius.from, at)
  assert.equal(radius.to, at + 'radius'.length)
  assert.equal(hintText(radius, 'zh-CN'), '以方块为单位设置半径')
  assert.equal(commandHintAt(source, source.indexOf('radius'), 1), undefined)
  assert.equal(commandHintAt(source, source.indexOf('5'), 1), undefined)
  const partial = '/pdraw draw circle at ~ ~ ~ rad'
  const candidates = commandCompletion(partial, partial.length)?.options ?? []
  const suggestion = candidates.find(item => item.label === 'radius')!
  assert.equal(hintText(completionHint(suggestion)!, 'en'), hintText(radius, 'en'))
  assert.match(hintText(commandHintAt(source, source.indexOf('sin'), 1)!, 'en'), /radians/)
  assert.match(hintText(commandHintAt(source, source.indexOf('PI'), 1)!, 'zh-CN'), /半圈/)
})

test('compose render modes explain what gets connected in hover and completion', () => {
  const prefix = '/pdraw particle compose wave at ~ ~ ~ { draw curve (vec3(sample.u,0,0)) render '
  const source = prefix + 'ribbon samples 5; }'
  for (const label of ['ribbon', 'points']) {
    const completed = prefix + label + ' samples 5; }'
    const partial = prefix + label.slice(0, 2)
    const suggestion = commandCompletion(partial, partial.length)?.options.find(option => option.label === label)
    assert.ok(suggestion)
    const hint = commandHintAt(completed, prefix.length, 1)!
    for (const locale of ['en', 'zh-CN'] as const) {
      assert.equal(hintText(hint, locale), hintText(completionHint(suggestion)!, locale))
    }
  }
  const ribbonText = hintText(commandHintAt(source, prefix.length, 1)!, 'zh-CN')
  assert.match(ribbonText, /至少两个相邻采样点.*连续条带/)
  assert.match(ribbonText, /默认 glow additive.*glow normal.*glow none/)
  const target = '/pdraw draw circle then morph target points 1 0 0 0'
  assert.match(hintText(commandHintAt(target, target.indexOf('points'), 1)!, 'zh-CN'), /x y z 坐标/)
})

test('qualified formula inputs and overloaded command keywords get context-specific help', () => {
  const compose = '/pdraw particle compose wave at ~ ~ ~ { draw curve (vec3(sample.index,0,0)) render points samples 5; }'
  const emitter = '/pdraw particle emitter wave at ~ ~ ~ { emit burst count 5; frame { pos = vec3(sample.index,0,0); } }'
  for (const [source, description] of [[compose, /形状内的采样序号/], [emitter, /出生序号/]] as const) {
    const start = source.indexOf('sample.index')
    const hint = commandHintAt(source, start + 'sample.'.length, 1)!
    assert.equal(source.slice(hint.from, hint.to), 'sample.index')
    assert.match(hintText(hint, 'zh-CN'), description)
    const partial = source.slice(0, start) + 'sample.in'
    const candidate = commandCompletion(partial, partial.length)?.options.find(option => option.label === 'sample.index')
    assert.ok(candidate)
    assert.equal(hintText(completionHint(candidate)!, 'zh-CN'), hintText(hint, 'zh-CN'))
  }
  const morph = '/pdraw draw circle then morph slots all vec3(u,0,0) path cubic'
  assert.match(hintText(commandHintAt(morph, morph.indexOf('path'), 1)!, 'zh-CN'), /变形目标|变形中/)
})

test('undocumented suggestions and user-defined symbols do not show placeholder tips', () => {
  assert.equal(completionHint({ kind: 'keyword', label: 'unknown_option', insert: 'unknown_option' }), undefined)
  assert.equal(completionHint({ kind: 'formula', label: 'amplitude', insert: 'amplitude' }), undefined)
  const source = '/pdraw particle compose wave at ~ ~ ~ { let amplitude = 2; draw curve (vec3(amplitude,0,0)) render points samples 5; }'
  assert.equal(commandHintAt(source, source.lastIndexOf('amplitude'), 1), undefined)
})
