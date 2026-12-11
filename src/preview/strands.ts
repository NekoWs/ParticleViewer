import * as THREE from 'three'
import type { ParticleAssets, TextureSample } from '../assets/particle-assets.ts'
import type { Vec3 } from '../command/input.ts'
import type { Point, Segment, Trail } from './model.ts'
import { ParticleOrder } from './particle-order.ts'
import { RibbonMiter } from './ribbon-miter.ts'
import { trailSegments } from './trails.ts'
import { floatOffset, opaqueSample, particleDimensions, particleMaterials, particlePassMaterial, type ParticlePass, type SceneDepthUniforms } from './sprites.ts'
import type { Transparency } from './transparency.ts'

const vertex = `
  uniform bool bloom;
  attribute vec4 tint;
  attribute vec3 effects;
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

type Sample = { segment: Segment; texture: TextureSample; emission: boolean; depth: number }
type StrandBatch = ReturnType<typeof makeBatch>
type StrandGroup = { opaque: boolean; sceneMaterial: boolean; through: boolean; additive: boolean; samples: Sample[] }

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

  write(segments: Segment[], trails: Trail[], camera: THREE.Vector3, order?: ParticleOrder, view?: THREE.Matrix4) {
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
    let previousGroup: (StrandGroup & { image: THREE.Texture }) | undefined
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
      const image = texture.image.texture, additive = Boolean(look.additive), through = Boolean(look.through_blocks)
      const edge = 'edge' in segment ? segment.edge : undefined
      const emission = (look.emission ?? 0) > 0 || (segment.to.look.emission ?? 0) > 0 ||
        (edge?.[0].look.emission ?? 0) > 0 || (edge?.[1].look.emission ?? 0) > 0
      const sceneMaterial = !through && ((look.depth_fade ?? 0) > 0 || (segment.to.look.depth_fade ?? 0) > 0 ||
        (edge?.[0].look.depth_fade ?? 0) > 0 || (edge?.[1].look.depth_fade ?? 0) > 0)
      const opaque = !trailTexture && !through && !additive && !sceneMaterial &&
        !look.trail && segment.from.color[3] >= 1 && (edge !== undefined || segment.to.color[3] >= 1) && opaqueSample(texture)
      if (!previousGroup || previousGroup.image !== image || previousGroup.additive !== additive ||
        previousGroup.through !== through || previousGroup.sceneMaterial !== sceneMaterial || previousGroup.opaque !== opaque) {
        const key = `${image.id}/${Number(additive)}${Number(through)}${Number(sceneMaterial)}${Number(opaque)}`
        let group = groups.get(key)
        if (!group) groups.set(key, group = { opaque, sceneMaterial, through, additive, samples: [] })
        previousGroup = { image, ...group }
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
    for (const [key, { opaque, sceneMaterial, through, additive, samples }] of groups) {
      let batchIndex = 0
      const write = (run: Sample[], nextOrder: () => number) => {
        for (let start = 0; start < run.length; start += this.batchSize) {
          const chunk = run.slice(start, start + this.batchSize)
          const batchKey = key + '/' + batchIndex++
          let batch = this.batches.get(batchKey)
          if (!batch || batch.capacity < chunk.length) {
            if (batch) this.dispose(batch)
            batch = makeBatch(chunk[0], Math.min(this.batchSize, 2 ** Math.ceil(Math.log2(Math.max(8, chunk.length)))),
              this.transparency, opaque, sceneMaterial, this.sceneDepth)
            this.batches.set(batchKey, batch)
            this.scene.add(batch.object)
          }
          batch.frame = this.frame
          batch.object.renderOrder = nextOrder()
          batch.emission = chunk.some(sample => sample.emission)
          // Keep shared cross-sections identical even when depth sorting splits a ribbon across draws.
          if (additive) batch.object.position.fromArray(chunk[0].segment.from.position)
          else batch.object.position.copy(camera)
          const vertices = writeVertices(chunk, batch, camera)
          batch.geometry.setDrawRange(0, vertices / 4 * 6)
          for (const attribute of [batch.position, batch.tint, batch.uv, batch.effects]) {
            attribute.clearUpdateRanges()
            attribute.addUpdateRange(0, vertices * attribute.itemSize)
            attribute.needsUpdate = true
          }
        }
      }
      if (opaque) write(samples, () => 1)
      else queue.add(samples, through, additive, write)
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

function makeBatch({ segment, texture }: Sample, capacity: number, transparency: Transparency, opaque: boolean, sceneMaterial: boolean,
  sceneDepth?: SceneDepthUniforms) {
  const geometry = new THREE.BufferGeometry()
  const attribute = (size: number) => new THREE.BufferAttribute(new Float32Array(capacity * 4 * size), size).setUsage(THREE.DynamicDrawUsage)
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
  const position = attribute(3), tint = attribute(4), uv = attribute(2), effects = attribute(3)
  geometry.setAttribute('position', position).setAttribute('tint', tint).setAttribute('uv', uv).setAttribute('effects', effects)
  const { look } = segment.from
  const through = Boolean(look.through_blocks)
  const shading = particleMaterials(texture.image, vertex, Boolean(look.additive), opaque, through, transparency, sceneMaterial, sceneDepth)
  const object = new THREE.Mesh(geometry, shading.material)
  object.frustumCulled = false
  return { ...shading, object, geometry, position, tint, uv, effects, capacity, through, sceneMaterial,
    additive: Boolean(look.additive), opaque, frame: 0, emission: false }
}

function writeVertices(samples: Sample[], batch: StrandBatch, camera: THREE.Vector3) {
  const tangent = new THREE.Vector3(), across = new THREE.Vector3(), view = new THREE.Vector3()
  const miter = batch.additive ? undefined : new RibbonMiter()
  const origin = batch.object.position
  let i = 0

  function corner(point: Point, x: number, y: number, z: number, u: number, v: number) {
    const color = point.color
    const light = point.look.glow ? 1 : .92
    batch.position.setXYZ(i, floatOffset(x - origin.x), floatOffset(y - origin.y), floatOffset(z - origin.z))
    batch.tint.setXYZW(i, ...color)
    batch.uv.setXY(i, u, v)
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

  const ribbonEnd: typeof additiveEnd = miter ? (point, before, after, density, u, top, bottom) => {
    const [x, y, z] = point.position
    const offset = miter.offset(point.position, before, after, camera, particleDimensions(point, density)[1] * .5)
    corner(point, x + offset.x, y + offset.y, z + offset.z, u, top)
    corner(point, x - offset.x, y - offset.y, z - offset.z, u, bottom)
  } : additiveEnd

  for (const { segment, texture } of samples) {
    const { from, to } = segment
    const [u0, v0, u1, v1] = texture.uv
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
      ribbonEnd(from, segment.before ?? a, b, texture.sizeFactor, u, v1, v0)
      ribbonEnd(to, a, segment.after ?? b, texture.sizeFactor, u, v1, v0)
    }
  }
  return i
}
