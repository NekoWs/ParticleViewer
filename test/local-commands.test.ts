import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8 } from 'fflate'
import { Vector3 } from 'three'
import { imageSample, meshSample, readObj } from '../src/assets/point-assets.ts'
import { normalizeRef, textureCandidates, textureFrame, textureFrameRect, vanillaTextureCounts } from '../src/assets/texture-reference.ts'
import { hidesTrailHead } from '../src/command/appearance.ts'
import { mulberry } from '../src/command/noise.ts'
import { commandCompletion } from '../src/command/completion.ts'
import { copyCommands, parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import type { Trail } from '../src/preview/model.ts'
import { querySegmentIndices } from '../src/preview/pointsets.ts'
import { trailPath, trailSegments } from '../src/preview/trails.ts'

function preview(...lines: string[]) {
  const result = parseCommand(lines.join('\n'))
  assert.ok(result.command, result.issue?.key + ':' + result.issue?.offset)
  return createPreview(result.command)
}

test('local point sets preserve authored order through transform, filter, draw and morph', () => {
  const model = preview(
    '# shared point set',
    '/pdraw particle pointset define points formula 4 "vec3(i,0,0)"',
    'pdraw particle pointset transform points translate 0 2 0 mirror z into raised',
    '/pdraw particle pointset filter raised "i>0" into sample',
    '/pdraw particle draw pointset as test sample at ~ ~ ~ life 50',
    '/pdraw particle group test program then morph target pointset points allocation index ticks 5',
  )
  assert.equal(model.frame(0).count, 3)
  assert.deepEqual(model.frame(6).points.map(point => point.position), [[0, 0, 0], [1, 0, 0], [2, 0, 0]])
})

test('point set segment queries include caps and boundary points in original index order', () => {
  const declaration = 'pdraw particle pointset define seeds points 8 0 0 0 2 1 0 2 1 0 -1 0 0 5 0 0 2 1.01 0 5.1 0 0 4 0 0'
  const query = 'pdraw particle pointset query_segment seeds 0 0 0 4 0 0 radius 1 into storage demo:query hits.indices'
  const result = parseCommand(declaration + '\n' + query)
  assert.ok(result.command?.kind === 'sequence')
  const [define, selection] = result.command.commands.map(entry => entry.command)
  assert.ok(define.kind === 'pointset' && define.op === 'define' && define.target.kind === 'points')
  assert.ok(selection.kind === 'pointset' && selection.op === 'query_segment')
  const { start, end, radius } = selection
  const { points } = define.target
  assert.deepEqual(querySegmentIndices(points, start, end, radius), [0, 1, 2, 3, 4, 7])
  assert.deepEqual(querySegmentIndices(points, start, start, radius), [0, 3])
  assert.deepEqual(querySegmentIndices(points, start, end, 0), [0, 7])
  assert.deepEqual(querySegmentIndices(points, [10, 0, 0], [12, 0, 0], radius), [])
  assert.deepEqual(querySegmentIndices([[1e-200, 0, 0], [1e-200, 1e-201, 0]], [0, 0, 0], [2e-200, 0, 0], 0), [0])
  assert.deepEqual(querySegmentIndices([[0, 0, 0], [0, 2e307, 0]], [-1e308, 0, 0], [1e308, 0, 0], 1e307), [0])
  assert.deepEqual(querySegmentIndices([[1e300, 1e-200, 0], [1e300, .5, .5]], [1e300, 0, 0], [1e300, 1, 1], 0), [1])
  assert.deepEqual(querySegmentIndices([[0, 1, 0], [0, 0, 0]], [-1e16, -1e16, 0], [1, 1, 0], 0), [1])
  const model = createPreview(result.command)
  assert.deepEqual(model.notes?.at(-1), {
    key: 'notice.pointsetQuery', args: { name: 'seeds', count: 6, storage: 'demo:query', path: 'hits.indices' },
  })
  assert.equal(model.frame(0).count, points.length)
  const stored = model.queryStorage?.get('demo:query')?.get('hits')
  assert.ok(stored instanceof Map)
  assert.deepEqual(stored.get('indices'), [0, 1, 2, 3, 4, 7].map(index => ({ index })))
  assert.throws(() => preview(query), { key: 'issue.localName' })
  for (const invalid of [
    query.replace('radius 1', 'radius -1'),
    query.replace('radius 1', 'radius 1e309'),
    query.replace('seeds 0', 'seeds NaN'),
    query.replace('demo:query', 'Demo:query'),
    query.replace('hits.indices', 'hits[0]'),
    query + ' dryrun',
  ]) assert.ok(parseCommand(invalid).issue, invalid)

  const source = declaration + '\npdraw particle pointset query_segment '
  assert.ok(commandCompletion(source, source.length)?.options.some(option => option.label === 'seeds'))
})

test('point set queries write scoped storage, preserve siblings and replace lists with empty results', () => {
  const define = 'pdraw particle pointset define seeds points 1 0 0 0'
  const command = 'pdraw particle pointset query_segment seeds 0 0 0 0 0 0 radius 0 into storage '
  const first = command + 'query hits.indices'
  const model = preview(define, first, command + 'minecraft:query hits.__proto__',
    command.replaceAll('0 0 0', '1 1 1') + ':query hits.indices', command + 'demo:query hits.indices')
  const hits = model.queryStorage?.get('minecraft:query')?.get('hits')
  assert.ok(hits instanceof Map)
  assert.deepEqual(hits.get('indices'), [])
  assert.deepEqual(hits.get('__proto__'), [{ index: 0 }])
  assert.throws(() => preview(define, first, command + 'minecraft:query hits.indices.child'), { key: 'issue.queryStoragePath' })
})

test('query storage respects Minecraft NBT depth for empty and populated hits', () => {
  const define = 'pdraw particle pointset define seeds points 1 0 0 0'
  const command = 'pdraw particle pointset query_segment seeds 0 0 0 0 0 0 radius 0 into storage demo:depth '
  const path = (depth: number) => Array(depth).fill('a').join('.')
  assert.doesNotThrow(() => preview(define, command + path(509)))
  assert.throws(() => preview(define, command + path(510)), { key: 'issue.queryStoragePath' })
  const miss = command.replaceAll('0 0 0', '1 1 1')
  assert.doesNotThrow(() => preview(define, miss + path(511)))
  assert.throws(() => preview(define, miss + path(512)), { key: 'issue.queryStoragePath' })
})

test('if, repeat, and parameterized templates share the delay cursor and member count', () => {
  const model = preview(
    '/pdraw particle program define lift with step 2 then move 0 {step} 0 2 then delay 2',
    '/pdraw draw circle at ~ ~ ~ count 3 life 30',
    'then if n > 2 then repeat 2 then call lift step 3 end else then delay 8 end',
  )
  assert.deepEqual(model.frame(2).points[0].position, [1.5, 3, 0])
  assert.deepEqual(model.frame(3).points[0].position, [1.5, 4.5, 0])
  assert.deepEqual(model.frame(4).points[0].position, [1.5, 6, 0])
})

test('emitter templates expand parameters and use named anchors and point-set sampling', () => {
  const model = preview(
    '/pdraw particle emitter base at ~ ~4 ~',
    '/pdraw particle pointset define seeds formula 3 vec3(i,0,0)',
    '/pdraw particle template launch param lift 1 at emitter base sample pointset seeds move vec3(0,{lift},0) rate all max all life 5',
    '/pdraw particle use launch as running arg lift 2 burst',
  )
  assert.deepEqual(model.frame(0).points.map(point => point.position), [[0, 4, 0], [1, 4, 0], [2, 4, 0]])
  assert.deepEqual(model.frame(1).points[0].position, [0, 6, 0])
})

test('emitter assignment blocks preserve phase snapshots and work in templates, edits and motion overrides', () => {
  const template = 'pdraw particle template wave param height 3 with variable drift 1 with variable previous 0 ' +
    'with state elapsed 0 sample count 2 rate all max all life 8'
  const blocked = [
    template,
    '  let { /* braces and separators: }; */ step = drift / 2; rise = age * step; }',
    '  update { drift = drift + dt; previous = drift }',
    '  both {pos.x=u; pos.y=rise} spawn {scale = previous}',
    '  with change { color.a = 0.5 }',
    'pdraw particle use wave as band arg height 4 burst',
    'pdraw particle emitter edit band spawn { pos.z = 4; }',
    'pdraw particle emitter apply band',
    'pdraw particle emitter motion band { velocity.y = age * 2 } where i==0',
  ].join('\n')
  const separate = [
    template + ' let step "drift / 2" let rise "age * step" update set drift "drift + dt" set previous drift ' +
      'both set pos.x u set pos.y rise spawn set scale previous with change color.a 0.5',
    'pdraw particle use wave as band arg height 4 burst',
    'pdraw particle emitter edit band spawn set pos.z 4',
    'pdraw particle emitter apply band',
    'pdraw particle emitter motion band set velocity.y "age * 2" where i==0',
  ].join('\n')
  const model = preview(blocked), reference = preview(separate)
  for (const tick of [0, 1, 2.5, 0]) assert.deepEqual(model.frame(tick), reference.frame(tick))
  assert.deepEqual(model.frame(0).points.map(point => [point.position, point.scale, point.color[3]]),
    [[[0, 0, 4], 1, .5], [[1, 0, 4], 1, .5]])
  assert.equal(model.frame(1).points[0].position[1], 2)
})

test('assignment blocks retain template placeholders and quoted delimiters when commands are copied', () => {
  const source = [
    'pdraw particle template wave param height "1 + 2" param position vec3(0,0,0) sample count 2 rate all',
    '  spawn {position} move {',
    '    // A line comment may contain a closing brace } and an unmatched quote "',
    '    pos.y = when (i) { 0 -> {height}; else -> ("};" == "};" ? 2 : 3) };',
    '  }',
    'pdraw particle use wave as band arg height 4 burst',
  ].join('\n')
  const copied = copyCommands(source)
  assert.equal(copied.split('\n').length, 2)
  assert.match(copied, /spawn \{position\}/)
  assert.doesNotMatch(copied, /line comment/)
  for (const input of [source, copied]) {
    const model = preview(input)
    assert.deepEqual(model.frame(1).points.map(point => point.position), [[0, 4, 0], [0, 2, 0]])
  }
  const emitter = 'pdraw particle emitter band '
  for (const suffix of ['let { }', 'both { pos.x 1 }', 'move { pos.x = }', 'move { pos.x = 1;',
    'let rise 1 let { rise = 2 }', 'spawn { pos = vec3(0,0,0) } both { pos.x = 1 }',
    'update { missing = 0 }']) assert.ok(parseCommand(emitter + suffix).issue, suffix)
})

test('draw capacity counts all figures and keeps the lower ceiling for programmed groups and text', () => {
  const draw = 'pdraw draw field as dense count 65537'
  assert.equal(preview(draw).frame(0).count, 65537)
  assert.equal(preview('pdraw draw sphere count 130000 life 1', 'pdraw draw dot life 1').frame(0).count, 130001)
  assert.equal(parseCommand('pdraw draw field count 1000000').issue, undefined)
  assert.equal(parseCommand('pdraw draw field count 1000001').issue?.key, 'issue.range')
  assert.equal(parseCommand('pdraw draw text text A count 65537').issue?.key, 'issue.range')
  assert.throws(() => preview(draw + ' then delay 1'), { key: 'issue.particleLimit' })
  assert.throws(() => preview(draw, 'pdraw particle group dense program then delay 1'), { key: 'issue.particleLimit' })
  assert.throws(() => preview('pdraw draw field count 2 also field count 999999'), { key: 'issue.particleLimit' })
})

test('program expansion counts visited nodes even when no actions are produced', () => {
  const repeat = 'pdraw draw dot then repeat 5 then repeat 65536 then if n > 1 then delay 0 end end end'
  assert.throws(() => preview(repeat), { key: 'issue.programWork' })
  assert.equal(parseCommand('pdraw draw dot then repeat 65536 end').issue?.key, 'issue.expected')
})

test('maximum-size inline point sets parse and render in command sequences', () => {
  const define = 'pdraw particle pointset define dense points 65536 ' + '0 0 0 '.repeat(65_536)
  assert.equal(preview(define, 'pdraw draw pointset dense').frame(0).count, 65_536)
  assert.equal(parseCommand(define.replace('65536', '65537')).issue?.key, 'issue.range')
})

test('GPU and synchronized launch modes enforce their respective count boundaries', () => {
  const prefix = 'pdraw particle emitter dense sample count '
  assert.ok(parseCommand(prefix + '65536 burst gpu').command)
  assert.equal(parseCommand(prefix + '65537 burst gpu').issue?.key, 'issue.particleLimit')
  assert.ok(parseCommand(prefix + '256 rate all max all start synced').command)
  assert.equal(parseCommand(prefix + '257 rate all max all start synced').issue?.key, 'issue.range')
})

test('phased bursts preview all samples beyond the ordinary emitter capacity', () => {
  const source = 'pdraw particle emitter dense at 0.0 0 0.0 { emit burst count 65537; life 2 ticks; init { pos.x = i; } }'
  const frame = preview(source).frame(0)
  assert.equal(frame.count, 65_537)
  assert.deepEqual(frame.points.at(-1)?.position, [65_536, 0, 0])
  assert.equal(parseCommand(source.replace('65537', '1048577')).issue?.key, 'issue.range')
})

test('emitters follow the new rate and maximum ranges and preview more than 8192 live particles', () => {
  const emitter = 'pdraw particle emitter dense sample count 8192 '
  const definition = parseCommand(emitter + 'rate 1048576 max 2147483647').command
  assert.ok(definition?.kind === 'emitter')
  assert.equal(definition.maximum, 2147483647)
  assert.equal(definition.rate, 1048576)
  assert.equal(parseCommand(emitter + 'rate 1048577').issue?.key, 'issue.range')
  assert.equal(parseCommand(emitter + 'max 2147483648').issue?.key, 'issue.range')
  const model = preview(emitter + 'rate 1048576 window 0 for 1 start')
  assert.equal(model.frame(0).count, 65536)
  assert.equal(model.frame(3).count, 65536)
  assert.ok(model.warnings.includes('warning.emitterCapacity'))
  const ordinary = preview(emitter + 'rate 8192 window 0 for 2 start')
  assert.equal(ordinary.frame(1).count, 16384)
  assert.ok(!ordinary.warnings.includes('warning.emitterCapacity'))
  assert.equal(preview(emitter + 'rate 8192 max 4096 start').frame(1).count, 4096)
})

test('named control commands, camera and texture reload use the in-script state', () => {
  const model = preview(
    '/pdraw draw circle as first count 4',
    '/pdraw draw circle as second count 8',
    '/pdraw particle delete group fir*',
    '/pdraw camera pos ~ ~2 ~ 90 0 75 0',
    '/pdraw texture reload',
  )
  assert.equal(model.frame(0).count, 8)
  assert.equal(model.camera?.fov, 75)
  assert.equal(model.camera?.target[0], -1)
  assert.equal(model.reloadTextures, true)
})

test('a function can delegate its camera without changing the relative draw origin', () => {
  const camera = 'execute as @p run pdraw camera look ~6 ~19 ~48.5 ~ ~14 ~ 35 0'
  const draw = 'pdraw draw dot at ~ ~14 ~'
  const model = preview(draw, camera)
  assert.deepEqual(model.camera, { position: [6, 19, 48.5], target: [0, 14, 0], fov: 35, smooth: 0 })
  assert.deepEqual(model.frame(0).points[0].position, [0, 14, 0])
  assert.equal(copyCommands(`${camera}\n${draw}`), `/${camera}\n/${draw}`)
  assert.equal(parseCommand('execute at @p run pdraw camera stop').issue?.key, 'issue.worldCommand')
})

test('copy keeps continuation lines and removes comments while retaining quoted hashes', () => {
  assert.equal(copyCommands('# header\npdraw draw text "#tag"\n at 0 0 0\n# next\n/pdraw texture reload'),
    '/pdraw draw text "#tag" at 0 0 0\n/pdraw texture reload')
})

test('slashless commands and backslash continuations preview and copy without shifting token offsets', () => {
  const marker = '\\'
  const source = [
    '# heading',
    `pdraw draw circle ${marker}`,
    `  radius 2${marker}\t `,
    '  count 4',
    '/pdraw draw dot',
  ].join('\r\n')
  const parsed = parseCommand(source)
  assert.equal(parsed.issue, undefined)
  assert.equal(parsed.command?.kind, 'sequence')
  assert.deepEqual(parsed.spans.filter(span => span.kind === 'keyword').map(span => source.slice(span.from, span.to)),
    ['pdraw', 'draw', 'circle', 'radius', 'count', '/pdraw', 'draw', 'dot'])
  assert.equal(copyCommands(source), '/pdraw draw circle radius 2 count 4\n/pdraw draw dot')
  assert.equal(preview(source).frame(0).count, 5)
})

test('explicit continuations leave quoted strings alone and keep the following line in the command', () => {
  const formula = 'pdraw draw expr count 4 \\\n"vec3(u,\\n0,0)"'
  const parsed = parseCommand(formula)
  assert.equal(parsed.issue, undefined)
  assert.equal(parsed.formulas[0].source, 'vec3(u,\n0,0)')
  assert.equal(copyCommands(formula), '/pdraw draw expr count 4 "vec3(u,\\n0,0)"')
  assert.equal(parseCommand('pdraw draw dot \\\npdraw draw dot').issue?.key, 'issue.unexpected')
})

test('fixed force fields and coverage sampling use in-script coordinates and limits', () => {
  const model = preview('/pdraw particle field wind studio:breeze 10 0.02 1,0,0',
    '/pdraw particle emitter wind move set acceleration field.acceleration life 4 burst')
  assert.deepEqual(model.frame(1).points[0].position, [.02, 0, 0])
  const probe = preview('/pdraw runtime sample coverage line 0 0 0 to 10 0 0 max_gap 1 limit 3')
  assert.equal(probe.frame(0).count, 3)
  assert.ok(probe.warnings.includes('warning.coverageLimit'))
})

test('force-field falloff and signed seed use the game command arguments', () => {
  const wind = '/pdraw particle field wind "studio:breeze" 10 0.02 1,0,0 falloff 2'
  const emitter = '/pdraw particle emitter field_check at 5.0 0.0 0.0 move set acceleration field.acceleration life 4 burst'
  assert.deepEqual(preview(wind, emitter).frame(1).points[0].position, [5.005, 0, 0])
  assert.equal(parseCommand(wind.replace('falloff 2', 'falloff 9')).issue?.key, 'issue.range')
  assert.equal(parseCommand('/pdraw particle field turbulence "studio:eddy" 10 1 seed -29').issue, undefined)
})

test('runtime definitions instantiate point-set members with validated numeric parameters', () => {
  const lines = [
    '/pdraw particle emitter source sample count 1 rate 1 life 8 move vec3(0,rise,0) with variable rise 0',
    '/pdraw particle pointset define positions formula 2 "vec3(i*3,0,0)"',
    '/pdraw runtime definition save rise param rise number default 2 max 5 from emitter source',
    '/pdraw runtime instantiate rise as sample from pointset positions key "p-{index}" bind per_member sample point param rise 3',
    '/pdraw runtime instance rename sample renamed',
    '/pdraw runtime instance stop renamed',
    '/pdraw runtime instance members renamed p-*',
  ]
  const model = preview(...lines)
  assert.deepEqual(model.frame(1).points.map(point => point.position), [[0, 3, 0], [3, 3, 0]])
  assert.deepEqual(model.notes?.at(-1)?.args, { names: 'p-0, p-1' })
  assert.throws(() => preview(...lines.slice(0, 3), lines[3].replace('rise 3', 'rise 9')), /issue.option/)
})

test('paired strands construct one quad per pair interval with continuous texture coordinates', () => {
  const band = preview('/pdraw particle emitter ribbon sample count 6 spawn vec3(i%2,floor(i/2),0) strand all edge_pairs rate all max all life 10 burst')
  const frame = band.frame(0)
  assert.equal(frame.segments.length, 2)
  const [first, second] = frame.segments
  assert.ok('edge' in first && 'edge' in second)
  assert.deepEqual(first.edge.map(point => point.position), [[1, 0, 0], [1, 1, 0]])
  assert.deepEqual(first.range, [0, .5])
  assert.deepEqual(second.range, [.5, 1])
})

test('historical particle trails seek deterministically, form tubes, and fade after expiry', () => {
  const drawn = preview('/pdraw draw dot at 0 0 0 look trail 3 trail_sides 4 trail_linger 2 life 5 then move 5 0 0 5')
  const emitted = preview('/pdraw particle emitter tail move vec3(1,0,0) look trail 3 trail_sides 4 trail_linger 2 life 5 burst')
  for (const model of [drawn, emitted]) {
    const initial = model.frame(0).points[0].position
    const frame = model.frame(3.5)
    const trail = frame.trails?.[0]
    assert.ok(trail)
    assert.deepEqual(trail.point.position, [initial[0] + 3.5, initial[1], initial[2]])
    assert.equal(trailSegments(trail, .25, new Vector3(0, 0, -10), 100).length, 12)
    const detached = model.frame(5.5)
    assert.equal(detached.count, 0)
    assert.equal(detached.trails?.[0].opacity, .75)
    assert.equal(model.frame(7).trails?.length ?? 0, 0)
    assert.deepEqual(model.frame(3.5), frame)
  }
})

test('trail geometry fields complete and validate like the game', () => {
  const start = '/pdraw draw dot look trail 8 '
  const completion = (suffix: string) => commandCompletion(start + suffix, start.length + suffix.length)?.options.map(option => option.label)
  assert.ok(completion('trail_p')?.includes('trail_profile'))
  assert.deepEqual(completion('trail_profile '), ['open', 'closed'])
  assert.ok(completion('trail_head ')?.includes('false'))
  const invalid = [
    ['trail_profile closed -1,0:1,0', 'issue.trailProfileCount'],
    ['trail_profile open -1:1,0', 'issue.trailProfilePair'],
    ['trail_profile open NaN,0:1,0', 'issue.trailNumber'],
    ['trail_profile open -5,0:1,0', 'issue.trailProfileCoordinate'],
    ['trail_profile closed -1,0:1,0:0,1:-1,0', 'issue.trailProfileEdge'],
    ['trail_twist 3601', 'issue.trailTwist'],
    ['trail_length -1', 'issue.trailLength'],
    ['trail_length 1e100', 'issue.trailNumber'],
  ]
  for (const [suffix, issue] of invalid) assert.equal(parseCommand(start + suffix).issue?.key, issue, suffix)
  assert.equal(hidesTrailHead({ trail_head: false }), false)
  assert.equal(hidesTrailHead({ trail: 8, trail_head: false }), true)
})

test('open trail profiles override tube sides, twist and clip in block units with proportional UVs', () => {
  const model = preview('/pdraw draw dot at ~ ~ ~ look trail 8 trail_sides 6 trail_profile open -1,0:0,1:2,0 trail_twist 90 trail_length 3.5 trail_width 1 1 trail_head false')
  const trail: Trail = {
    point: { ...model.frame(0).points[0], position: [0, 0, 4] },
    history: [[0, 0, 4], [0, 0, 1], [0, 0, 0]], partial: 1, opacity: 1,
  }
  assert.deepEqual(trailPath(trail), [[0, 0, 4], [0, 0, 1], [0, 0, .5]])
  const segments = trailSegments(trail, 1, new Vector3(0, 0, 10), 20)
  assert.equal(segments.length, 4)
  const [first, , last] = segments
  assert.ok('edge' in first && 'edge' in last)
  assert.deepEqual(first.edge[0].position, [1, 0, 4])
  assert.ok(Math.abs(last.edge[1].position[0]) < 1e-9)
  assert.deepEqual(last.edge[1].position.slice(1), [1, .5])
  assert.deepEqual(first.across, [0, Math.sqrt(2) / (Math.sqrt(2) + Math.sqrt(5))])
  assert.equal(last.range[1], 0)
  const twistedStrip = { ...trail, point: { ...trail.point, look: { trail: 8, trail_twist: 90 } } }
  assert.deepEqual(trailSegments(twistedStrip, 1, new Vector3(0, 0, 10), 20),
    trailSegments(twistedStrip, 1, new Vector3(10, 0, 0), 20))
})

test('billboard trails skip repeated samples without changing age or retaining scratch vectors', () => {
  const trail: Trail = {
    point: { look: { trail: 4 }, color: [1, .5, 0, 1], scale: 1, position: [0, 0, 3] },
    history: [[0, 0, 4], [0, 0, 2], [0, 0, 2], [0, 0, 1]], partial: .5, opacity: .8,
  }
  const segments = trailSegments(trail, 1, new Vector3(5, 0, 3), 20)
  assert.equal(segments.length, 2)
  const [first, last] = segments
  assert.ok('edge' in first && 'edge' in last)
  assert.deepEqual(first.range, [1, .875])
  assert.deepEqual(last.range, [.625, .375])
  assert.deepEqual(first.from.position, [0, 1, 3])
  assert.deepEqual(first.edge[0].position, [0, -1, 3])
  assert.deepEqual(last.to.position, [0, .375, 1])
  assert.deepEqual(trail.history[0], [0, 0, 4])
  assert.deepEqual(trailSegments(trail, 1, new Vector3(5, 0, 3), 1), [first])
})

test('emitter trail edits apply to children, including head visibility and fading after expiry', () => {
  const model = preview(
    '/pdraw particle emitter waterfall at ~ ~ ~ sample count 1 move vec3(0,0,1) life 3 ' +
      'subemit count 1 life 4 speed 1 scale 1 look trail 5 trail_linger 2 burst',
    '/pdraw particle emitter edit waterfall look trail_profile closed -1,0:0,1:1,0 trail_head false',
  )
  const frame = model.frame(4.5)
  assert.equal(frame.count, 1)
  assert.ok(hidesTrailHead(frame.points[0].look))
  assert.equal(frame.trails?.at(-1)?.point.look.trail_profile?.closed, true)
  assert.equal(frame.trails?.at(-1)?.history.length, 3)
  const faded = model.frame(7.5)
  assert.equal(faded.count, 0)
  assert.equal(faded.trails?.length, 1)
  assert.equal(faded.trails?.[0].opacity, .75)
  assert.equal(model.frame(9).trails?.length ?? 0, 0)
})

test('trail emitters frame the path when motion starts after spawn', () => {
  const model = preview('/pdraw particle emitter twist at ~ ~1 ~ sample count 1 move vec3(0,0.4,0) life 24 ' +
    'look size 0.32 glow additive trail 24 trail_profile open -1,0:0,1:1,0 trail_twist 180 trail_length 6 ' +
    'trail_head false trail_width 0.25 1 trail_color #22AAFF00 aqua trail_linger 12 burst')
  const path = model.frame(20).trails?.[0]
  assert.ok(path)
  assert.ok(Math.max(...model.bounds.map(([, y]) => y)) >= path.point.position[1])
  assert.equal(model.frame(27).trails?.[0].opacity, .75)
})

test('child bursts preserve the game seed, speed, count, and lifetime when seeking', () => {
  const model = preview('/pdraw particle emitter spark life 2 subemit count 4 life 3 speed 1 scale 0.5 burst')
  assert.equal(model.frame(0).count, 1)
  assert.equal(model.frame(2).count, 4)
  const result = model.frame(3)
  assert.equal(result.points[0].scale, .5)
  assert.ok(result.points.every(point => Math.abs(Math.hypot(...point.position) - 1) < 1e-12))
  assert.equal(model.frame(5).count, 0)
  assert.deepEqual(model.frame(3), result)
})

test('named emitter selections edit born particles before stopping future births', () => {
  const model = preview(
    '/pdraw particle emitter spark sample count 4 rate 2 with group warm with state charge 2 with select "i==0" with change scale charge life 8 start',
    '/pdraw particle emitter apply group warm',
    '/pdraw particle emitter motion group warm set velocity vec3(0,charge,0) where "i==0"',
    '/pdraw particle emitter remove_selected spark where "i==1"',
    '/pdraw particle stop spark',
  )
  assert.equal(model.frame(0).count, 1)
  assert.equal(model.frame(0).points[0].scale, 2)
  assert.deepEqual(model.frame(1).points.map(point => point.position), [[0, 2, 0]])
  assert.deepEqual(model.frame(2).points.map(point => point.position), [[0, 4, 0]])
})

test('instanced replacement keeps unselected particles and starts fragments together', () => {
  const solid = '/pdraw particle emitter solid sample count 2 rate all max all window 0 until 1 with group body spawn {pos.x=i;} start'
  const fragments = '/pdraw particle emitter fragments sample count 2 rate all max all window 0 until 1 spawn {pos.x=10+i; velocity.x=1;}'
  const replace = ' start instanced replace group body where "i==0"'
  const model = preview(solid, fragments + replace)
  assert.deepEqual(model.frame(0).points.map(point => point.position[0]), [1, 10, 11])
  assert.deepEqual(model.frame(1).points.map(point => point.position[0]), [1, 11, 12])
  assert.deepEqual(preview(solid, fragments + replace + ' dryrun').frame(0).points.map(point => point.position[0]), [0, 1])
  assert.throws(() => preview(solid, fragments + ' filter "i>0"' + replace), { key: 'issue.option' })
  assert.throws(() => preview(fragments + replace), { key: 'issue.localName' })
  const stored = preview(solid, fragments, '/pdraw particle start fragments instanced replace group body where "i==0"')
  assert.deepEqual(stored.frame(0), model.frame(0))
})

test('replacement predicates must fit inactive emitter declarations in the target group', () => {
  const layout = 'sample count 2 rate all max all window 0 until 1'
  const group = 'v2_selector_scope'
  const solid = `pdraw particle emitter v2_selector_solid ${layout} with group ${group} with variable selection 1 start`
  const idle = `pdraw particle emitter v2_selector_idle ${layout} with group ${group}`
  const replacement = `start instanced replace group ${group} where "selection>0&&i==0"`
  const fragments = `pdraw particle emitter v2_selector_fragments ${layout}`
  const launch = `${fragments} ${replacement}`
  const missingSelection = { key: 'issue.replacementInput', args: { token: 'selection', name: 'v2_selector_idle' } }
  assert.throws(() => preview(solid, idle, launch), missingSelection)
  assert.throws(() => preview(solid, idle, launch + ' dryrun'), missingSelection)
  assert.throws(() => preview(solid, idle, fragments, 'pdraw particle start v2_selector_fragments ' + replacement.slice(6)), missingSelection)
  const model = preview(solid, idle, 'pdraw particle delete emitter v2_selector_idle', launch)
  assert.equal(model.frame(0).count, 3)
  assert.equal(model.frame(79).count, 3)
  assert.equal(model.frame(80).count, 0)
})

test('segment impulse affects only live local particles and preserves ordinary motion', () => {
  const source = '/pdraw particle emitter chunks at 10.0 0 0.0 sample count 5 rate all max all window 0 until 1 with group body ' +
    'with select false spawn {pos.x=i-1; pos.y=mod(floor(i/2),2)*0.5;} move {velocity=velocity*0.5;} start instanced'
  const impulse = '/pdraw particle emitter impulse group body segment 0 0 0 3 0 0 radius 1 inner 0 speed 2 0 radial 2'
  const model = preview(source, impulse)
  assert.deepEqual(model.frame(0).points.map(point => point.position),
    [[9, 0, 0], [10, 0, 0], [11, 0.5, 0], [12, 0.5, 0], [13, 0, 0]])
  assert.deepEqual(model.frame(1).points.map(point => point.position),
    [[9, 0, 0], [11, 0, 0], [11.5, 0.75, 0], [12.5, 0.75, 0], [13, 0, 0]])
  assert.deepEqual(model.frame(2).points.slice(1, 3).map(point => point.position), [[11.5, 0, 0], [11.75, 0.875, 0]])
  const degenerate = impulse.replace('group body', 'chunks').replace('0 0 0 3 0 0', '0 0 0 0 0 0')
  assert.deepEqual(preview(source, degenerate).frame(1), preview(source).frame(1))
  assert.throws(() => preview(source.replace('instanced', 'synced'), impulse), { key: 'issue.option' })
  assert.equal(parseCommand(impulse.replace('radius 1 inner 0', 'radius 1 inner 1')).issue?.key, 'issue.option')
  assert.equal(parseCommand(impulse.replace('speed 2 0', 'speed 128 1')).issue?.key, 'issue.range')
  assert.equal(parseCommand(impulse + ' dryrun').issue?.key, 'issue.unexpected')
})

test('segment impulse adds seeded velocity once and leaves later births alone', () => {
  const emitter = (name: string, from: number) =>
    `/pdraw particle emitter ${name} sample count 1 rate all max all window ${from} until ${from + 1} with group body ` +
    'spawn {velocity.x=0.25;} start'
  const impulse = '/pdraw particle emitter impulse group body segment 0 0 0 2 0 0 radius 1 inner 0.25 speed 1 1 radial 0'
  const model = preview(emitter('first', 0), emitter('later', 1), impulse)
  const velocity = 0.25 + 1 + mulberry(39)()
  assert.deepEqual(model.frame(1).points.map(point => point.position[0]), [velocity, 0])
  assert.deepEqual(model.frame(2).points.map(point => point.position[0]), [2 * velocity, 0.25])
  const beforeGroup = emitter('first', 0) + '\n/pdraw particle emitter impulse group '
  assert.ok(commandCompletion(beforeGroup, beforeGroup.length)?.options.some(option => option.label === 'body'))
})

test('explicit move and override position axes skip velocity integration while other axes and trails advance', () => {
  const declaration = '/pdraw particle emitter moving sample count 1 rate all max all window 0 until 1 ' +
    'look trail 6 spawn {velocity=vec3(2,4,-2); acceleration=vec3(0.5,1,0.25);}'
  const motion = '{pos.y=pos.y+velocity.y/4; velocity=velocity*0.5;}'
  const model = preview(declaration + ' move ' + motion + ' start')
  const overridden = preview(declaration + ' start', '/pdraw particle emitter motion moving ' + motion)
  assert.deepEqual(model.frame(1).points[0].position, [1.5, 1, -0.75])
  const frame = model.frame(2)
  assert.deepEqual(frame.points[0].position, [2.75, 1.75, -0.875])
  assert.deepEqual(frame.trails?.[0].history, [[2.75, 1.75, -0.875], [1.5, 1, -0.75], [0, 0, 0]])
  assert.deepEqual(overridden.frame(2), frame)
})

test('26.3 texture completions use official frame counts and timing rules', () => {
  assert.equal(vanillaTextureCounts.size, 115)
  assert.equal(textureCandidates('end_rod')[0].label, 'particle:minecraft:end_rod')
  const frames = textureCandidates('"particle:minecraft:end_rod#')
  assert.equal(frames.length, 8)
  assert.equal(frames.at(-1)?.apply, '"particle:minecraft:end_rod#7"')
  assert.equal(textureCandidates('particle:end_rod@')[2].apply, 'particle:minecraft:end_rod@20')
  assert.deepEqual(normalizeRef('particle:end_rod#0'), { id: 'minecraft:end_rod', kind: 'particle', frame: 0 })
  assert.equal(normalizeRef('particle:end_rod@121'), undefined)
  assert.equal(textureFrame(39, 40, 8), 6)
  assert.equal(textureFrame(40, 40, 8), 7)
  assert.equal(textureFrame(20, 40, 8, 20), 4)
  assert.equal(textureFrame(59, -1, 8), 7)
  assert.equal(textureFrame(60, -1, 8), 0)
})

test('the scene and texture browser crop the same atlas frame, including the last partial row', () => {
  const grid = { width: 16, height: 24, columns: 3, frames: 8 }
  assert.deepEqual(textureFrameRect(grid, 4), { x: 16, y: 24, width: 16, height: 24 })
  assert.deepEqual(textureFrameRect(grid, 999), { x: 16, y: 48, width: 16, height: 24 })
  assert.deepEqual(textureFrameRect(grid, -1), { x: 0, y: 0, width: 16, height: 24 })
})

test('image points use pixel centers and alpha, and OBJ points preserve deterministic area sampling', () => {
  const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 255, 255, 255, 255])
  const image = imageSample({ width: 2, height: 2, data }, { kind: 'image', asset: 'tiny.png',
    resource: false, spacing: 1, alpha: .6, plane: 'yz', stride: 1 })
  assert.deepEqual(Array.from(image), [[0, -.5, .5], [0, .5, -.5]])
  assert.deepEqual(image.metadata?.map(sample => sample.color), [[1, 0, 0, 1], [1, 1, 1, 1]])
  const mesh = readObj(strToU8('v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\nf -3/1 -2/2 -1/3\n'))
  const target = { kind: 'mesh', asset: 'triangle.obj', resource: false, count: 4, seed: 42 } as const
  const samples = meshSample(mesh, target)
  assert.deepEqual(meshSample(mesh, target), samples)
  assert.equal(samples.metadata?.[0].area, .125)
  assert.deepEqual(samples.metadata?.[0].normal, [0, 0, 1])
})
