import * as THREE from 'three'
import type { ParticleAssets, TextureSample } from '../assets/particle-assets.ts'
import { previewEmission } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import { MIN_PARTICLE_ALPHA, type Point, type Segment, type Trail } from './model.ts'
import { ParticleOrder } from './particle-order.ts'
import { trailSegments } from './trails.ts'
import { MAX_PARTICLES } from '../command/input.ts'
import { floatOffset, opaqueSample, particleDimensions, particleHeight, particleMaterials, particlePassMaterial, QUAD_TEXTURE_COUNT, type ParticlePass, type SceneDepthUniforms } from './sprites.ts'
import type { Transparency } from './transparency.ts'

const vertex = `
  uniform bool bloom;
  #ifdef PACKED_QUADS
    attribute vec3 centerFrom;
    attribute vec3 centerTo;
    attribute vec3 incomingFrom;
    attribute vec3 segmentDirection;
    attribute vec3 outgoingTo;
    attribute vec4 tintFrom;
    attribute vec4 tintTo;
    attribute vec3 effectsFrom;
    attribute vec3 effectsTo;
    attribute vec4 crop;
    attribute vec4 quad;

    vec3 unitVector(vec3 value) {
      float largest = max(max(abs(value.x), abs(value.y)), abs(value.z));
      return largest > 0.0 ? normalize(value / largest) : vec3(0.0);
    }
    vec3 crossSection(vec3 tangent, vec3 toCamera) {
      vec3 side = cross(tangent, toCamera);
      if (any(isnan(side)) || any(isinf(side))) side = cross(unitVector(tangent), unitVector(toCamera));
      if (all(equal(side, vec3(0.0)))) {
        side = abs(tangent.y) < abs(tangent.x)
          ? vec3(-tangent.z, 0.0, tangent.x)
          : vec3(0.0, tangent.z, -tangent.y);
      }
      return unitVector(side);
    }
    vec3 ribbonNormal(vec3 tangent, vec3 toCamera) {
      return dot(tangent, tangent) < 1e-8 ? vec3(0.0) : crossSection(tangent, toCamera);
    }
    vec3 ribbonOffset(vec3 center, vec3 incoming, vec3 outgoing, float width, bool additive) {
      if (additive) {
        vec3 tangent = 0.5 * incoming + 0.5 * outgoing;
        if (dot(tangent, tangent) < 2.5e-9) tangent = incoming;
        return crossSection(tangent, -center) * width;
      }
      vec3 a = ribbonNormal(incoming, -center);
      vec3 b = ribbonNormal(outgoing, -center);
      vec3 miter = a + b;
      if (dot(miter, miter) < 1e-8) return a * width;
      miter = normalize(miter);
      float projection = dot(a, a) * dot(b, b) > 0.0 ? dot(miter, b) : 1.0;
      return miter * (width / max(0.5, projection));
    }
  #else
    attribute vec4 tint;
    attribute vec3 effects;
    #ifdef QUAD_TEXTURES
      attribute vec2 quadSurface;
    #endif
  #endif
  #ifdef QUAD_TEXTURES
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
    #ifdef PACKED_QUADS
      bool right = gl_VertexID >= 2;
      bool bottom = (gl_VertexID & 1) != 0;
      bool billboard = quad.y >= 2.0;
      bool additive = mod(quad.y, 2.0) > 0.0;
      vec3 corner = billboard || !right ? centerFrom : centerTo;
      if (!billboard) {
        vec3 across = ribbonOffset(corner, right ? segmentDirection : incomingFrom, right ? outgoingTo : segmentDirection,
          right ? quad.w : quad.z, additive);
        corner = clamp(corner + (bottom ? -across : across), vec3(-3.402823466e38), vec3(3.402823466e38));
      }
      vec4 view = modelViewMatrix * vec4(corner, 1.0);
      if (billboard) view.xy += vec2(right ? quad.z : -quad.z, bottom ? -quad.w : quad.w);
      #ifdef QUAD_TEXTURES
        surface = vec2(quad.x, float(additive));
      #endif
      vec4 tint = right ? tintTo : tintFrom;
      vec3 effects = right ? effectsTo : effectsFrom;
      pUv = vec2(right ? crop.z : crop.x, bottom ? crop.w : crop.y);
    #else
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      #ifdef QUAD_TEXTURES
        surface = quadSurface;
      #endif
      pUv = uv;
    #endif
    gl_Position = projectionMatrix * view;
    pColor = vec4(tint.rgb * (bloom ? 1.0 : effects.z), tint.a);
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
type PackedQuads = {
  geometry: THREE.InstancedBufferGeometry
  data: THREE.InstancedInterleavedBuffer
  range: { start: number; count: number }
}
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
  private readonly textures = new Map<THREE.Texture, number>()
  private readonly samples: StrandSample[] = []
  private readonly dimensions: [number, number] = [0, 0]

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
    let sampled = 0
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
      if (!('edge' in segment)) {
        const a = segment.from.position, b = segment.to.position
        const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]
        if (dx * dx + dy * dy + dz * dz < 1e-8) return
      }
      if (segment.from.color[3] <= MIN_PARTICLE_ALPHA && segment.to.color[3] <= MIN_PARTICLE_ALPHA &&
        (!('edge' in segment) || segment.edge.every(point => point.color[3] <= MIN_PARTICLE_ALPHA))) return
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
      const emission = previewEmission(look) > 0 || previewEmission(segment.to.look) > 0 ||
        previewEmission(edge?.[0].look) > 0 || previewEmission(edge?.[1].look) > 0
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
      const sample = this.samples[sampled] ??= { segment, texture, emission, depth }
      sampled++
      sample.segment = segment
      sample.texture = texture
      sample.emission = emission
      sample.depth = depth
      previousGroup.samples.push(sample)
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
      const height = particleHeight(trail.point, texture.sizeFactor) * .5
      for (const segment of trailSegments(trail, height, camera, Infinity)) addSegment(segment, texture)
    }
    if (sampled * 2 < this.samples.length) this.samples.length = sampled
    const writer = (key: string, mode: QuadMode, mixed: boolean): WriteQuads => {
      let batchIndex = 0
      return (run, nextOrder) => {
        for (let start = 0; start < run.length;) {
          const first = run[start]
          const packed = !('segment' in first && 'edge' in first.segment)
          // An explicit edge stores individual positions and colors for all four corners.
          const limit = mixed && this.batchSize === MAX_PARTICLES ? MAX_PARTICLES * 8 : this.batchSize
          let end = Math.min(run.length, start + limit)
          for (let i = start + 1; i < end; i++) {
            const quad = run[i]
            if (packed === ('segment' in quad && 'edge' in quad.segment)) {
              end = i
              break
            }
          }
          const textures = mixed ? this.textures : undefined
          if (textures) {
            textures.clear()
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
          const batchKey = key + '/' + batchIndex++ + (packed ? '/instance' : '/edge')
          let batch = this.batches.get(batchKey)
          if (!batch || batch.capacity < end - start || Boolean(batch.packed) !== packed) {
            if (batch) this.dispose(batch)
            batch = makeBatch(mode, Math.min(limit, 2 ** Math.ceil(Math.log2(Math.max(8, end - start)))),
              this.transparency, mixed, packed, this.sceneDepth)
            this.batches.set(batchKey, batch)
            this.scene.add(batch.object)
          }
          batch.frame = this.frame
          batch.object.renderOrder = nextOrder()
          batch.emission = false
          // Keep shared cross-sections identical even when depth sorting splits a ribbon across draws.
          if (!packed && mode.additive && 'segment' in first) batch.object.position.fromArray(first.segment.from.position)
          else batch.object.position.copy(camera)
          if (batch.quadTextures && textures) {
            batch.quadTextures.value.fill(first.texture.image.texture)
            for (const [texture, slot] of textures) batch.quadTextures.value[slot] = texture
          }
          if (batch.packed) this.writeInstances(run, start, end, batch, batch.packed, textures)
          else {
            const vertices = writeEdges(run, start, end, batch, textures)
            batch.geometry.setDrawRange(0, vertices / 4 * 6)
            for (const attribute of batch.buffers) {
              const size = attribute instanceof THREE.InterleavedBuffer ? attribute.stride : attribute.itemSize
              attribute.clearUpdateRanges()
              attribute.addUpdateRange(0, vertices * size)
              attribute.needsUpdate = true
            }
          }
          start = end
        }
      }
    }
    let writeMixed: WriteQuads | undefined
    collectBillboards?.(mode => {
      if (shareSortedQuads(mode)) {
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

  private writeInstances(samples: QuadSample[], start: number, end: number, batch: StrandBatch, packed: PackedQuads,
    textures?: ReadonlyMap<THREE.Texture, number>) {
    const { data, geometry } = packed
    const values = data.array
    const origin = batch.object.position
    let count = 0
    const position = (at: number, [x, y, z]: Vec3) => {
      values[at] = floatOffset(x - origin.x)
      values[at + 1] = floatOffset(y - origin.y)
      values[at + 2] = floatOffset(z - origin.z)
    }
    const difference = (at: number, tip: Vec3, base: Vec3) => {
      values[at] = floatOffset(tip[0] - base[0])
      values[at + 1] = floatOffset(tip[1] - base[1])
      values[at + 2] = floatOffset(tip[2] - base[2])
    }
    const appearance = (point: Point, tint: number, effects: number) => {
      values[tint] = point.color[0]
      values[tint + 1] = point.color[1]
      values[tint + 2] = point.color[2]
      values[tint + 3] = point.color[3]
      values[effects] = previewEmission(point.look)
      values[effects + 1] = point.look.depth_fade ?? 0
      values[effects + 2] = point.look.glow ? 1 : .92
    }
    for (let index = start; index < end; index++) {
      const sample = samples[index]
      const { texture } = sample
      const [u0, v0, u1, v1] = texture.uv
      const at = count * data.stride
      values[at + 33] = textures?.get(texture.image.texture) ?? 0
      if ('point' in sample) {
        const { point } = sample
        const [width, height] = particleDimensions(point, texture.sizeFactor, this.dimensions)
        batch.emission ||= previewEmission(point.look) > 0
        position(at, point.position)
        appearance(point, at + 15, at + 23)
        appearance(point, at + 19, at + 26)
        values[at + 29] = u0
        values[at + 30] = v0
        values[at + 31] = u1
        values[at + 32] = v1
        values[at + 34] = 2 + Number(Boolean(point.look.additive))
        values[at + 35] = width * .5
        values[at + 36] = height * .5
      } else {
        const { segment } = sample
        if ('edge' in segment) throw new Error('Explicit ribbon edges require four independent corners.')
        batch.emission ||= sample.emission
        const { from, to } = segment
        const a = from.position, b = to.position
        position(at, a)
        position(at + 3, b)
        difference(at + 6, a, segment.before ?? a)
        difference(at + 9, b, a)
        difference(at + 12, segment.after ?? b, b)
        appearance(from, at + 15, at + 23)
        appearance(to, at + 19, at + 26)
        values[at + 29] = values[at + 31] = (u0 + u1) * .5
        values[at + 30] = v1
        values[at + 32] = v0
        values[at + 34] = Number(Boolean(from.look.additive))
        values[at + 35] = particleHeight(from, texture.sizeFactor) * .5
        values[at + 36] = particleHeight(to, texture.sizeFactor) * .5
      }
      count++
    }
    geometry.instanceCount = count
    data.clearUpdateRanges()
    packed.range.count = count * data.stride
    if (count) data.updateRanges.push(packed.range)
    data.needsUpdate = true
  }

}

function makeBatch({ image, opaque, sceneMaterial, through, additive }: QuadMode, capacity: number, transparency: Transparency,
  mixed: boolean, instanced: boolean, sceneDepth?: SceneDepthUniforms) {
  const packed = instanced ? makePackedQuads(capacity) : undefined
  const geometry = packed?.geometry ?? new THREE.BufferGeometry()
  const buffers: (THREE.BufferAttribute | THREE.InterleavedBuffer)[] = []
  const stride = 3 + 4 + 2 + 3 + 2
  const interleaved = mixed && !packed
    ? new THREE.InterleavedBuffer(new Float32Array(capacity * 4 * stride), stride).setUsage(THREE.DynamicDrawUsage) : undefined
  if (interleaved) buffers.push(interleaved)
  let offset = 0
  const attribute = (name: string, size: number) => {
    if (packed) return undefined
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
  const quads = packed ? 1 : capacity
  const indices = quads * 4 < 65536 ? new Uint16Array(quads * 6) : new Uint32Array(quads * 6)
  for (let segment = 0; segment < quads; segment++) {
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
  const surface = mixed ? attribute('quadSurface', 2) : undefined
  const quadTextures = mixed ? { value: Array<THREE.Texture>(QUAD_TEXTURE_COUNT).fill(image.texture) } : undefined
  const shader = packed ? '#define PACKED_QUADS\n' + vertex : vertex
  const shading = particleMaterials(image, shader, additive, opaque, through, transparency, sceneMaterial, sceneDepth, quadTextures)
  const object = new THREE.Mesh(geometry, shading.material)
  object.frustumCulled = false
  return { ...shading, object, geometry, position, tint, uv, effects, surface, buffers, quadTextures,
    capacity, through, sceneMaterial, additive, opaque, frame: 0, emission: false, packed }
}

function makePackedQuads(capacity: number): PackedQuads {
  const geometry = new THREE.InstancedBufferGeometry()
  const layout = {
    centerFrom: 3, centerTo: 3, incomingFrom: 3, segmentDirection: 3, outgoingTo: 3,
    tintFrom: 4, tintTo: 4, effectsFrom: 3, effectsTo: 3, crop: 4, quad: 4,
  }
  const stride = Object.values(layout).reduce((sum, size) => sum + size, 0)
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride).setUsage(THREE.DynamicDrawUsage)
  let offset = 0
  for (const [name, size] of Object.entries(layout)) {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(data, size, offset))
    offset += size
  }
  return { geometry, data, range: { start: 0, count: 0 } }
}

function writeEdges(samples: QuadSample[], start: number, end: number, batch: StrandBatch,
  textures?: ReadonlyMap<THREE.Texture, number>) {
  const origin = batch.object.position
  let i = 0
  let slot = 0, additive = false

  function corner(point: Point, u: number, v: number) {
    const [x, y, z] = point.position
    const color = point.color
    const light = point.look.glow ? 1 : .92
    batch.position!.setXYZ(i, floatOffset(x - origin.x), floatOffset(y - origin.y), floatOffset(z - origin.z))
    batch.tint!.setXYZW(i, ...color)
    batch.uv!.setXY(i, u, v)
    batch.surface?.setXY(i, slot, Number(additive))
    batch.effects!.setXYZ(i++, previewEmission(point.look), point.look.depth_fade ?? 0, light)
  }

  for (let index = start; index < end; index++) {
    const sample = samples[index]
    if (!('segment' in sample) || !('edge' in sample.segment)) throw new Error('Expected an explicit edge.')
    const { segment } = sample
    const { texture } = sample
    const [u0, v0, u1, v1] = texture.uv
    slot = textures?.get(texture.image.texture) ?? 0
    batch.emission ||= sample.emission
    const { from, to } = segment
    additive = Boolean(from.look.additive)
    const left = THREE.MathUtils.lerp(u0, u1, segment.range[0])
    const right = THREE.MathUtils.lerp(u0, u1, segment.range[1])
    const bottom = segment.across ? THREE.MathUtils.lerp(v0, v1, segment.across[0]) : v0
    const top = segment.across ? THREE.MathUtils.lerp(v0, v1, segment.across[1]) : v1
    const [edgeA, edgeB] = segment.edge
    corner(from, left, top)
    corner(edgeA, left, bottom)
    corner(to, right, top)
    corner(edgeB, right, bottom)
  }
  return i
}
