import assert from 'node:assert/strict'
import test from 'node:test'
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
