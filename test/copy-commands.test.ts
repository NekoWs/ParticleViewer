import assert from 'node:assert/strict'
import test from 'node:test'
import { copyCommands, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

test('copying structured commands keeps only separators that terminate formulas', () => {
  const compose = [
    'pdraw particle compose ring at ~ ~ ~ { ;;',
    '  life 20;;; // remove this comment along with the surplus separators',
    '  repeat 2 as ring {',
    '    let radius = ring.index + 1 ;;',
    '    draw circle radius (radius) render points samples 3 {',
    '      look { size 0.25;;; glow additive; alpha = 0.5;; };',
    '    };;',
    '  };;',
    '}',
  ].join('\r\n')
  const emitter = [
    'pdraw particle emitter stream at ~ ~ ~ {',
    '  emit burst count 3;; life 20 ticks;',
    '  init { pos = vec3(i, 0, 0);;; };',
    '  frame { pos.y = i; pos.z = -i;; };',
    '}',
  ].join('\n')
  const source = compose + '\n' + emitter
  const compact = copyCommands(source)
  assert.equal(compact, [
    '/pdraw particle compose ring at ~ ~ ~ {life 20 repeat 2 as ring {let radius = ring.index + 1;' +
      'draw circle radius (radius) render points samples 3 {look {size 0.25 glow additive alpha = 0.5}}}}',
    '/pdraw particle emitter stream at ~ ~ ~ {emit burst count 3 life 20 ticks ' +
      'init {pos = vec3(i, 0, 0)}frame {pos.y = i;pos.z = -i}}',
  ].join('\n'))
  const original = parseCommand(source)
  const copied = parseCommand(compact)
  assert.equal(original.issue, undefined)
  assert.equal(copied.issue, undefined)
  assert.deepEqual(createPreview(copied.command!).frame(1), createPreview(original.command!).frame(1))
  assert.equal(copyCommands(compact), compact)
})

test('legacy assignment copy removes trailing semicolons while keeping formulas and required separators', () => {
  const source = [
    'pdraw particle template wave param height 2 sample count 2 rate all',
    '  move { pos.y = when (i) { 0 -> {height}; else -> 3 }; pos.z = 4; }',
    'pdraw particle use wave as band burst',
  ].join('\n')
  const compact = copyCommands(source)
  assert.equal(compact, [
    '/pdraw particle template wave param height 2 sample count 2 rate all',
    'move { pos.y = when (i) { 0 -> {height}; else -> 3 }; pos.z = 4 }',
  ].join(' ') + '\n/pdraw particle use wave as band burst')
  const original = parseCommand(source)
  const copied = parseCommand(compact)
  assert.equal(original.issue, undefined)
  assert.equal(copied.issue, undefined)
  assert.deepEqual(createPreview(copied.command!).frame(1), createPreview(original.command!).frame(1))
})

test('copy can strip a multiline comment inside a formula without losing the following delimiter', () => {
  const source = [
    'pdraw particle compose demo at ~ ~ ~ {',
    '  let radius = 1 /* old radius',
    '    was too small */ + 2',
    '  draw circle radius (radius) render points samples 3',
    '}',
  ].join('\n')
  const compact = copyCommands(source)
  assert.equal(compact, '/pdraw particle compose demo at ~ ~ ~ {let radius = 1 + 2;draw circle radius (radius) render points samples 3}')
  const original = parseCommand(source)
  const copied = parseCommand(compact)
  assert.equal(original.issue, undefined)
  assert.equal(copied.issue, undefined)
  assert.deepEqual(createPreview(copied.command!).frame(0), createPreview(original.command!).frame(0))
})
