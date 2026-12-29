import * as THREE from 'three'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import { previewEmission } from '../command/appearance.ts'
import { MIN_PARTICLE_ALPHA, type DensePoints, type Frame, type Point } from './model.ts'
import { floatOffset, particleDimensions, particleMaterials, particlePassMaterial, QUAD_TEXTURE_COUNT,
  type ParticlePass, type SceneDepthUniforms } from './sprites.ts'
import type { Transparency } from './transparency.ts'

const vertex = `
  uniform bool bloom;
  attribute vec3 center;
  attribute vec2 dimensions;
  attribute vec4 tint;
  attribute vec4 crop;
  attribute vec3 effects;
  flat varying vec2 surface;
  varying vec4 pColor;
  varying vec2 pUv;
  varying float emission;
  varying float viewDepth;
  #ifdef SAMPLE_SCENE_DEPTH
    varying vec4 depthClip;
    varying float fadeDistance;
  #endif
  void main() {
    bool right = gl_VertexID >= 2;
    bool bottom = (gl_VertexID & 1) != 0;
    vec4 view = modelViewMatrix * vec4(center, 1.0);
    view.xy += dimensions * vec2(right ? 0.5 : -0.5, bottom ? -0.5 : 0.5);
    gl_Position = projectionMatrix * view;
    viewDepth = -view.z;
    surface = vec2(effects.z, 1.0);
    pColor = vec4(tint.rgb * (bloom ? 1.0 : effects.y), tint.a);
    pUv = vec2(right ? crop.z : crop.x, bottom ? crop.w : crop.y);
    emission = effects.x;
    #ifdef SAMPLE_SCENE_DEPTH
      depthClip = gl_Position;
      fadeDistance = 0.0;
    #endif
  }
`

type DenseBatch = ReturnType<typeof makeBatch>
const stride = 16

export class DenseSprites {
  private readonly batches: DenseBatch[] = []
  private readonly slots = new Map<THREE.Texture, number>()
  private readonly dimensions: [number, number] = [0, 0]
  private readonly point: Point = { position: [0, 0, 0], color: [1, 1, 1, 1], look: {}, scale: 1 }
  private readonly scene: THREE.Scene
  private readonly assets: ParticleAssets
  private readonly transparency: Transparency
  private readonly sceneDepth: SceneDepthUniforms
  private readonly batchSize: number
  private active = 0
  hasEmission = false
  canSkipBloomDepth = false

  constructor(scene: THREE.Scene, assets: ParticleAssets, transparency: Transparency, sceneDepth: SceneDepthUniforms, batchSize: number) {
    this.scene = scene
    this.assets = assets
    this.transparency = transparency
    this.sceneDepth = sceneDepth
    this.batchSize = batchSize
  }

  /** Preserve the ordered alpha stream if a change in camera angle interleaves the channels. */
  canSubmit(frame: Frame, view: THREE.Matrix4) {
    this.canSkipBloomDepth = false
    if (!frame.densePoints?.length || !frame.regularPoints || frame.trails?.length || this.transparency.supported) return false
    const m = view.elements
    const depthAt = ([x, y, z]: Point['position']) => x * m[2] + y * m[6] + z * m[10] + m[14]
    let lastOver = -Infinity
    let firstRegularGlow = Infinity
    let overEmits = false
    for (const segment of frame.segments) {
      const { from, to } = segment
      if (!from.look.additive || from.look.through_blocks || to.look.through_blocks || from.look.depth_fade || to.look.depth_fade) return false
      if ('edge' in segment) {
        // An edge can carry its own material and light at each vertex.
        firstRegularGlow = -Infinity
        continue
      }
      if (previewEmission(from.look) <= 0 && previewEmission(to.look) <= 0) continue
      const texture = this.assets.sample(from.look.texture, from.look.style, from.age ?? 0, from.life ?? -1, from.look.uv)
      const radius = Math.max(particleDimensions(from, texture.sizeFactor, this.dimensions)[1],
        particleDimensions(to, texture.sizeFactor, this.dimensions)[1]) * .5
      firstRegularGlow = Math.min(firstRegularGlow, depthAt(from.position) - radius, depthAt(to.position) - radius)
    }
    for (const point of frame.regularPoints) {
      const { look, color, age, life } = point
      if (look.light_only || color[3] <= MIN_PARTICLE_ALPHA) continue
      if (look.through_blocks || look.depth_fade) return false
      if (look.additive && previewEmission(look) <= 0) continue
      const texture = this.assets.sample(look.texture, look.style, age ?? 0, life ?? -1, look.uv)
      const [width, height] = particleDimensions(point, texture.sizeFactor, this.dimensions)
      let extent = 0
      if (look.model) extent = Math.hypot(width, height, height) * .5
      else if (look.billboard === false && !look.spin && !look.align_velocity && !look.stretch &&
        point.yaw === undefined && point.pitch === undefined) extent = (Math.abs(m[2]) * width + Math.abs(m[6]) * height) * .5
      else if (look.billboard === false || point.yaw !== undefined || point.pitch !== undefined) extent = Math.hypot(width, height) * .5
      const depth = depthAt(point.position)
      if (look.additive) firstRegularGlow = Math.min(firstRegularGlow, depth - extent)
      else {
        overEmits ||= previewEmission(look) > 0
        lastOver = Math.max(lastOver, depth + extent)
      }
    }
    if (lastOver === -Infinity) return true
    for (const { origin, values, count } of frame.densePoints) {
      const base = origin[0] * m[2] + origin[1] * m[6] + origin[2] * m[10] + m[14]
      for (let i = 0; i < count * 8; i += 8) {
        if (values[i + 6] <= MIN_PARTICLE_ALPHA || values[i + 7] <= 0) continue
        const depth = base + values[i] * m[2] + values[i + 1] * m[6] + values[i + 2] * m[10]
        if (depth <= lastOver) return false
      }
    }
    this.canSkipBloomDepth = !overEmits && firstRegularGlow > lastOver
    return true
  }

  write(groups: readonly DensePoints[] | undefined, origin: THREE.Vector3) {
    this.active = 0
    this.hasEmission = false
    if (!groups?.length) return
    this.slots.clear()
    let remaining = groups.reduce((count, group) => count + group.count, 0)
    let batch: DenseBatch | undefined
    let count = 0
    for (const { values, count: points, look, age, life, origin: anchor } of groups) {
      const texture = this.assets.sample(look.texture, look.style, age, life, look.uv)
      const image = texture.image.texture
      const emission = previewEmission(look)
      this.point.look = look
      const dx = anchor[0] - origin.x, dy = anchor[1] - origin.y, dz = anchor[2] - origin.z
      for (let i = 0; i < points * 8; i += 8) {
        if (values[i + 6] <= MIN_PARTICLE_ALPHA || values[i + 7] <= 0) continue
        if (batch && (count === batch.capacity || (!this.slots.has(image) && this.slots.size === QUAD_TEXTURE_COUNT))) {
          this.finish(batch, count)
          batch = undefined
          this.slots.clear()
          count = 0
        }
        batch ??= this.batch(texture.image, origin, remaining)
        let slot = this.slots.get(image)
        if (slot === undefined) {
          slot = this.slots.size
          this.slots.set(image, slot)
          batch.textures.value[slot] = image
        }
        const out = batch.data.array
        const at = count++ * stride
        this.point.scale = values[i + 7]
        const [width, height] = particleDimensions(this.point, texture.sizeFactor, this.dimensions)
        out[at] = floatOffset(dx + values[i])
        out[at + 1] = floatOffset(dy + values[i + 1])
        out[at + 2] = floatOffset(dz + values[i + 2])
        out[at + 3] = width
        out[at + 4] = height
        out[at + 5] = values[i + 3]
        out[at + 6] = values[i + 4]
        out[at + 7] = values[i + 5]
        out[at + 8] = values[i + 6]
        out[at + 9] = texture.uv[0]
        out[at + 10] = texture.uv[1]
        out[at + 11] = texture.uv[2]
        out[at + 12] = texture.uv[3]
        out[at + 13] = emission
        out[at + 14] = look.glow ? 1 : .92
        out[at + 15] = slot
        batch.emission ||= emission > 0
        remaining--
      }
    }
    if (batch) this.finish(batch, count)
  }

  draw(pass: ParticlePass) {
    for (let i = 0; i < this.batches.length; i++) {
      const batch = this.batches[i]
      const material = i < this.active ? particlePassMaterial(batch, pass) : undefined
      batch.object.visible = Boolean(material)
      if (material) batch.object.material = material
    }
  }

  private batch(image: ReturnType<ParticleAssets['sample']>['image'], origin: THREE.Vector3, remaining: number) {
    const capacity = Math.min(this.batchSize, 2 ** Math.ceil(Math.log2(Math.max(1, remaining))))
    let batch = this.batches[this.active]
    if (!batch || batch.capacity < capacity) {
      if (batch) {
        this.scene.remove(batch.object)
        batch.geometry.dispose()
        batch.material.dispose()
        batch.emitter.dispose()
      }
      batch = makeBatch(image, capacity, this.transparency, this.sceneDepth)
      this.batches[this.active] = batch
      this.scene.add(batch.object)
    }
    batch.object.position.copy(origin)
    batch.object.renderOrder = 0x100000 + this.active++
    batch.textures.value.fill(image.texture)
    batch.emission = false
    return batch
  }

  private finish(batch: DenseBatch, count: number) {
    batch.geometry.instanceCount = count
    batch.data.clearUpdateRanges()
    batch.range.count = count * stride
    batch.data.updateRanges.push(batch.range)
    batch.data.needsUpdate = true
    this.hasEmission ||= batch.emission
  }
}

function makeBatch(image: ReturnType<ParticleAssets['sample']>['image'], capacity: number, transparency: Transparency,
  depth: SceneDepthUniforms) {
  const textures = { value: Array<THREE.Texture>(QUAD_TEXTURE_COUNT).fill(image.texture) }
  const materials = particleMaterials(image, vertex, true, false, false, transparency, false, depth, textures)
  const geometry = new THREE.InstancedBufferGeometry()
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride).setUsage(THREE.DynamicDrawUsage)
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  geometry.setAttribute('center', new THREE.InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('dimensions', new THREE.InterleavedBufferAttribute(data, 2, 3))
  geometry.setAttribute('tint', new THREE.InterleavedBufferAttribute(data, 4, 5))
  geometry.setAttribute('crop', new THREE.InterleavedBufferAttribute(data, 4, 9))
  geometry.setAttribute('effects', new THREE.InterleavedBufferAttribute(data, 3, 13))
  const object = new THREE.Mesh(geometry, materials.material)
  object.frustumCulled = false
  return { ...materials, capacity, textures, geometry, data, range: { start: 0, count: 0 }, object,
    additive: true, opaque: false, through: false, sceneMaterial: false, emission: false }
}
