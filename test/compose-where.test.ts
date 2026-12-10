import assert from 'node:assert/strict'
import test from 'node:test'
import { commandCompletion, formulaDraftCompletion } from '../src/command/completion.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { drawStats } from '../tools/validate.ts'

const compose = (body: string, position = '~ ~ ~') => `pdraw particle compose mask at ${position} {\n${body}\n}`
function parsed(source: string) {
  const { command, issue } = parseCommand(source)
  assert.ok(command, JSON.stringify(issue))
  return command
}

test('native grid takes its count from bounds and uses X, Y, Z sample order', () => {
  const source = compose('draw grid from 0 1 2 to 2.1 2 3 step 1 render points', '~10 ~20 ~30')
  const command = parsed(source)
  assert.equal(drawStats(command).expandedPoints, 12)
  assert.deepEqual(createPreview(command).frame(0).points.map(point => point.position), [
    [10, 21, 32], [11, 21, 32], [12, 21, 32], [10, 22, 32], [11, 22, 32], [12, 22, 32],
    [10, 21, 33], [11, 21, 33], [12, 21, 33], [10, 22, 33], [11, 22, 33], [12, 22, 33],
  ])
  assert.equal(createPreview(parsed(compose('draw grid from 0 0 0 to 0.3 0 0 step 0.1 render points'))).frame(0).count, 4)
})

test('emitter grid seeds use the game’s X, Y, Z order and respect the declared origin across previews', () => {
  const command = parsed('pdraw particle emitter grid at ~10 ~20 ~30 ' +
    'sample grid from -0.5 1 2 to 0 1.5 3 step 0.5 rate all burst')
  const expected = [
    [9.5, 21, 32], [10, 21, 32], [9.5, 21.5, 32], [10, 21.5, 32],
    [9.5, 21, 32.5], [10, 21, 32.5], [9.5, 21.5, 32.5], [10, 21.5, 32.5],
    [9.5, 21, 33], [10, 21, 33], [9.5, 21.5, 33], [10, 21.5, 33],
  ]
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(createPreview(command).frame(0).points.map(point => point.position), expected)
  }
})

test('the ParticleDrawing server grid emitter begins with the same ordered, filtered batch', () => {
  const command = parsed('pdraw particle emitter v2_grid_groups sample grid from 0 0 0 to 99 0 99 step 1 filter pos.x==0 rate 64 ' +
    'with group scene with group outline burst')
  assert.equal(command.kind, 'emitter')
  assert.equal(command.sample.count, 10000)
  const model = createPreview(command)
  for (const [tick, expected] of [[0, [[0, 0, 0]]], [1, [[0, 0, 0], [0, 0, 1]]]] as const) {
    assert.deepEqual(model.frame(tick).points.map(point => point.position.map((value, axis) => value - model.anchor[axis])), expected)
  }
})

test('the approved annular grid creates 948 points in preview and CLI validation', () => {
  const body = `draw grid from -4 0 -4 to 4 0 4 step 0.2
    where (length(sample.pos) >= 2 && length(sample.pos) <= 4)
    render points`
  const command = parsed(compose(body))
  assert.equal(drawStats(command).expandedPoints, 948)
  const model = createPreview(command)
  assert.equal(model.frame(0).count, 948)
  assert.equal(model.frame(20).count, 948)
})

test('static mask uses raw first-frame position; survivors keep unfiltered metadata and animate', () => {
  const command = parsed(compose(`
    let limit = 2
    transform rotate_z(time.s)
    draw curve vec3(sample.index + time.s, 0, 0)
      offset local.y (sample.ordinal)
      where (sample.pos.x >= limit)
      render points samples 5 { look { alpha = sample.u; scale = sample.count; } }
  `))
  const preview = createPreview(command)
  assert.deepEqual(preview.frame(0).points.map(p => p.position), [[2, 2, 0], [3, 3, 0], [4, 4, 0]])
  const [first, ...others] = preview.frame(20).points
  assert.equal(others.length, 2)
  assert.ok(Math.abs(first.position[0] - (3 * Math.cos(1) - 2 * Math.sin(1))) < 1e-9)
  assert.ok(Math.abs(first.position[1] - (3 * Math.sin(1) + 2 * Math.cos(1))) < 1e-9)
  assert.deepEqual(preview.frame(20).points.map(p => [p.color[3], p.scale]), [[.5, 5], [.75, 5], [1, 5]])
  assert.equal(preview.frame(0).count, 3)
})

test('the ParticleDrawing server where_grid command matches preview sample order, alpha and motion', () => {
  const empty = 'draw dot where (false) render points samples 1'
  const draw = 'draw grid from 0 0 0 to 4 0 0 step 1 ' +
    'offset local.y (time.s) where (sample.pos.x > 0 && sample.index % 2 == 0) ' +
    'render points { look { alpha = sample.u; } }'
  const source = `pdraw particle compose where_grid at 0 0 0 { ${empty}; ${draw} }`
  const preview = createPreview(parsed(source))
  for (const [tick, y] of [[0, 0], [4, 0.2]]) {
    const points = preview.frame(tick).points
    const positions = points.map(point => point.position.map((value, axis) => value - preview.anchor[axis]))
    assert.deepEqual(positions, [[2, y, 0], [4, y, 0]])
    assert.deepEqual(points.map(point => point.color[3]), [0.5, 1])
  }
})

test('each repeat has independent candidate tests and local coordinates', () => {
  const command = parsed(compose(`
    path circle radius (10)
    along path count 2 as mark {
      let x = mark.index
      draw grid from 0 0 0 to 3 0 0 step 1 where (sample.pos.x == x) render points
    }
  `))
  const preview = createPreview(command).frame(0)
  assert.equal(preview.count, 2)
  assert.deepEqual(preview.points.map(p => p.position[0]), [10, -11])
})

test('supports point set and regular figure positions and skips empty draws without renumbering', () => {
  const source = 'pdraw particle pointset define corners points 3 0 0 0 2 0 0 2 0 3\n' + compose(`
    draw line from 1 0 0 to 4 0 0 where (sample.pos.x < 0) render points samples 4
    draw pointset corners where (sample.pos.z == 3) render points samples 3
  `)
  const command = parsed(source)
  assert.equal(command.kind, 'sequence')
  assert.deepEqual(drawStats(command), { drawCount: 2, expandedPoints: 1, maxLifeSeconds: 4, unboundedLife: false })
  assert.deepEqual(createPreview(command).frame(0).points.map(p => p.position), [[2, 0, 3]])
  const mask = command.commands[1].command
  assert.equal(mask.kind, 'compose')
  assert.deepEqual(mask.emitters.map(emitter => emitter.name), ['mask', 'mask.2'])
})

test('grid option errors, filtered ribbons, and dynamic dependencies are rejected', () => {
  for (const body of [
    'draw grid from 0 0 0 to -1 0 0 step 1 render points',
    'draw grid from 0 0 0 to 1 0 0 step 0 render points',
    'draw grid from 0 0 0 to 1000000 1 0 step 1 render points',
    'draw grid from 0 0 0 to 1 0 0 step 1 render points samples 2',
    'draw curve vec3(0) where (true) render ribbon samples 2',
    'draw curve vec3(0) where (time.s >= 0) render points samples 2',
    'draw curve vec3(0) where (random() > .5) render points samples 2',
    'draw curve vec3(0) where (rand() > .5) render points samples 2',
    'draw curve vec3(0) where (i == 0) render points samples 2',
    'let clock = time.s; let x = clock; draw curve vec3(0) where (x >= 0) render points samples 2',
  ]) assert.ok(parseCommand(compose(body)).issue, body)
  assert.throws(() => createPreview(parsed(compose(
    'draw grid from 0 0 0 to 1 0 0 step 1 where (sample.pos) render points'))), /issue.formulaResult/)
  const numericMask = compose('draw grid from 0 0 0 to 2 0 0 step 1 where (math.length(sample.pos)) render points')
  assert.deepEqual(createPreview(parsed(numericMask)).frame(0).points.map(p => p.position[0]), [1, 2])
})

test('where completes as an option and exposes sample.pos and vector members in its formula', () => {
  const prefix = 'pdraw particle compose mask at ~ ~ ~ { draw curve vec3(0) w'
  assert.deepEqual(commandCompletion(prefix, prefix.length)?.options.map(option => option.label), ['where'])
  const source = compose('draw grid from 0 0 0 to 1 0 0 step 1 where (sample.pos.x > 0) render points')
  const target = parseCommand(source).formulas.at(-1)!
  assert.ok(formulaDraftCompletion(source, target, 'sample.p', 8)?.options.some(option => option.label === 'sample.pos'))
  assert.ok(formulaDraftCompletion(source, target, 'sample.pos.', 11)?.options.some(option => option.label === 'sample.pos.x'))
})

test('large sparse grid instantiates only its selected indices', () => {
  const command = parsed(compose('draw grid from 0 0 0 to 99999 0 0 step 1 where (sample.index % 25000 == 1) render points'))
  const preview = createPreview(command)
  assert.equal(drawStats(command).expandedPoints, 4)
  for (const tick of [0, 1, 35, 2]) {
    assert.deepEqual(preview.frame(tick).points.map(p => p.position[0]), [1, 25001, 50001, 75001])
  }
})

test('the worker cache is compact and indexes surviving draws by kept order', async () => {
  const { composeSelectedSamples, useComposeSampleCache } = await import('../src/command/compose.ts')
  const { composeSamplingJobs } = await import('../src/preview/compose-sampling.ts')
  const source = compose('draw grid from 0 0 0 to 4 0 0 step 1 offset local.y (sample.index * time.s) ' +
    'where (sample.index % 2 == 1) render points')
  const command = parsed(source)
  const model = createPreview(command)
  const [{ emitter }] = composeSamplingJobs(command)
  const selection = composeSelectedSamples(emitter)
  assert.deepEqual([...selection!], [1, 3])
  const mockSelf = {
    onmessage: undefined as undefined | ((event: { data: unknown }) => void),
    postMessage(data: { tick: number; buffers: (Float64Array | undefined)[] }) { received = data },
  }
  let received: { tick: number; buffers: (Float64Array | undefined)[] } | undefined
  const savedSelf = globalThis.self
  try {
    Object.assign(globalThis, { self: mockSelf })
    await import('../src/preview/compose-sampling.worker.ts')
    mockSelf.onmessage!({ data: { source, jobs: [{ index: 0, selection }] } })
    mockSelf.onmessage!({ data: { tick: 20 } })
  } finally {
    if (savedSelf === undefined) Reflect.deleteProperty(globalThis, 'self')
    else Object.assign(globalThis, { self: savedSelf })
  }
  assert.equal(received?.buffers[0]?.length, 16)
  assert.deepEqual([...received!.buffers[0]!.slice(0, 3)], [1, 1, 0])
  assert.deepEqual([...received!.buffers[0]!.slice(8, 11)], [3, 3, 0])
  useComposeSampleCache(emitter, tick => tick === received?.tick ? received.buffers[0] : undefined)
  assert.deepEqual(model.frame(20).points.map(p => p.position), [[1, 1, 0], [3, 3, 0]])
})
