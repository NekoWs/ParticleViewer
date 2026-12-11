import * as THREE from 'three'
import type { ParticleAssets, TextureSample } from '../assets/particle-assets.ts'
import type { Vec3 } from '../command/input.ts'
import type { Point, Segment, Trail } from './model.ts'
import { ParticleOrder } from './particle-order.ts'
import { RibbonMiter } from './ribbon-miter.ts'
import { trailSegments } from './trails.ts'
import { floatOffset, opaqueSample, particleDimensions, particleMaterials, particlePassMaterial, QUAD_TEXTURE_COUNT, type ParticlePass, type SceneDepthUniforms } from './sprites.ts'
import type { Transparency } from './transparency.ts'

const vertex = `
  uniform bool bloom;
  attribute vec4 tint;
  attribute vec3 effects;
  #ifdef QUAD_TEXTURES
    attribute vec2 billboardOffset;
    attribute vec2 quadSurface;
    flat varying vec2 surface;
  #endif
  varying vec4 pColor;
  varying vec2 pUv;
  varying float emission;
  varying float viewDepth;
  #ifdef SAMPLE_SCENE_DEPTH
    varying vec4 depthClip;
    varying float fadeDistance;
  #endif
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    #ifdef QUAD_TEXTURES
      view.xy += billboardOffset;
      surface = quadSurface;
    #endif
    gl_Position = projectionMatrix * view;
    pColor = vec4(tint.rgb * (bloom ? 1.0 : effects.z), tint.a);
    pUv = uv;
    emission = effects.x;
    viewDepth = -view.z;
    #ifdef SAMPLE_SCENE_DEPTH
      depthClip = gl_Position;
      fadeDistance = effects.y;
    #endif
  }
`

type StrandSample = { segment: Segment; texture: TextureSample; emission: boolean; depth: number }
type BillboardSample = { point: Point; texture: TextureSample; depth: number }
type QuadSample = StrandSample | BillboardSample
type StrandBatch = ReturnType<typeof makeBatch>
type QuadMode = { image: TextureSample['image']; opaque: boolean; sceneMaterial: boolean; through: boolean; additive: boolean }
type StrandGroup = QuadMode & { samples: StrandSample[] }
type WriteQuads = (run: QuadSample[], nextOrder: () => number) => void
export type BillboardBatch = (settings: QuadMode) => WriteQuads | undefined

function materialKey({ image, opaque, sceneMaterial, through, additive }: QuadMode) {
  return `${image.texture.id}/${Number(additive)}${Number(through)}${Number(sceneMaterial)}${Number(opaque)}`
}

const shareSortedQuads = ({ opaque, through, sceneMaterial }: QuadMode) => !opaque && !through && !sceneMaterial

export class Strands {
  private batches = new Map<string, StrandBatch>()
  private frame = 0
  hasEmission = false
  hasOpaque = false
  hasTranslucency = false
  hasThroughBlocks = false
  hasSceneMaterials = false

  private readonly scene: THREE.Scene
  private readonly assets: ParticleAssets
  private readonly transparency: Transparency
  private readonly batchSize: number
  private readonly sceneDepth?: SceneDepthUniforms

  constructor(scene: THREE.Scene, assets: ParticleAssets, transparency: Transparency, batchSize: number,
    sceneDepth?: SceneDepthUniforms) {
    this.scene = scene
    this.assets = assets
    this.transparency = transparency
    this.batchSize = batchSize
    this.sceneDepth = sceneDepth
  }

  write(segments: Segment[], trails: Trail[], camera: THREE.Vector3, order?: ParticleOrder, view?: THREE.Matrix4,
    collectBillboards?: (batch: BillboardBatch) => void) {
    const groups = new Map<string, StrandGroup>()
    const queue = order ?? new ParticleOrder()
    const matrix = view?.elements
    const depthAt = ([x, y, z]: Vec3) => matrix ? x * matrix[2] + y * matrix[6] + z * matrix[10] + matrix[14] : 0
    this.frame++
    this.hasEmission = false
    this.hasOpaque = false
    this.hasTranslucency = false
    this.hasThroughBlocks = false
    this.hasSceneMaterials = false

    let previousPoint: Point | undefined
    let previousTexture: TextureSample | undefined
    let previousGroup: StrandGroup | undefined
    const addSegment = (segment: Segment, trailTexture?: TextureSample) => {
      const { look, age, life } = segment.from
      if (look.light_only) return
      if (segment.from.color[3] <= 0 && segment.to.color[3] <= 0 &&
        (!('edge' in segment) || segment.edge.every(point => point.color[3] <= 0))) return
      let texture = trailTexture
      if (!texture) {
        if (previousPoint?.look !== look || previousPoint.age !== age || previousPoint.life !== life || !previousTexture) {
          previousTexture = this.assets.sample(look.texture, look.style, age ?? 0, life ?? -1, look.uv)
          previousPoint = segment.from
        }
        texture = previousTexture
      }
      const { image } = texture, additive = Boolean(look.additive), through = Boolean(look.through_blocks)
      const edge = 'edge' in segment ? segment.edge : undefined
      const emission = (look.emission ?? 0) > 0 || (segment.to.look.emission ?? 0) > 0 ||
        (edge?.[0].look.emission ?? 0) > 0 || (edge?.[1].look.emission ?? 0) > 0
      const sceneMaterial = !through && ((look.depth_fade ?? 0) > 0 || (segment.to.look.depth_fade ?? 0) > 0 ||
        (edge?.[0].look.depth_fade ?? 0) > 0 || (edge?.[1].look.depth_fade ?? 0) > 0)
      const opaque = !trailTexture && !through && !additive && !sceneMaterial &&
        !look.trail && segment.from.color[3] >= 1 && (edge !== undefined || segment.to.color[3] >= 1) && opaqueSample(texture)
      if (!previousGroup || previousGroup.image.texture !== image.texture || previousGroup.additive !== additive ||
        previousGroup.through !== through || previousGroup.sceneMaterial !== sceneMaterial || previousGroup.opaque !== opaque) {
        const mode = { image, opaque, sceneMaterial, through, additive }
        const key = materialKey(mode)
        let group = groups.get(key)
        if (!group) groups.set(key, group = { ...mode, samples: [] })
        previousGroup = group
      }
      const ends = depthAt(segment.from.position) + depthAt(segment.to.position)
      const depth = opaque ? 0 : edge ? (ends + depthAt(edge[0].position) + depthAt(edge[1].position)) * .25 : ends * .5
      previousGroup.samples.push({ segment, texture, emission, depth })
      this.hasEmission ||= emission
      this.hasOpaque ||= opaque
      this.hasTranslucency ||= !through && !additive && !sceneMaterial && !opaque
      this.hasThroughBlocks ||= through
      this.hasSceneMaterials ||= sceneMaterial
    }
    for (const segment of segments) addSegment(segment)
    for (const trail of trails) {
      const { look, age, life } = trail.point
      if (look.light_only) continue
      const texture = this.assets.sample(look.texture, look.style, age ?? 0, life ?? -1, look.uv)
      const height = particleDimensions(trail.point, texture.sizeFactor)[1] * .5
      for (const segment of trailSegments(trail, height, camera, Infinity)) addSegment(segment, texture)
    }
    const writer = (key: string, mode: QuadMode, mixed: boolean): WriteQuads => {
      let batchIndex = 0
      return (run, nextOrder) => {
        for (let start = 0; start < run.length;) {
          let end = Math.min(run.length, start + this.batchSize)
          const textures = mixed ? new Map<THREE.Texture, number>() : undefined
          if (textures) {
            for (let i = start; i < end; i++) {
              const image = run[i].texture.image.texture
              if (textures.has(image)) continue
              if (textures.size === QUAD_TEXTURE_COUNT) {
                end = i
                break
              }
              textures.set(image, textures.size)
            }
          }
          const batchKey = key + '/' + batchIndex++
          let batch = this.batches.get(batchKey)
          if (!batch || batch.capacity < end - start) {
            if (batch) this.dispose(batch)
            batch = makeBatch(mode, Math.min(this.batchSize, 2 ** Math.ceil(Math.log2(Math.max(8, end - start)))),
              this.transparency, mixed, this.sceneDepth)
            this.batches.set(batchKey, batch)
            this.scene.add(batch.object)
          }
          batch.frame = this.frame
          batch.object.renderOrder = nextOrder()
          batch.emission = false
          // Keep shared cross-sections identical even when depth sorting splits a ribbon across draws.
          const first = run[start]
          if (mode.additive && 'segment' in first) batch.object.position.fromArray(first.segment.from.position)
          else batch.object.position.copy(camera)
          if (batch.quadTextures && textures) {
            batch.quadTextures.value.fill(first.texture.image.texture)
            for (const [texture, slot] of textures) batch.quadTextures.value[slot] = texture
          }
          const vertices = writeVertices(run, start, end, batch, camera, textures)
          batch.geometry.setDrawRange(0, vertices / 4 * 6)
          for (const attribute of batch.buffers) {
            const size = attribute instanceof THREE.InterleavedBuffer ? attribute.stride : attribute.itemSize
            attribute.clearUpdateRanges()
            attribute.addUpdateRange(0, vertices * size)
            attribute.needsUpdate = true
          }
          start = end
        }
      }
    }
    let writeMixed: WriteQuads | undefined
    const hasSharedStrands = collectBillboards && [...groups.values()].some(shareSortedQuads)
    collectBillboards?.(mode => {
      if (hasSharedStrands && shareSortedQuads(mode)) {
        return writeMixed ??= writer('sorted-quads', { ...mode, additive: false }, true)
      }
    })
    for (const [key, group] of groups) {
      const write = (shareSortedQuads(group) ? writeMixed : undefined) ?? writer(key, group, false)
      if (group.opaque) write(group.samples, () => 1)
      else queue.add(group.samples, group.through, group.additive, write)
    }
    if (!order) {
      queue.flush()
      this.draw('normal')
    }
  }

  draw(pass: ParticlePass) {
    for (const [key, batch] of this.batches) {
      if (this.frame - batch.frame > 90) {
        this.dispose(batch)
        this.batches.delete(key)
        continue
      }
      const material = batch.frame === this.frame ? particlePassMaterial(batch, pass) : undefined
      batch.object.visible = Boolean(material)
      if (material) batch.object.material = material
    }
  }

  private dispose(batch: StrandBatch) {
    this.scene.remove(batch.object)
    batch.geometry.dispose()
    batch.material.dispose()
    batch.emitter.dispose()
    if (batch.oit) for (const material of Object.values(batch.oit)) material.dispose()
  }
}

function makeBatch({ image, opaque, sceneMaterial, through, additive }: QuadMode, capacity: number, transparency: Transparency,
  mixed: boolean, sceneDepth?: SceneDepthUniforms) {
  const geometry = new THREE.BufferGeometry()
  const buffers: (THREE.BufferAttribute | THREE.InterleavedBuffer)[] = []
  const stride = 3 + 4 + 2 + 3 + 2 + 2
  const interleaved = mixed ? new THREE.InterleavedBuffer(new Float32Array(capacity * 4 * stride), stride).setUsage(THREE.DynamicDrawUsage) : undefined
  if (interleaved) buffers.push(interleaved)
  let offset = 0
  const attribute = (name: string, size: number) => {
    if (interleaved) {
      const attribute = new THREE.InterleavedBufferAttribute(interleaved, size, offset)
      offset += size
      geometry.setAttribute(name, attribute)
      return attribute
    }
    const attribute = new THREE.BufferAttribute(new Float32Array(capacity * 4 * size), size).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    buffers.push(attribute)
    return attribute
  }
  const indices = capacity * 4 < 65536 ? new Uint16Array(capacity * 6) : new Uint32Array(capacity * 6)
  for (let segment = 0; segment < capacity; segment++) {
    const base = segment * 4
    const offset = segment * 6
    indices[offset] = base
    indices[offset + 1] = base + 1
    indices[offset + 2] = base + 2
    indices[offset + 3] = base + 2
    indices[offset + 4] = base + 1
    indices[offset + 5] = base + 3
  }
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  const position = attribute('position', 3), tint = attribute('tint', 4), uv = attribute('uv', 2), effects = attribute('effects', 3)
  const billboardOffset = mixed ? attribute('billboardOffset', 2) : undefined
  const surface = mixed ? attribute('quadSurface', 2) : undefined
  const quadTextures = mixed ? { value: Array<THREE.Texture>(QUAD_TEXTURE_COUNT).fill(image.texture) } : undefined
  const shading = particleMaterials(image, vertex, additive, opaque, through, transparency, sceneMaterial, sceneDepth, quadTextures)
  const object = new THREE.Mesh(geometry, shading.material)
  object.frustumCulled = false
  return { ...shading, object, geometry, position, tint, uv, effects, billboardOffset, surface, buffers, quadTextures,
    capacity, through, sceneMaterial, additive, opaque, frame: 0, emission: false }
}

function writeVertices(samples: QuadSample[], start: number, end: number, batch: StrandBatch, camera: THREE.Vector3,
  textures?: ReadonlyMap<THREE.Texture, number>) {
  const tangent = new THREE.Vector3(), across = new THREE.Vector3(), view = new THREE.Vector3()
  const miter = batch.additive ? undefined : new RibbonMiter()
  const origin = batch.object.position
  let i = 0
  let slot = 0, additive = false

  function corner(point: Point, x: number, y: number, z: number, u: number, v: number, dx = 0, dy = 0) {
    const color = point.color
    const light = point.look.glow ? 1 : .92
    batch.position.setXYZ(i, floatOffset(x - origin.x), floatOffset(y - origin.y), floatOffset(z - origin.z))
    batch.tint.setXYZW(i, ...color)
    batch.uv.setXY(i, u, v)
    batch.billboardOffset?.setXY(i, dx, dy)
    batch.surface?.setXY(i, slot, Number(additive))
    batch.effects.setXYZ(i++, point.look.emission ?? 0, point.look.depth_fade ?? 0, light)
  }

  function additiveEnd(point: Point, before: Vec3, after: Vec3, density: number, u: number, top: number, bottom: number) {
    const [x, y, z] = point.position
    tangent.set(after[0] - before[0], after[1] - before[1], after[2] - before[2])
    if (tangent.lengthSq() < 1e-8) tangent.set(x - before[0], y - before[1], z - before[2])
    across.crossVectors(tangent, view.set(camera.x - x, camera.y - y, camera.z - z)).normalize()
    if (!(across.lengthSq() > 0)) {
      const axis = Math.abs(tangent.y) < Math.abs(tangent.x) ? view.set(0, 1, 0) : view.set(1, 0, 0)
      across.crossVectors(tangent, axis).normalize()
    }
    across.multiplyScalar(particleDimensions(point, density)[1] * .5)
    corner(point, x + across.x, y + across.y, z + across.z, u, top)
    corner(point, x - across.x, y - across.y, z - across.z, u, bottom)
  }

  const miterEnd: typeof additiveEnd | undefined = miter && ((point, before, after, density, u, top, bottom) => {
    const [x, y, z] = point.position
    const offset = miter.offset(point.position, before, after, camera, particleDimensions(point, density)[1] * .5)
    corner(point, x + offset.x, y + offset.y, z + offset.z, u, top)
    corner(point, x - offset.x, y - offset.y, z - offset.z, u, bottom)
  })

  for (let index = start; index < end; index++) {
    const sample = samples[index]
    const { texture } = sample
    const [u0, v0, u1, v1] = texture.uv
    slot = textures?.get(texture.image.texture) ?? 0
    if ('point' in sample) {
      const { point } = sample
      additive = Boolean(point.look.additive)
      const [x, y, z] = point.position
      const [width, height] = particleDimensions(point, texture.sizeFactor)
      const w = width * .5, h = height * .5
      batch.emission ||= (point.look.emission ?? 0) > 0
      corner(point, x, y, z, u0, v0, -w, h)
      corner(point, x, y, z, u0, v1, -w, -h)
      corner(point, x, y, z, u1, v0, w, h)
      corner(point, x, y, z, u1, v1, w, -h)
      continue
    }
    const { segment } = sample
    batch.emission ||= sample.emission
    const { from, to } = segment
    additive = Boolean(from.look.additive)
    const a = from.position, b = to.position
    if ('edge' in segment) {
      const left = THREE.MathUtils.lerp(u0, u1, segment.range[0])
      const right = THREE.MathUtils.lerp(u0, u1, segment.range[1])
      const bottom = segment.across ? THREE.MathUtils.lerp(v0, v1, segment.across[0]) : v0
      const top = segment.across ? THREE.MathUtils.lerp(v0, v1, segment.across[1]) : v1
      const [edgeA, edgeB] = segment.edge
      corner(from, a[0], a[1], a[2], left, top)
      corner(edgeA, edgeA.position[0], edgeA.position[1], edgeA.position[2], left, bottom)
      corner(to, b[0], b[1], b[2], right, top)
      corner(edgeB, edgeB.position[0], edgeB.position[1], edgeB.position[2], right, bottom)
    } else {
      const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]
      if (dx * dx + dy * dy + dz * dz < 1e-8) continue
      const u = (u0 + u1) * .5
      const ribbonEnd = !additive && miterEnd ? miterEnd : additiveEnd
      ribbonEnd(from, segment.before ?? a, b, texture.sizeFactor, u, v1, v0)
      ribbonEnd(to, a, segment.after ?? b, texture.sizeFactor, u, v1, v0)
    }
  }
  return i
}
