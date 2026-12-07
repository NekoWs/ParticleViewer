import assert from 'node:assert/strict'
import test from 'node:test'
import { formatCommands } from '../src/command/format.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

function format(source: string) {
  const { changes, skipped } = formatCommands(source)
  let position = 0
  const output = []
  for (const { from, to, insert } of changes) {
    assert.ok(from >= position, 'formatting edits must not overlap')
    output.push(source.slice(position, from), insert)
    position = to
  }
  return { source: [...output, source.slice(position)].join(''), skipped }
}

test('formatting expands compact compose and emitter blocks without changing formulas or preview results', () => {
  const source = [
    '/pdraw particle compose demo at ~ ~ ~ {repeat 2 as row {let span=2+row.index;',
    ' draw curve (vec3(span * sample.u,0,0)) render ribbon samples 4 {look {alpha=0.5;glow additive}}} life 25}',
    '/pdraw particle emitter second at ~ ~ ~ {emit burst count 3 life 20 ticks frame {pos=vec3(10,sample.u,0);color.a=1-progress}}',
  ].join('\n').replace('row.index;\n', 'row.index;')
  const formatted = format(source)
  assert.deepEqual(formatted, { skipped: false, source: [
    '/pdraw particle compose demo at ~ ~ ~ {',
    '  repeat 2 as row {',
    '    let span = 2+row.index;',
    '    draw curve (vec3(span * sample.u,0,0)) render ribbon samples 4 {',
    '      look {',
    '        alpha = 0.5;',
    '        glow additive',
    '      }',
    '    }',
    '  }',
    '  life 25',
    '}',
    '/pdraw particle emitter second at ~ ~ ~ {',
    '  emit burst count 3',
    '  life 20 ticks',
    '  frame {',
    '    pos = vec3(10,sample.u,0);',
    '    color.a = 1-progress',
    '  }',
    '}',
  ].join('\n') })
  assert.deepEqual(formatCommands(formatted.source).changes, [])
  const parsed = parseCommand(source)
  const pretty = parseCommand(formatted.source)
  assert.equal(pretty.issue, undefined)
  assert.deepEqual(pretty.formulas.map(formula => formula.source), parsed.formulas.map(formula => formula.source))
  assert.deepEqual(createPreview(pretty.command!).frame(1), createPreview(parsed.command!).frame(1))
})

test('formatting indents legacy actions and keeps quoted text and broken commands intact', () => {
  const source = [
    '# header ; }',
    'pdraw draw text "#a ; { b }" look color #FFFFFF then repeat 2 then spin 0 1 0 2 end',
    'pdraw draw circle radius -',
    'pdraw draw dot then fade_out 6',
  ].join('\n')
  assert.deepEqual(format(source), { skipped: true, source: [
    '# header ; }',
    'pdraw draw text "#a ; { b }"',
    '  look color #FFFFFF',
    '  then repeat 2',
    '    then spin 0 1 0 2',
    '  end',
    'pdraw draw circle radius -',
    'pdraw draw dot',
    '  then fade_out 6',
  ].join('\n') })
})

test('formatting retains CRLF, comments and continuation markers in function snippets', () => {
  const source = [
    'pdraw particle emitter demo at ~ ~ ~ { \\',
    ' // comment with } and ;',
    ' emit burst count 2 life 7 ticks \\',
    ' frame',
    '   {pos=vec3(0,/* vector; } */sample.u,0)} \\',
    '}',
  ].join('\r\n')
  const formatted = format(source)
  assert.equal(formatted.skipped, false)
  assert.ok(formatted.source.includes('  emit burst count 2 \\\r\n  life 7 ticks \\'))
  assert.ok(formatted.source.includes('// comment with } and ;\r\n'))
  assert.ok(formatted.source.includes('pos = vec3(0,/* vector; } */sample.u,0)'))
  assert.equal(parseCommand(formatted.source).issue, undefined)
  assert.deepEqual(formatCommands(formatted.source).changes, [])
})
