import assert from 'node:assert/strict'
import test from 'node:test'
import { commandHintAt, completionHint, hintText } from '../src/command/hints.ts'
import { commandCompletion, isPendingCompletion } from '../src/command/completion.ts'
import { parseCommand } from '../src/command/parse.ts'
import { gameError } from '../src/i18n/diagnostics.ts'

const labels = (source: string) => commandCompletion(source, source.length)?.options.map(option => option.insert)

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
  assert.equal(hintText(commandHintAt(source, source.indexOf('sin'), 1)!, 'en'), 'Call the sin function')
  assert.equal(hintText(commandHintAt(source, source.indexOf('PI'), 1)!, 'zh-CN'), '使用数学常量 PI')
})
