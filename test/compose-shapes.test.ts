import assert from 'node:assert/strict'
import test from 'node:test'
import { commandCompletion } from '../src/command/completion.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'

const compose = (body: string, origin = '~ ~ ~') => `pdraw particle compose shapes at ${origin} {\n${body}\n}`

function frame(source: string) {
  const { command, issue } = parseCommand(source)
  assert.ok(command, JSON.stringify(issue))
  return createPreview(command).frame(0)
}

test('compose draw adds grid to the ordinary draw shape completions', () => {
  const labels = (source: string) => commandCompletion(source, source.length)?.options.map(option => option.label)
  const direct = labels('pdraw particle draw ')
  assert.ok(direct)
  assert.ok(direct.includes('curve'))
  assert.ok(direct.includes('pointset'))
  assert.deepEqual(labels('pdraw particle compose shapes at ~ ~ ~ { draw '), [...direct, 'grid'])
})

test('compose draws legacy primitives with its sample count, origin, and local offsets', () => {
  const scene = frame(compose(`
    draw dot at 2 4 8 render points samples 1
    draw line from 1 0 0 to 5 0 0 offset local.y (2 * sample.u) render points samples 3
    draw helix radius 2 height 4 turns 1 render points samples 3
  `, '~10 ~20 ~30'))
  assert.equal(scene.count, 7)
  const positions = scene.points.map(point => point.position)
  assert.deepEqual(positions.slice(0, 4), [[12, 24, 38], [11, 20, 30], [13, 21, 30], [15, 22, 30]])
  const normalized = positions.slice(4).map(position => position.map(value => Math.round(value * 1e8) / 1e8))
  assert.deepEqual(normalized, [[12, 18, 30], [8, 20, 30], [12, 22, 30]])
})

test('dense hollow rectangles preserve their boundary sample order', () => {
  const source = compose('draw rect width 2 height 2 density 65537 axis xy hollow true render points samples 5', '0.0 0 0.0')
  const edge = 1 + 1 / 32768
  assert.deepEqual(frame(source).points.map(point => point.position),
    [[-1, -1, 0], [-1, edge, 0], [1 / 32768, -1, 0], [edge, -1, 0], [edge, edge, 0]])
})

test('compose reports the unsupported count token after a figure', () => {
  for (const geometry of ['cuboid size 2', 'sphere radius 2', 'sphere radius 2 offset local.x (0)']) {
    const source = `pdraw particle compose shapes at ~ ~ ~ { draw ${geometry} count 8 render points samples 3 }`
    const { issue } = parseCommand(source)
    assert.equal(issue?.key, 'issue.composeFigureCount')
    assert.equal(issue?.offset, source.indexOf('count'))
    assert.equal(frame(source.replace(' count 8', '')).count, 3)
  }

  const malformed = compose('draw cuboid size -1 count 8 render points samples 3')
  assert.equal(parseCommand(malformed).issue?.key, 'issue.range')
})

test('compose matches the game command controls for point order, appearance and lifetime', () => {
  const phi = Math.PI * (3 - Math.sqrt(5))
  const samples = 'render points samples 3'
  const cases = [
    { body: `draw cuboid size 2 ${samples}`, positions: [[-1, -1, -1], [.5, -1, -1], [1.5, 1.5, 1.5]] },
    { body: `draw sphere radius 2 ${samples}`, positions: [[0, 2, 0], [2 * Math.cos(phi), 0, 2 * Math.sin(phi)], [0, -2, 0]] },
    { body: 'look { glow normal } draw dot render points samples 1', positions: [[0, 0, 0]], glow: true },
  ]
  for (const { body, positions, glow } of cases) {
    const { command, issue } = parseCommand(`pdraw particle compose shapes at ~ ~ ~ { ${body} }`)
    assert.ok(command, JSON.stringify(issue))
    const preview = createPreview(command)
    for (let tick = 0; tick < 80; tick++) {
      const { points } = preview.frame(tick)
      assert.equal(points.length, positions.length)
      points.forEach((point, index) => {
        assert.ok(point.position.every((value, axis) => Math.abs(value - positions[index][axis]) < 1e-8))
        assert.deepEqual(point.color, [1, 1, 1, 1])
        assert.equal(Boolean(point.look.glow), Boolean(glow))
        assert.equal(Boolean(point.look.additive), false)
        assert.equal(point.age, tick)
        assert.equal(point.life, 80)
      })
    }
    assert.equal(preview.frame(80).count, 0)
  }
})

test('compose reports the same glow modes it completes and accepts', () => {
  const prefix = 'pdraw particle compose shapes at ~ ~ ~ { look { glow '
  const modes = ['additive', 'normal', 'none']
  assert.deepEqual(commandCompletion(prefix, prefix.length)?.options.map(option => option.label), modes)
  for (const value of ['', '} draw dot render points samples 1 }', 'bright } draw dot render points samples 1 }']) {
    const { issue } = parseCommand(prefix + value)
    assert.equal(issue?.key, 'issue.composeGlowMode')
    assert.equal(issue?.args.label, modes.join('/'))
    assert.equal(issue?.offset, prefix.length)
    assert.equal(issue?.kind, value ? 'error' : 'incomplete')
  }
  for (const mode of modes) assert.equal(frame(prefix + mode + ' } draw dot render points samples 1 }').count, 1)
})

test('compose resolves a named pointset and restarts its sampling for each repeat', () => {
  const source = 'pdraw particle pointset define corners points 3 0 0 0 2 0 0 2 0 3\n' + compose(`
    repeat 2 as row {
      draw pointset corners offset local.y (4 * row.index) render points samples 3
    }
  `)
  const scene = frame(source)
  assert.equal(scene.count, 6)
  assert.deepEqual(scene.points.map(point => point.position), [
    [0, 0, 0], [2, 0, 0], [2, 0, 3], [0, 4, 0], [2, 4, 0], [2, 4, 3],
  ])
})

test('compose accepts bare and wrapped curve formulas before offsets and render options', () => {
  const expression = 'vec3(sample.u * width, 0, sample.index)'
  for (const formula of [expression, `(${expression})`]) {
    const scene = frame(compose(`
      let width = 4
      draw curve ${formula} offset local.y (2 * sample.u) render ribbon samples 3
    `))
    assert.equal(scene.count, 3)
    assert.deepEqual(scene.segments.map(({ from, to }) => [from.position, to.position]), [
      [[0, 0, 0], [2, 1, 1]], [[2, 1, 1], [4, 2, 2]],
    ])
  }
})

test('bare curve expressions keep grouping and complete the following options', () => {
  const body = 'draw curve (vec3(sample.u, 0, 0)) * 2'
  assert.deepEqual(frame(compose(`${body} render points samples 2`)).points.map(point => point.position),
    [[0, 0, 0], [2, 0, 0]])
  const labels = (source: string) => commandCompletion(source, source.length)?.options.map(option => option.label)
  assert.deepEqual(labels('pdraw particle compose shapes at ~ ~ ~ { draw curve vec3(0) r'), ['render'])
  assert.deepEqual(labels('pdraw particle compose shapes at ~ ~ ~ { draw curve vec3(0) o'), ['offset'])
  assert.deepEqual(labels('pdraw particle draw curve at ~ ~ ~ count 3 vec3(0) li'), ['life'])
})
