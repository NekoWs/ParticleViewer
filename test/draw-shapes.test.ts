import assert from 'node:assert/strict'
import test from 'node:test'
import { formulaParameters } from '../src/command/formula-curves.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

function preview(source: string) {
  const parsed = parseCommand(source)
  assert.ok(parsed.command, parsed.issue?.key + ' at ' + parsed.issue?.offset)
  return createPreview(parsed.command)
}

test('standalone curve evaluates sample coordinates in each supported formula spelling', () => {
  const formula = 'vec3(sample.index + i, sample.u + u, sample.count + n)'
  for (const text of [formula, `(${formula})`, `"${formula}"`]) {
    const source = `/pdraw particle draw curve at ~1 ~2 ~3 count 3 ${text} life 30`
    assert.deepEqual(preview(source).frame(0).points.map(point => point.position), [
      [1, 2, 9], [3, 3, 9], [5, 4, 9],
    ])
    const [inspection] = parseCommand(source).formulas
    assert.equal(inspection?.sampleCount, 3)
    assert.equal(formulaParameters(inspection, 0, 99).parameters.find(parameter => parameter.name === 'n')?.value, 3)
  }
})

test('standalone path samples a circular arc including both endpoints', () => {
  const frame = preview('/pdraw particle draw path at ~ ~ ~ radius 2 from -.25 to .25 count 3 axis xy life 30').frame(0)
  assert.deepEqual(frame.points.map(point => point.position.map(value => Math.round(value))), [
    [0, -2, 0], [2, 0, 0], [0, 2, 0],
  ])
})

test('compose rejects figure options without a compose rendering effect', () => {
  for (const shape of ['helix count 5', 'helix taper true', 'beam from 0 0 0 to 1 0 0 thickness .2',
    'cuboid edges edge_gap 2', 'text text "hi" count 4', 'field velocity 0 1 0']) {
    const source = `/pdraw particle compose example at ~ ~ ~ { draw ${shape} render points samples 3 }`
    assert.ok(parseCommand(source).issue, shape)
  }
})

test('beam look keeps scene material on its rendered quad', () => {
  const beam = 'pdraw particle draw beam from -1 0 0 to 1 0 0 look '
  const { points } = preview(beam + 'emission 2').frame(0)
  assert.equal(points.length, 1)
  assert.equal(points[0].look.emission, 2)
  const parsed = parseCommand(beam + 'depth_fade 0.5 distortion 4 dispersion 0.5 refraction_tint 0.25')
  assert.ok(parsed.command, JSON.stringify(parsed.issue))
  assert.deepEqual(parsed.warnings, ['warning.worldLook'])
  const { look } = createPreview(parsed.command).frame(0).points[0]
  assert.deepEqual([look.depth_fade, look.distortion, look.dispersion, look.refraction_tint], [.5, 4, .5, .25])
  assert.equal(parseCommand(beam + 'emission 9').issue?.key, 'issue.range')
  assert.equal(parseCommand(beam + 'style square').issue?.key, 'issue.option')
})
