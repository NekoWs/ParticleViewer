import * as THREE from 'three'
import type { ParticleAssets, TextureSample } from '../assets/particle-assets.ts'
import type { Point, Segment, Trail } from './model.ts'
import { trailSegments } from './trails.ts'
import { particleDimensions, particleMaterials } from './sprites.ts'
import type { Transparency, TransparencyPass } from './transparency.ts'

const vertex = `
  attribute vec4 tint;
  attribute float power;
  varying vec4 pColor;
  varying vec2 pUv;
  varying float emission;
  varying float viewDepth;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    pColor = tint;
    pUv = uv;
    emission = power;
    viewDepth = -view.z;
  }
`

type Sample = { segment: Segment; texture: TextureSample }
type StrandBatch = ReturnType<typeof makeBatch>
const vector = (point: Point) => new THREE.Vector3(...point.position)

export class Strands {
  private batches = new Map<string, StrandBatch>()
  private frame = 0
  hasEmission = false
  hasTranslucency = false
  hasThroughBlocks = false

  private readonly scene: THREE.Scene
  private readonly assets: ParticleAssets
  private readonly transparency: Transparency
  private readonly batchSize: number

  constructor(scene: THREE.Scene, assets: ParticleAssets, transparency: Transparency, batchSize: number) {
    this.scene = scene
    this.assets = assets
    this.transparency = transparency
    this.batchSize = batchSize
  }

  write(segments: Segment[], trails: Trail[], camera: THREE.Vector3) {
    const groups = new Map<string, Sample[]>()
    this.frame++
    this.hasEmission = false
    this.hasTranslucency = false
    this.hasThroughBlocks = false

    const addSegment = (segment: Segment, trailTexture?: TextureSample) => {
      const { look, age, life } = segment.from
      if (look.light_only) return
      if (segment.from.color[3] <= 0 && segment.to.color[3] <= 0 &&
        (!('edge' in segment) || segment.edge.every(point => point.color[3] <= 0))) return
      const texture = trailTexture ?? this.assets.sample(look.texture, look.style, age ?? 0, life ?? -1, look.uv)
      const key = `${texture.image.texture.id}/${look.additive ? 1 : 0}${look.through_blocks ? 1 : 0}`
      let list = groups.get(key)
      if (!list) {
        list = []
        groups.set(key, list)
      }
      list.push({ segment, texture })
      this.hasEmission ||= (look.emission ?? 0) > 0
      this.hasTranslucency ||= !look.through_blocks && !look.additive
      this.hasThroughBlocks ||= Boolean(look.through_blocks)
    }
    for (const segment of segments) addSegment(segment)
    for (const trail of trails) {
      const { look, age, life } = trail.point
      if (look.light_only) continue
      const texture = this.assets.sample(look.texture, look.style, age ?? 0, life ?? -1, look.uv)
      const height = particleDimensions(trail.point, texture.sizeFactor)[1] * .5
      for (const segment of trailSegments(trail, height, camera, Infinity)) addSegment(segment, texture)
    }
    for (const [key, samples] of groups) {
      for (let start = 0; start < samples.length; start += this.batchSize) {
        const chunk = samples.slice(start, start + this.batchSize)
        const batchKey = key + '/' + start
        let batch = this.batches.get(batchKey)
        if (!batch || batch.capacity < chunk.length) {
          if (batch) this.dispose(batch)
          batch = makeBatch(chunk[0], Math.min(this.batchSize, 2 ** Math.ceil(Math.log2(Math.max(8, chunk.length)))), this.transparency)
          this.batches.set(batchKey, batch)
          this.scene.add(batch.object)
        }
        batch.frame = this.frame
        batch.emission = chunk.some(({ segment }) => (segment.from.look.emission ?? 0) > 0)
        batch.object.position.copy(vector(chunk[0].segment.from))
        const vertices = writeVertices(chunk, batch, camera)
        batch.geometry.setDrawRange(0, vertices)
        for (const attribute of [batch.position, batch.tint, batch.uv, batch.power]) {
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0, vertices * attribute.itemSize)
          attribute.needsUpdate = true
        }
      }
    }
    for (const [key, batch] of this.batches) {
      if (this.frame - batch.frame <= 90) continue
      this.dispose(batch)
      this.batches.delete(key)
    }
    this.draw('normal')
  }

  draw(pass: 'normal' | 'emission' | 'through' | 'hidden' | TransparencyPass) {
    for (const batch of this.batches.values()) {
      const material = pass === 'normal' ? batch.material : pass === 'emission' ? (batch.emission ? batch.emitter : undefined)
        : pass === 'through' ? (batch.through ? batch.material : undefined)
          : pass === 'hidden' || pass === 'transmittance' && batch.additive ? undefined : batch.oit?.[pass]
      batch.object.visible = batch.frame === this.frame && Boolean(material)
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

function makeBatch({ segment, texture }: Sample, capacity: number, transparency: Transparency) {
  const geometry = new THREE.BufferGeometry()
  const attribute = (size: number) => new THREE.BufferAttribute(new Float32Array(capacity * 6 * size), size).setUsage(THREE.DynamicDrawUsage)
  const position = attribute(3), tint = attribute(4), uv = attribute(2), power = attribute(1)
  geometry.setAttribute('position', position).setAttribute('tint', tint).setAttribute('uv', uv).setAttribute('power', power)
  const { look } = segment.from
  const through = Boolean(look.through_blocks)
  const shading = particleMaterials(texture.image.texture, vertex, Boolean(look.additive), false, through, transparency)
  const object = new THREE.Mesh(geometry, shading.material)
  object.frustumCulled = false
  object.renderOrder = through ? 4 : look.additive ? 3 : 2
  return { ...shading, object, geometry, position, tint, uv, power, capacity, through, additive: Boolean(look.additive), frame: 0, emission: false }
}

function writeVertices(samples: Sample[], batch: StrandBatch, camera: THREE.Vector3) {
  let i = 0
  for (const { segment, texture } of samples) {
    const { from, to } = segment
    const [u0, v0, u1, v1] = texture.uv
    let bottom = v0, top = v1
    const a = vector(from), b = vector(to)
    let left = (u0 + u1) * .5, right = left
    let corners: THREE.Vector3[]
    let colors: Point[]
    if ('edge' in segment) {
      corners = [a, vector(segment.edge[0]), b, vector(segment.edge[1])]
      colors = [from, segment.edge[0], to, segment.edge[1]]
      left = THREE.MathUtils.lerp(u0, u1, segment.range[0])
      right = THREE.MathUtils.lerp(u0, u1, segment.range[1])
      if (segment.across) {
        bottom = THREE.MathUtils.lerp(v0, v1, segment.across[0])
        top = THREE.MathUtils.lerp(v0, v1, segment.across[1])
      }
    } else {
      if (a.distanceToSquared(b) < 1e-8) continue
      const axisA = side(segment.before ? new THREE.Vector3(...segment.before) : a, a, b, camera)
        .multiplyScalar(particleDimensions(from, texture.sizeFactor)[1] * .5)
      const axisB = side(a, b, segment.after ? new THREE.Vector3(...segment.after) : b, camera)
        .multiplyScalar(particleDimensions(to, texture.sizeFactor)[1] * .5)
      corners = [a.clone().add(axisA), a.clone().sub(axisA), b.clone().add(axisB), b.clone().sub(axisB)]
      colors = [from, from, to, to]
    }
    for (const index of [0, 1, 2, 2, 1, 3]) {
      const { x, y, z } = corners[index]
      const [r, g, b, alpha] = colors[index].color
      const light = colors[index].look.glow ? 1 : .92
      batch.position.setXYZ(i, x - batch.object.position.x, y - batch.object.position.y, z - batch.object.position.z)
      batch.tint.setXYZW(i, r * light, g * light, b * light, alpha)
      batch.uv.setXY(i, index < 2 ? left : right, index % 2 === 0 ? top : bottom)
      batch.power.setX(i++, colors[index].look.emission ?? 0)
    }
  }
  return i
}

function side(before: THREE.Vector3, center: THREE.Vector3, after: THREE.Vector3, camera: THREE.Vector3) {
  const tangent = after.clone().sub(before)
  if (tangent.lengthSq() < 1e-8) tangent.copy(center).sub(before)
  const across = tangent.clone().cross(camera.clone().sub(center)).normalize()
  if (across.lengthSq() > 0) return across
  return tangent.cross(Math.abs(tangent.y) < Math.abs(tangent.x) ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize()
}
