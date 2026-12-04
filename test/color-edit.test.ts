import assert from 'node:assert/strict'
import test from 'node:test'
import { commandColorAt, hexColor, hsvToRgba, pickerHex, replaceColor, rgbaToHsv } from '../src/command/color-edit.ts'
import { parseCommand } from '../src/command/parse.ts'

test('color editing replaces parsed color arguments and preserves RGBA order and quotes', () => {
  const source = '/pdraw draw circle as red look gradient red "#12345680"'
  const named = commandColorAt(source, source.lastIndexOf('red'))!
  assert.equal(source.slice(named.from, named.to), 'red')
  assert.deepEqual(named.rgba, [1, 0, 0, 1])
  assert.equal(commandColorAt(source, source.indexOf('red')), undefined)
  const quoted = commandColorAt(source, source.indexOf('123456'))!
  assert.equal(hexColor(quoted.rgba), '#12345680')
  const updated = source.slice(0, quoted.from) + replaceColor(quoted, [0, .5, 1, .5]) + source.slice(quoted.to)
  assert.match(updated, /"#0080FF80"$/)
  assert.equal(parseCommand(updated).issue, undefined)
  assert.equal(replaceColor(quoted, [1, 0, 0, 1]), '"#FF0000FF"')
})

test('constant color calls can be edited while computed formula colors remain formula expressions', () => {
  const source = '/pdraw draw line from ~ ~ ~ to ~1 ~ ~ then expression local 4 "color=color(0.5,0,1,0.25); pos=vec3(t,0,0)"'
  const target = commandColorAt(source, source.indexOf('0.25'))!
  assert.deepEqual(target.rgba, [.5, 0, 1, .25])
  assert.equal(replaceColor(target, [0, .5, 1, .4]), 'color(0,0.5,1,0.4)')
  const computed = source.replace('0.5', 't')
  assert.equal(commandColorAt(computed, computed.indexOf('0.25')), undefined)
})

test('HSV, RGB and hex use the same color and opacity', () => {
  const rgba = pickerHex('#09c8')!
  assert.equal(hexColor(rgba), '#0099CC88')
  assert.equal(hexColor(hsvToRgba(rgbaToHsv(rgba))), '#0099CC88')
  assert.deepEqual(hsvToRgba({ h: 120, s: 1, v: 1, a: .25 }), [0, 1, 0, .25])
  assert.equal(pickerHex('12'), undefined)
})
