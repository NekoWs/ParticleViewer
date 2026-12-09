import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { MAX_COMPOSE_SAMPLES } from '../src/command/input.ts'
import { composeTextPoints } from '../src/preview/compose-text.ts'
import { createPreview } from '../src/preview/create-preview.ts'

test('compose text samples the same Unicode bitmap without browser canvas', () => {
  const text = 'A中\n𠀀'
  const points = composeTextPoints(text, 3, 24)
  assert.equal(points.length, 24)
  assert.deepEqual(points, composeTextPoints('A中\r\n𠀀', 3, 24))
  assert.deepEqual(points, composeTextPoints('A中\r𠀀', 3, 24))
  assert.notDeepEqual(composeTextPoints('𠀀', 3, 24), composeTextPoints('�', 3, 24))
  assert.deepEqual(composeTextPoints(String.fromCodePoint(0x10ffff), 3, 24), composeTextPoints('�', 3, 24))
  const golden = composeTextPoints('A猫\n😀', 2, 6)
  const numerators = [[10, 28], [14, 20], [4, 10], [14, 4], [-6, -16], [4, -24]]
  assert.equal(golden.length, numerators.length)
  golden.forEach(([x, y, z], i) => {
    assert.ok(Math.abs(x - numerators[i][0] / 33) < 1e-12)
    assert.ok(Math.abs(y - numerators[i][1] / 33) < 1e-12)
    assert.equal(z, 0)
  })

  const source = 'pdraw particle compose glyphs at ~ ~ ~ { draw text text "A中\\n𠀀" size 3 render points samples 24 }'
  const { command, issue } = parseCommand(source)
  assert.ok(command, issue?.message)
  assert.deepEqual(createPreview(command).frame(0).points.map(point => point.position), points)
})

test('compose text rejects empty rasters and invalid sampling sizes', () => {
  for (const text of ['', ' \t\n', '\u0000\u007f', 'A'.repeat(513), '中'.repeat(257), 'A\n'.repeat(228)]) {
    assert.deepEqual(composeTextPoints(text, 2, 10), [])
  }
  for (const height of [0, -1, Infinity, NaN]) assert.deepEqual(composeTextPoints('A', height, 10), [])
  for (const count of [0, -1, 1.5, MAX_COMPOSE_SAMPLES + 1]) assert.deepEqual(composeTextPoints('A', 2, count), [])
})

test('compose text samples above the recipe seed limit', () => {
  assert.equal(composeTextPoints('A', 2, 65_537).length, 65_537)
})

test('compose text keeps cardinal facings on exact axes at large sizes', () => {
  for (const [facing, perpendicular] of [['north', 2], ['east', 0], ['west', 0]] as const) {
    const source = `pdraw particle compose glyphs at ~ ~ ~ { draw text text "A,B" size 1e18 facing ${facing} render points samples 3 }`
    const { command, issue } = parseCommand(source)
    assert.ok(command, issue?.message)
    const { points } = createPreview(command).frame(0)
    assert.equal(points.length, 3)
    assert.ok(points.every(point => point.position[perpendicular] === 0))
  }
})
