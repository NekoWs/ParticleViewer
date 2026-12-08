import assert from 'node:assert/strict'
import test from 'node:test'
import { InstancedBufferGeometry, Mesh, PerspectiveCamera, Scene, Vector3, ZeroFactor } from 'three'
import { ParticleAssets } from '../src/assets/particle-assets.ts'
import { MAX_PARTICLES } from '../src/command/input.ts'
import type { Point } from '../src/preview/model.ts'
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
  const { material } = particleMaterials(image.texture, '', true, false, false, transparency)
  assert.equal(material.blendSrcAlpha, ZeroFactor)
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

test('strand batches retain a trail after a full set of strand segments', () => {
  const scene = new Scene()
  const strands = new Strands(scene, assets, transparency, batchSize)
  const next: Point = { ...point, position: [1, 0, -2] }
  const segments = Array.from({ length: MAX_PARTICLES }, () => ({ from: point, to: next }))
  strands.write(segments, [{ point: { ...next, look: { ...point.look, trail: 2 } },
    history: [next.position, point.position], partial: 1, opacity: 1 }], new Vector3())
  assert.deepEqual(scene.children.map(object => (object as Mesh).geometry.drawRange.count / 6),
    [2048, 2048, 2048, 2048, 1])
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
