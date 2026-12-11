import assert from 'node:assert/strict'
import test from 'node:test'
import { DepthTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Scene, ShaderMaterial, Vector3, ZeroFactor } from 'three'
import { DenseSprites } from '../src/preview/dense-sprites.ts'
import { ParticleAssets } from '../src/assets/particle-assets.ts'
import { TextureAlpha } from '../src/assets/texture-alpha.ts'
import { softDotHdTexture, textureCandidates } from '../src/assets/texture-reference.ts'
import { MAX_PARTICLES } from '../src/command/input.ts'
import type { Point } from '../src/preview/model.ts'
import { ParticleOrder } from '../src/preview/particle-order.ts'
import { particleMaterials, Sprites } from '../src/preview/sprites.ts'
import { Strands } from '../src/preview/strands.ts'
import type { Transparency } from '../src/preview/transparency.ts'

const assets = new ParticleAssets(() => {})
const transparency = { supported: false } as Transparency
const batchSize = 2048
const camera = new PerspectiveCamera()
const point: Point = { position: [0, 0, -2], color: [1, 1, 1, 1], look: { additive: true }, scale: 1 }

test('additive particle materials preserve framebuffer coverage', () => {
  const { image } = assets.sample(undefined, 'soft_dot', 0, 1)
  const { material, emitter } = particleMaterials(image, '', true, false, false, transparency)
  assert.equal(material.blendSrcAlpha, ZeroFactor)
  assert.equal(emitter.blendDst, OneFactor)
  assert.equal(particleMaterials(image, '', false, false, false, transparency).emitter.blendDst, OneMinusSrcAlphaFactor)
})

test('HD soft dot uses linear filtering and retains the size of the original', () => {
  const low = assets.sample(undefined, 'soft_dot', 0, 1)
  const high = assets.sample(softDotHdTexture, undefined, 0, 1)
  assert.equal(low.image.texture.magFilter, NearestFilter)
  assert.equal(high.image.texture.magFilter, LinearFilter)
  assert.equal(high.image.texture.minFilter, LinearFilter)
  assert.equal(high.image.width, 128)
  assert.equal(high.image.height, 128)
  assert.equal(high.image.alpha?.translucent, true)
  const { material } = particleMaterials(high.image, '', true, false, false, transparency)
  assert.equal(material.uniforms.alphaCutoff.value, .001)
  assert.equal(high.sizeFactor, low.sizeFactor)
  assert.equal(assets.sample(softDotHdTexture, undefined, 0, 1, [0, 0, 64, 64]).sizeFactor, .5)
  assert.ok(textureCandidates('particledrawing:builtin/soft_dot').some(({ label }) => label === softDotHdTexture))
})

test('depth fade separates scene materials from depth writers and through-block particles', () => {
  const scene = new Scene()
  const sceneDepth = { sceneDepth: { value: new DepthTexture() }, sceneDepthReady: { value: false } }
  const sprites = new Sprites(scene, assets, transparency, batchSize, sceneDepth)
  const solid = { ...point, look: {} }
  const faded = { ...point, look: { depth_fade: 2, emission: 1 } }
  const through = { ...point, look: { depth_fade: 2, through_blocks: true, emission: 1 } }
  sprites.write([solid, faded, through], camera)
  const visible = () => (scene.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]).filter(object => object.visible)

  assert.equal(sprites.hasSceneMaterials, true)
  sprites.draw('opaque')
  assert.equal(visible().length, 1)
  assert.equal(visible()[0].material.depthWrite, true)
  sprites.draw('scene-materials')
  assert.equal(visible().length, 1)
  assert.equal(visible()[0].material.depthWrite, false)
  assert.equal(visible()[0].geometry.getAttribute('effects').getW(0), 2)
  assert.equal(visible()[0].material.uniforms.sceneDepth, sceneDepth.sceneDepth)
  sprites.draw('emission')
  assert.deepEqual(visible().map(({ material }) => Boolean(material.uniforms.sceneDepth)), [true, true, false])

  sprites.write([through], camera)
  assert.equal(sprites.hasSceneMaterials, false)
  assert.equal(sprites.hasOpaque, false)
  sprites.draw('through')
  assert.equal(visible()[0].material.transparent, true)
  assert.equal(visible()[0].material.depthWrite, false)
})

test('sprite batches retain particles after the per-command limit and hide stale batches', () => {
  const scene = new Scene()
  const sprites = new Sprites(scene, assets, transparency, batchSize)
  const visibleCounts = () => scene.children.filter(object => object.visible)
    .map(object => (object as Mesh<InstancedBufferGeometry>).geometry.instanceCount)
  const points = Array.from({ length: MAX_PARTICLES + 1 }, () => point)
  sprites.write(points, camera)
  assert.deepEqual(visibleCounts(), [2048, 2048, 2048, 2048, 1])

  const invisible: Point = { ...point, color: [1, 1, 1, 0] }
  sprites.write([...points.slice(1).fill(invisible), point], camera)
  assert.deepEqual(visibleCounts(), [1])
})

test('shared billboard appearance uploads once and restores individual attributes when the frame varies', () => {
  const scene = new Scene()
  const fixture = new ParticleAssets(() => {})
  const sample = fixture.sample.bind(fixture)
  let calls = 0
  fixture.sample = (...args) => { calls++; return sample(...args) }
  const sprites = new Sprites(scene, fixture, transparency, batchSize)
  const points = Array.from({ length: 60 }, (_, i): Point => ({ ...point, position: [i, 0, -2], age: 1, life: 20 }))
  const geometry = () => (scene.children[0] as Mesh<InstancedBufferGeometry>).geometry
  sprites.write(points, camera)
  const tint = geometry().getAttribute('tint') as InstancedBufferAttribute
  const center = geometry().getAttribute('center') as InstancedBufferAttribute
  const { version } = tint
  assert.equal(calls, 1)
  assert.equal(tint.count, 1)
  assert.ok(tint.meshPerAttribute >= points.length)

  points[17].position[1] = 2
  sprites.write(points, camera)
  assert.equal(calls, 2)
  assert.equal(tint.version, version)
  assert.equal(center.version, 2)
  assert.equal(center.getY(17), 2)

  points[17].color = [0, 0, 1, 1]
  sprites.write(points, camera)
  const variedTint = geometry().getAttribute('tint') as InstancedBufferAttribute
  assert.equal(variedTint.meshPerAttribute, 1)
  assert.equal(variedTint.getX(17), 0)
  assert.equal(variedTint.getX(18), 1)
})

test('mobile depth writes only cutouts with nearest filters and fully opaque surviving fragments', () => {
  const fixture = new ParticleAssets(() => {})
  const white = fixture.sample(undefined, undefined, 0, 1)
  const texture = white.image.texture.clone()
  const rgba = Uint8Array.of(255, 255, 255, 255, 255, 255, 255, 0)
  const image = { ...white.image, width: 2, texture, alpha: new TextureAlpha(rgba, 2, 1) }
  fixture.sample = () => ({ ...white, image })
  const desktop = new Sprites(new Scene(), fixture, transparency, batchSize)
  const mobile = new Sprites(new Scene(), fixture, transparency, batchSize, undefined, true)
  const solid = { ...point, look: {} }
  desktop.write([solid], camera)
  mobile.write([solid], camera)
  assert.equal(desktop.hasTranslucency, true)
  assert.equal(mobile.hasTranslucency, false)
  assert.equal(mobile.hasOpaque, true)

  mobile.write([{ ...solid, color: [1, 1, 1, .5] }], camera)
  assert.equal(mobile.hasTranslucency, true)
  texture.magFilter = LinearFilter
  mobile.write([solid], camera)
  assert.equal(mobile.hasTranslucency, true)
  texture.magFilter = NearestFilter
  rgba[7] = 128
  image.alpha = new TextureAlpha(rgba, 2, 1)
  mobile.write([solid], camera)
  assert.equal(mobile.hasTranslucency, true)
})

test('cube UV grids share the parent material batch and carry the seed index into each instance', () => {
  const scene = new Scene()
  const sprites = new Sprites(scene, assets, transparency, batchSize)
  const parent = { ...point, look: { model: 'particledrawing:builtin/cube' } }
  const chip: Point = { ...parent, look: { ...parent.look, uv_grid: [2, 3, 4] }, uvGridIndex: 19 }
  sprites.write([parent, chip], camera)
  assert.equal(scene.children.length, 1)
  const mesh = scene.children[0] as Mesh<InstancedBufferGeometry>
  assert.deepEqual([...mesh.geometry.getAttribute('uvGrid').array].slice(0, 8), [0, 0, 0, 0, 2, 3, 4, 19])
})

test('translucent model faces share draws in depth order, including stable ties and batch boundaries', () => {
  for (const [model, faces, corners] of [['cube', 6, 6], ['octahedron', 8, 3]] as const) {
    const scene = new Scene()
    const sprites = new Sprites(scene, assets, transparency, 11)
    const look = { model: 'particledrawing:builtin/' + model }
    const points = Array.from({ length: 5 }, (_, i): Point =>
      ({ ...point, look, color: [i / 4, 1, 1, .6], uvGridIndex: i }))
    sprites.write(points, camera)
    const meshes = scene.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]
    assert.equal(meshes.length, Math.ceil(points.length * faces / 11))
    const actual = meshes.flatMap(({ geometry, material }) => {
      assert.equal(geometry.drawRange.count, corners)
      assert.equal(material.uniforms.facePositions.value.length, faces * corners * 3)
      return Array.from({ length: geometry.instanceCount }, (_, i) => {
        const id = geometry.getAttribute('tint').getX(i) * 4
        if (model === 'cube') assert.equal(geometry.getAttribute('uvGrid').getW(i), id)
        return [geometry.getAttribute('faceIndex').getX(i), id]
      })
    })
    const z = (face: number) => {
      const position = meshes[0].material.uniforms.facePositions.value
      let depth = 0
      for (let i = 0; i < corners; i++) depth += position[(face * corners + i) * 3 + 2]
      return depth
    }
    const order = Array.from({ length: faces }, (_, i) => i).sort((a, b) => z(a) - z(b))
    assert.deepEqual(actual, order.flatMap(face => points.map((_, i) => [face, i])))
  }
})

test('opaque atlas crops and cube fragment faces write depth despite transparent neighbors', () => {
  const scene = new Scene()
  const fixture = new ParticleAssets(() => {})
  const white = fixture.sample(undefined, undefined, 0, 1)
  const rgba = new Uint8Array(3 * 3 * 4)
  rgba[4 * 4 + 3] = 255
  const alpha = new TextureAlpha(rgba, 3, 3)
  const image = { ...white.image, width: 3, height: 3, alpha }
  fixture.sample = (_name, _style, age) => ({ ...white, image,
    uv: age === 1 ? [1 / 3, 1 / 3, 2 / 3, 2 / 3] : white.uv })

  const sprites = new Sprites(scene, fixture, transparency, batchSize)
  const crop: Point = { ...point, age: 1, look: {} }
  const chip: Point = { ...point, uvGridIndex: 13, look: { model: 'particledrawing:builtin/cube', uv_grid: [3, 3, 3] } }
  sprites.write([crop, { ...crop, color: [1, 1, 1, .5] }, chip, { ...chip, uvGridIndex: 0 }], camera)
  assert.equal(sprites.hasOpaque, true)
  assert.equal(sprites.hasTranslucency, true)
  sprites.draw('opaque')
  const opaque = (scene.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]).filter(mesh => mesh.visible)
  assert.deepEqual(opaque.map(mesh => mesh.geometry.instanceCount), [1, 1])
  assert.ok(opaque.every(mesh => mesh.material.depthWrite))
})

test('alpha checks account for filter footprint, reversed UVs and clamped edges', () => {
  const rgba = new Uint8Array(40 * 2 * 4).fill(255)
  rgba[31 * 4 + 3] = 254
  rgba[(40 + 39) * 4 + 3] = 0
  const alpha = new TextureAlpha(rgba, 40, 2)
  assert.equal(alpha.covers([32 / 40, 0, 1, .5], false), true)
  assert.equal(alpha.covers([32 / 40, 0, 1, .5], true), false)
  assert.equal(alpha.covers([1, .5, 32 / 40, 0], false), true)
  assert.equal(alpha.covers([-1, -1, 31 / 40, .5], false), true)
  assert.equal(alpha.covers([31 / 40, .25, 31 / 40, .25], false), false)
  assert.equal(alpha.covers([1, 1, 2, 2], false), false)
  assert.equal(alpha.covers([0, 0, 1, 1], false), false)
})

test('strand batches retain a trail after a full set of strand segments', () => {
  const scene = new Scene()
  const strands = new Strands(scene, assets, transparency, batchSize)
  const next: Point = { ...point, position: [1, 0, -2] }
  const segments = Array.from({ length: MAX_PARTICLES }, () => ({ from: point, to: next }))
  strands.write(segments, [{ point: { ...next, look: { ...point.look, trail: 2 } },
    history: [next.position, point.position], partial: 1, opacity: 1 }], new Vector3())
  assert.deepEqual(scene.children.map(object => quadCount((object as Mesh).geometry)),
    [2048, 2048, 2048, 2048, 1])
})

test('sorted billboards and ribbons share texture slots and retain draw order across batches', () => {
  const scene = new Scene()
  const fixture = new ParticleAssets(() => {})
  const white = fixture.sample(undefined, undefined, 0, 1)
  const textures = new Map<string, typeof white>()
  fixture.sample = (name, _style, age) => {
    const key = name ?? 'white'
    let sample = textures.get(key)
    if (!sample) {
      sample = { ...white, image: { ...white.image, texture: white.image.texture.clone() } }
      textures.set(key, sample)
    }
    return age === 1 ? { ...sample, uv: [.125, .25, .625, .75] } : sample
  }
  const sprites = new Sprites(scene, fixture, transparency, batchSize)
  const strands = new Strands(scene, fixture, transparency, batchSize)
  const order = new ParticleOrder()
  const at = (depth: number, texture: string, color: number, additive = false): Point => ({
    position: [0, 0, depth], age: 1, color: [color, 1, 1, .5], scale: 1, look: { texture, additive, size: [2, 1] },
  })
  const boards = [at(-3, 'a', .7), at(-6, 'a', .1), at(-4, 'c', .3, true), at(-2, 'e', .9)]
  const ribbon = (from: Point) => ({ from, to: { ...from, position: [1, 0, from.position[2]] } as Point })
  const segments = [ribbon(at(-3, 'd', .8)), ribbon(at(-5, 'b', .2, true))]
  strands.write(segments, [], camera.position, order, camera.matrixWorldInverse,
    batch => sprites.write(boards, camera, order, batch))
  order.flush()
  strands.draw('normal')
  sprites.draw('normal')

  const meshes = (scene.children as Mesh[]).sort((a, b) => a.renderOrder - b.renderOrder)
  assert.deepEqual(meshes.map(mesh => (mesh.geometry as InstancedBufferGeometry).instanceCount), [5, 1])
  const geometry = meshes[0].geometry
  const tint = geometry.getAttribute('tintFrom'), surface = geometry.getAttribute('quad')
  assert.deepEqual([0, 1, 2, 3, 4].map(i => Math.round(tint.getX(i) * 10)), [1, 2, 3, 7, 8])
  assert.deepEqual([0, 1, 2, 3, 4].map(i => [surface.getX(i), surface.getY(i)]), [[0, 2], [1, 1], [2, 3], [0, 2], [3, 0]])
  const crop = geometry.getAttribute('crop')
  assert.deepEqual([crop.getX(0), crop.getY(0), crop.getZ(0), crop.getW(0)], [.125, .25, .625, .75])
})

test('radix depth order preserves near-coincident layers, stable ties and the through-block pass', () => {
  const order = new ParticleOrder()
  const near = 56 + 2 ** -35
  assert.equal(Math.fround(near), Math.fround(56))
  const actual: string[] = []
  const collect = (samples: { depth: number; id: string }[]) => actual.push(...samples.map(sample => sample.id))
  order.add([{ depth: -56, id: 'near' }, { depth: 0, id: 'zero-a' }, { depth: -near, id: 'far-a' }], false, false, collect)
  order.add([{ depth: -near, id: 'far-b' }, { depth: -0, id: 'zero-b' }, { depth: Infinity, id: 'infinite' }], false, false, collect)
  order.add([{ depth: -Infinity, id: 'through' }], true, false, collect)
  order.flush()
  order.flush()
  assert.deepEqual(actual, ['far-a', 'far-b', 'near', 'zero-a', 'zero-b', 'infinite', 'through'])
})

test('a single draw preserves full depth precision in small and large Float32 collisions', () => {
  const order = new ParticleOrder()
  for (const count of [1, 2, 4, 16, 17, 64]) {
    const samples = Array.from({ length: count }, (_, i) => ({ id: i, depth: -100 - (i % 6) * 1e-10 }))
    const expected = samples.slice().sort((a, b) => a.depth - b.depth)
    for (const input of [samples, expected]) {
      const actual: typeof input = []
      order.add(input, false, false, run => actual.push(...run))
      order.flush()
      assert.deepEqual(actual, expected)
    }
  }
})

test('the additive suffix bypasses sorting only if it clears the complete Over range', () => {
  const order = new ParticleOrder()
  const actual: string[][] = []
  const collect = (samples: { depth: number; id: string }[]) => actual.push(samples.map(sample => sample.id))
  const front = [{ depth: -1, id: 'add-near' }, { depth: -2, id: 'add-far' }]
  order.add(front, false, true, collect)
  order.add([{ depth: -4, id: 'over-near' }, { depth: -5, id: 'over-far' }], false, false, collect)
  order.flush()
  assert.deepEqual(actual.pop(), ['over-far', 'over-near', 'add-near', 'add-far'])
  order.add(front, false, true, collect)
  order.add([{ depth: -1.5, id: 'over' }], false, false, collect)
  order.flush()
  assert.deepEqual(actual.pop(), ['add-far', 'over', 'add-near'])
})

test('dense additive sprites share a single instance draw and retain the camera-overlap fallback', () => {
  const scene = new Scene()
  const depth = { sceneDepth: { value: new DepthTexture(1, 1) }, sceneDepthReady: { value: false } }
  const sprites = new DenseSprites(scene, assets, transparency, depth, 16)
  const group = { values: new Float32Array([0, 0, -1, 1, 0, 0, .8, 1]), count: 1, look: { additive: true, emission: .2 },
    age: 1, life: 20, origin: [0, 0, 0] as [number, number, number] }
  const behind: Point = { ...point, position: [0, 0, -2], look: { billboard: false, size: [2, 2] } }
  const frame = { get points(): Point[] { throw new Error('Avoid materializing packed points.') },
    regularPoints: [behind], densePoints: [group, group], segments: [], count: 3 }
  assert.ok(sprites.canSubmit(frame, camera.matrixWorldInverse))
  assert.ok(sprites.canSkipBloomDepth)
  sprites.write(frame.densePoints, camera.position)
  assert.equal(scene.children.length, 1)
  assert.equal((scene.children[0] as Mesh<InstancedBufferGeometry>).geometry.instanceCount, 2)
  assert.ok(sprites.hasEmission)
  assert.equal(sprites.canSubmit(frame, camera.matrixWorldInverse.clone().makeRotationY(Math.PI)), false)
  assert.equal(sprites.canSkipBloomDepth, false)

  const ribbonFrom: Point = { ...point, position: [0, 0, -2.1], look: { additive: true, emission: 1 } }
  const ribbonTo: Point = { ...ribbonFrom, position: [1, 0, -1] }
  assert.ok(sprites.canSubmit({ regularPoints: frame.regularPoints, densePoints: frame.densePoints,
    points: [], count: 5, segments: [{ from: ribbonFrom, to: ribbonTo }] }, camera.matrixWorldInverse))
  assert.equal(sprites.canSkipBloomDepth, false)
})

function quadCount(geometry: Mesh['geometry']) {
  return geometry instanceof InstancedBufferGeometry ? geometry.instanceCount : geometry.drawRange.count / 6
}

test('standard centerline strands write depth only when both ends and the texture crop are opaque', () => {
  const scene = new Scene()
  const fixture = new ParticleAssets(() => {})
  const white = fixture.sample(undefined, undefined, 0, 1)
  const rgba = new Uint8Array(3 * 4).fill(255)
  rgba[3] = 0
  const image = { ...white.image, width: 3, alpha: new TextureAlpha(rgba, 3, 1) }
  fixture.sample = (_name, _style, age) => ({ ...white, image,
    uv: age === 1 ? [1 / 3, 0, 2 / 3, 1] : white.uv })

  const strands = new Strands(scene, fixture, transparency, batchSize)
  const from: Point = { ...point, look: {}, age: 1 }
  const to: Point = { ...from, position: [1, 0, -2] }
  const faded: Point = { ...to, color: [1, 1, 1, .5] }
  const edge: [Point, Point] = [{ ...from, position: [0, 1, -2] }, { ...to, position: [1, 1, -2] }]
  strands.write([
    { from, to },
    { from, to, edge, range: [0, 1] },
    { from: { ...from, age: 0 }, to },
    { from, to: faded },
    { from: { ...from, color: faded.color }, to },
    { from, to, edge: [edge[0], { ...edge[1], color: faded.color }], range: [0, 1] },
    { from: { ...from, look: { depth_fade: 1 } }, to },
    { from: { ...from, look: { through_blocks: true } }, to },
  ], [], new Vector3())
  assert.equal(strands.hasOpaque, true)
  assert.equal(strands.hasTranslucency, true)
  const visible = () => (scene.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]).filter(mesh => mesh.visible)
  strands.draw('opaque')
  assert.equal(visible().reduce((total, mesh) => total + quadCount(mesh.geometry), 0), 3)
  assert.ok(visible().every(mesh => mesh.material.depthWrite))
  strands.draw('scene-materials')
  assert.equal(visible().length, 1)
  assert.equal(visible()[0].material.depthWrite, false)
  strands.draw('through')
  assert.equal(visible().length, 1)
  assert.equal(visible()[0].material.depthTest, false)

  for (const segment of [{ from, to: faded }, { from: { ...from, color: faded.color }, to }]) {
    strands.write([segment], [], new Vector3())
    strands.draw('opaque')
    assert.equal(strands.hasOpaque, false)
    assert.equal(visible().length, 0)
  }
})

test('centerline ribbon instances upload endpoints and cut-neighbor directions', () => {
  const scene = new Scene()
  const strands = new Strands(scene, assets, transparency, batchSize)
  const from: Point = { ...point, position: [1, 2, 3] }
  const to: Point = { ...point, position: [3, 2, 2] }
  strands.write([{ from, to, before: [0, 2, 3], after: [4, 2, 2] }], [], new Vector3(10, 3, 3))
  const geometry = (scene.children[0] as Mesh<InstancedBufferGeometry>).geometry
  const values = (name: string) => {
    const attribute = geometry.getAttribute(name)
    return [attribute.getX(0), attribute.getY(0), attribute.getZ(0)]
  }
  assert.equal(geometry.instanceCount, 1)
  assert.deepEqual(values('centerFrom'), [-9, -1, 0])
  assert.deepEqual(values('centerTo'), [-7, -1, -1])
  assert.deepEqual(values('incomingFrom'), [1, 0, 0])
  assert.deepEqual(values('outgoingTo'), [1, 0, 0])
})

test('indexed strand quads preserve corner positions, UVs and triangle winding after a degenerate segment', () => {
  const scene = new Scene()
  const strands = new Strands(scene, assets, transparency, batchSize)
  const at = (x: number, y: number): Point => ({ ...point, position: [x, y, -2] })
  const from = at(3, 2), to = at(5, 2)
  strands.write([{ from, to: from }, { from, to, edge: [at(3, 1), at(5, 1)],
    range: [.25, .75], across: [.125, .875] }], [], new Vector3())
  const { geometry } = scene.children[0] as Mesh
  assert.equal(geometry.drawRange.count, 6)
  assert.deepEqual(Array.from(geometry.index!.array.slice(0, 6)), [0, 1, 2, 2, 1, 3])
  assert.deepEqual(Array.from(geometry.getAttribute('position').array.slice(0, 12)), [0, 0, 0, 0, -1, 0, 2, 0, 0, 2, -1, 0])
  assert.deepEqual(Array.from(geometry.getAttribute('uv').array.slice(0, 8)), [.25, .875, .25, .125, .75, .875, .75, .125])
})
