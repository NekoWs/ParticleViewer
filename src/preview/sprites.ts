import * as THREE from 'three'
import { ParticleAssets, type TextureSample } from '../assets/particle-assets.ts'
import { hidesTrailHead } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import type { Point } from './model.ts'
import { transparencyShader, type Transparency, type TransparencyPass } from './transparency.ts'

const vertex = `
  attribute vec3 center;
  attribute vec2 dimensions;
  attribute vec4 tint;
  attribute vec4 crop;
  attribute vec4 rotation;
  attribute vec4 effects;
  #ifdef CUBE_MODEL
    attribute vec4 uvGrid;
    vec2 cubeUv(vec2 faceUv, vec3 faceNormal) {
      if (uvGrid.x == 0.0) return faceUv;
      vec3 grid = uvGrid.xyz;
      ivec3 divisions = ivec3(grid);
      int index = int(uvGrid.w);
      vec3 cell = vec3(ivec3(index / (divisions.y * divisions.z), index / divisions.z, index) % divisions);
      vec3 reverseCell = grid - 1.0 - cell;
      if (abs(faceNormal.x) > 0.5) return (faceUv + vec2(faceNormal.x > 0.0 ? reverseCell.z : cell.z, reverseCell.y)) / grid.zy;
      if (abs(faceNormal.y) > 0.5) return (faceUv + vec2(cell.x, faceNormal.y > 0.0 ? cell.z : reverseCell.z)) / grid.xz;
      return (faceUv + vec2(faceNormal.z > 0.0 ? cell.x : reverseCell.x, reverseCell.y)) / grid.xy;
    }
  #endif
  varying vec4 pColor;
  varying vec2 pUv;
  varying float emission;
  varying float viewDepth;
  #ifdef SAMPLE_SCENE_DEPTH
    varying vec4 depthClip;
    varying float fadeDistance;
  #endif
  vec3 rotateVertex(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
  void main() {
    vec3 delta = rotateVertex(vec3(position.xy * dimensions, position.z * dimensions.y), rotation);
    vec4 view = modelViewMatrix * vec4(center, 1.0);
    if (effects.x > 0.5) view.xyz += delta;
    else view = modelViewMatrix * vec4(center + delta, 1.0);
    gl_Position = projectionMatrix * view;
    vec2 faceUv = vec2(uv.x, 1.0 - uv.y);
    #ifdef CUBE_MODEL
      faceUv = cubeUv(faceUv, normal);
    #endif
    pUv = mix(crop.xy, crop.zw, faceUv);
    pColor = vec4(tint.rgb * effects.y, tint.a);
    emission = effects.z;
    viewDepth = -view.z;
    #ifdef SAMPLE_SCENE_DEPTH
      depthClip = gl_Position;
      fadeDistance = effects.w;
    #endif
  }
`
const fragment = `
  uniform sampler2D sprite;
  uniform bool bloom;
  uniform float alphaCutoff;
  varying vec4 pColor;
  varying vec2 pUv;
  varying float emission;
  #ifdef SAMPLE_SCENE_DEPTH
    uniform sampler2D sceneDepth;
    uniform bool sceneDepthReady;
    uniform mat4 projectionMatrix;
    varying float viewDepth;
    varying vec4 depthClip;
    varying float fadeDistance;
    float sceneAlpha() {
      if (!sceneDepthReady) return 1.0;
      // Clip coordinates give the same UV at full or half resolution.
      vec2 uv = depthClip.xy / depthClip.w * 0.5 + 0.5;
      float depth = texture2D(sceneDepth, uv).r;
      if (depth == 1.0) return 1.0;
      float gap = projectionMatrix[3][2] / (depth * 2.0 - 1.0 + projectionMatrix[2][2]) - viewDepth;
      return fadeDistance > 0.0 ? smoothstep(0.0, fadeDistance, gap) : step(0.0, gap);
    }
  #endif
  void main() {
    vec4 texel = texture2D(sprite, pUv);
    vec4 rgba = texel * pColor;
    #ifdef SAMPLE_SCENE_DEPTH
      rgba.a *= sceneAlpha();
    #endif
    if (bloom) {
      if (emission <= 0.0 || rgba.a == 0.0) discard;
      gl_FragColor = vec4(rgba.rgb * rgba.a * emission, 0.0);
    } else {
      #ifdef SCENE_MATERIAL
        if (rgba.a <= 0.003) discard;
      #else
        if (emission > 0.0 ? rgba.a <= 0.003 : rgba.a < alphaCutoff) discard;
      #endif
      gl_FragColor = rgba;
    }
  }
`
const oitFragment = `
  uniform sampler2D sprite;
  uniform float alphaCutoff;
  varying vec4 pColor;
  varying vec2 pUv;
  varying float viewDepth;
  ${transparencyShader}
  layout(location = 0) out vec4 outputColor;
  #ifdef WRITE_ABSORPTION
    layout(location = 1) out vec4 extraBins;
  #endif
  void main() {
    vec4 color = texture(sprite, pUv) * pColor;
    if (color.a < alphaCutoff) discard;
    #ifdef WRITE_BOUNDS
      float inverseDepth = 1.0 / (1.0 + viewDepth);
      outputColor = vec4(inverseDepth, viewDepth, color.a > 0.99 && !additiveSurface ? inverseDepth : 0.0, 0.0);
    #else
      ivec2 pixel = ivec2(gl_FragCoord.xy);
      vec4 bounds = texelFetch(boundsMap, pixel, 0);
      float opaqueDepth = 1.0 / max(bounds.z, 0.000001) - 1.0;
      if (bounds.z != 0.0 && viewDepth > opaqueDepth + max(0.001, opaqueDepth * 0.0006)) discard;
      float depth = depthBin(viewDepth, bounds);
      float absorb = additiveSurface ? 0.0 : particleAbsorption(color.a);
      #ifdef WRITE_ABSORPTION
        if (additiveSurface) discard;
        outputColor = clamp(vec4(1, 2, 3, 4) - depth, 0.0, 1.0) * absorb;
        extraBins = clamp(vec4(5, 6, 7, 8) - depth, 0.0, 1.0) * absorb;
      #else
        float contribution = transmitted(depth, absorb, pixel);
        outputColor = vec4(color.rgb * color.a, additiveSurface ? 0.0 : color.a) * contribution;
      #endif
    #endif
  }
`

const plane = new THREE.PlaneGeometry(1, 1)
// ParticleDrawing normalizes model vertices to the bounding sphere before applying half dimensions.
const cubeEdge = 1 / Math.sqrt(3)
const cube = new THREE.BoxGeometry(cubeEdge, cubeEdge, cubeEdge)
const octahedron = new THREE.OctahedronGeometry(.5)

type ParticleSample = { point: Point; texture: TextureSample; depth: number }
type Batch = ReturnType<typeof batch>
export type SceneDepthUniforms = {
  sceneDepth: { value: THREE.DepthTexture }
  sceneDepthReady: { value: boolean }
}
export type ParticlePass = TransparencyPass | 'normal' | 'before-scene-materials' | 'scene-materials' | 'opaque' | 'emission' | 'through' | 'hidden'

export class Sprites {
  private batches = new Map<string, Batch>()
  private rotation = new THREE.Quaternion()
  private euler = new THREE.Euler()
  private alignment = new THREE.Vector3()
  private frame = 0
  private emits = false
  private translucent = false
  hasThroughBlocks = false
  hasSceneMaterials = false
  hasOpaque = false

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

  write(points: Point[], camera: THREE.Camera) {
    this.frame++
    this.emits = false
    this.translucent = false
    this.hasThroughBlocks = false
    this.hasSceneMaterials = false
    this.hasOpaque = false
    const grouped = new Map<string, { settings: BatchMode; samples: ParticleSample[] }>()
    const matrix = camera.matrixWorldInverse.elements
    for (const point of points) {
      const { look, position, scale, color } = point
      if (look.light_only || hidesTrailHead(look) || (point.morphSize ?? scale) <= 0 || color[3] <= 0) continue
      const texture = this.assets.sample(look.texture, look.style, point.age ?? 0, point.life ?? -1, look.uv)
      const model = look.model === 'particledrawing:builtin/cube' ? cube : look.model === 'particledrawing:builtin/octahedron' ? octahedron : plane
      const additive = Boolean(look.additive)
      const through = Boolean(look.through_blocks)
      const emission = (look.emission ?? 0) > 0
      const sceneMaterial = !through && ((look.depth_fade ?? 0) > 0 || emission)
      const opaque = !additive && !sceneMaterial && color[3] >= 1 &&
        opaqueSample(texture, model === cube ? look.uv_grid : undefined, point.uvGridIndex ?? 0)
      this.translucent ||= !through && !additive && !opaque && !sceneMaterial
      this.hasThroughBlocks ||= through
      this.hasSceneMaterials ||= sceneMaterial
      this.hasOpaque ||= opaque && !through
      const key = `${texture.image.texture.id}/${model.id}/${Number(additive)}${Number(opaque)}${Number(through)}${Number(sceneMaterial)}`
      let group = grouped.get(key)
      if (!group) {
        group = { settings: { image: texture.image, model, additive, opaque, through, sceneMaterial }, samples: [] }
        grouped.set(key, group)
      }
      const depth = !additive && !opaque && (through || sceneMaterial || !this.transparency.supported)
        ? position[0] * matrix[2] + position[1] * matrix[6] + position[2] * matrix[10] + matrix[14] : 0
      group.samples.push({ point, texture, depth })
      this.emits ||= emission
    }
    for (const [key, group] of grouped) {
      const { settings, samples } = group
      if (!settings.additive && !settings.opaque && (settings.through || settings.sceneMaterial || !this.transparency.supported)) {
        samples.sort((a, b) => a.depth - b.depth)
      }
      for (let start = 0; start < samples.length; start += this.batchSize) {
        this.writeBatch(key + '/' + start, settings, samples, start, camera)
      }
    }
    for (const [key, current] of this.batches) {
      if (current.frame === this.frame) continue
      if (this.frame - current.frame > 90) {
        this.dispose(current)
        this.batches.delete(key)
      } else current.object.visible = false
    }
  }

  private writeBatch(key: string, settings: BatchMode, samples: ParticleSample[], start: number, camera: THREE.Camera) {
    const count = Math.min(this.batchSize, samples.length - start)
    let current = this.batches.get(key)
    if (!current || current.capacity < count) {
      if (current) this.dispose(current)
      current = batch(settings, Math.min(this.batchSize, 2 ** Math.ceil(Math.log2(Math.max(8, count)))), this.transparency, this.sceneDepth)
      this.batches.set(key, current)
      this.scene.add(current.object)
    }
    current.object.visible = true
    current.frame = this.frame
    current.emission = false
    const base = samples[start].point.position
    current.object.position.set(...base)
    for (let i = 0; i < count; i++) {
      const { point, texture } = samples[start + i]
      const { look, position, velocity, scale, color } = point
      current.emission ||= (look.emission ?? 0) > 0
      const dimensions = particleDimensions(point, texture.sizeFactor)
      const billboard = settings.model === plane && look.billboard !== false && point.yaw === undefined && point.pitch === undefined
      const orientation = this.rotation
      orientation.identity()
      if (look.align_velocity !== false && (look.align_velocity || (look.stretch ?? 0) > 0) && velocity && Math.hypot(...velocity) > 1e-5) {
        const direction = this.alignment.set(...velocity)
        if (billboard) direction.transformDirection(camera.matrixWorldInverse)
        const theta = Math.atan2(direction.y, direction.x)
        orientation.setFromAxisAngle(Z, theta)
      } else if (!billboard) {
        const [pitch, yaw, roll] = look.spin ?? [0, 0, 0]
        const rad = Math.PI / 180
        orientation.setFromEuler(this.euler.set((point.pitch ?? pitch) * rad, (point.yaw ?? yaw) * rad, roll * rad,
          look.spin_space === 'world' ? 'ZYX' : 'XYZ'))
      }
      current.center.setXYZ(i, position[0] - base[0], position[1] - base[1], position[2] - base[2])
      current.dimensions.setXY(i, ...dimensions)
      current.tint.setXYZW(i, ...color)
      current.crop.setXYZW(i, ...texture.uv)
      if (current.uvGrid) {
        const grid = look.uv_grid
        current.uvGrid.setXYZW(i, grid?.[0] ?? 0, grid?.[1] ?? 0, grid?.[2] ?? 0, point.uvGridIndex ?? 0)
      }
      current.rotation.setXYZW(i, orientation.x, orientation.y, orientation.z, orientation.w)
      current.effects.setXYZW(i, Number(billboard), look.glow ? 1 : .92, look.emission ?? 0, look.depth_fade ?? 0)
    }
    current.geometry.instanceCount = count
    for (const attribute of current.attributes) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }

  get hasEmission() { return this.emits }
  get hasTranslucency() { return this.translucent }

  draw(pass: ParticlePass) {
    for (const batch of this.batches.values()) {
      const material = batch.frame === this.frame ? particlePassMaterial(batch, pass) : undefined
      batch.object.visible = Boolean(material)
      if (material) batch.object.material = material
    }
  }

  private dispose(batch: Batch) {
    this.scene.remove(batch.object)
    batch.geometry.dispose()
    batch.material.dispose()
    batch.emitter.dispose()
    if (batch.oit) for (const material of Object.values(batch.oit)) material.dispose()
  }
}

function opaqueSample({ image, uv }: TextureSample, grid: Vec3 | undefined, index: number) {
  const { alpha, texture } = image
  if (!alpha) return false
  if (!alpha.translucent) return true
  const linear = texture.magFilter === THREE.LinearFilter || texture.minFilter === THREE.LinearFilter
  if (alpha.covers(uv, linear)) return true
  if (!grid) return false

  // Match cubeUv in the vertex shader. Every fragment has six independently mapped faces.
  const [nx, ny, nz] = grid
  const x = Math.floor(index / (ny * nz)) % nx, y = Math.floor(index / nz) % ny, z = index % nz
  const rx = nx - 1 - x, ry = ny - 1 - y, rz = nz - 1 - z
  const [u0, v0, u1, v1] = uv
  const du = u1 - u0, dv = v1 - v0
  const face = (u: number, v: number, width: number, height: number) => alpha.covers([
    u0 + du * u / width, v0 + dv * v / height, u0 + du * (u + 1) / width, v0 + dv * (v + 1) / height,
  ], linear)
  return face(z, ry, nz, ny) && face(rz, ry, nz, ny) && face(x, z, nx, nz) &&
    face(x, rz, nx, nz) && face(x, ry, nx, ny) && face(rx, ry, nx, ny)
}

const Z = new THREE.Vector3(0, 0, 1)
export function particleDimensions({ look, scale, velocity, morphSize }: Point, density: number): [number, number] {
  const explicit = look.size
  const axis = explicit && !look.relativeSize ? 1 : .2 * density
  const base = explicit ?? [1, 1]
  const gain = look.stretch && velocity && look.align_velocity !== false ? 1 + Math.hypot(...velocity) * look.stretch : 1
  if (morphSize !== undefined) {
    const width = .2 * density * morphSize
    return [width * gain, width * (base[0] > 0 && base[1] > 0 ? base[1] / base[0] : 1)]
  }
  return [(base[0] > 0 ? base[0] * axis : .2 * density) * scale * gain,
    (base[1] > 0 ? base[1] * axis : .2 * density) * scale]
}

type BatchMode = { image: TextureSample['image']; model: THREE.BufferGeometry; additive: boolean; opaque: boolean; through: boolean; sceneMaterial: boolean }

function batch({ image, model, additive, opaque, through, sceneMaterial }: BatchMode, capacity: number, transparency: Transparency,
  sceneDepth?: SceneDepthUniforms) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.copy(model as THREE.InstancedBufferGeometry)
  const attribute = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage)
  const center = attribute(3), dimensions = attribute(2), tint = attribute(4), crop = attribute(4), rotation = attribute(4), effects = attribute(4)
  const attributes = [center, dimensions, tint, crop, rotation, effects]
  geometry.setAttribute('center', center).setAttribute('dimensions', dimensions).setAttribute('tint', tint).setAttribute('crop', crop)
    .setAttribute('rotation', rotation).setAttribute('effects', effects)
  const uvGrid = model === cube ? attribute(4) : undefined
  if (uvGrid) {
    attributes.push(uvGrid)
    geometry.setAttribute('uvGrid', uvGrid)
  }
  const shader = uvGrid ? '#define CUBE_MODEL\n' + vertex : vertex
  const shading = particleMaterials(image, shader, additive, opaque, through, transparency, sceneMaterial, sceneDepth)
  const object = new THREE.Mesh(geometry, shading.material)
  object.frustumCulled = false
  object.renderOrder = through ? 4 : additive ? 3 : opaque ? 1 : 2
  return { object, geometry, center, dimensions, tint, crop, rotation, effects, uvGrid, attributes, capacity,
    ...shading, additive, opaque, through, sceneMaterial, frame: 0, emission: false }
}

type PassBatch = ReturnType<typeof particleMaterials> & {
  additive: boolean; opaque: boolean; through: boolean; sceneMaterial: boolean; emission: boolean
}

export function particlePassMaterial(batch: PassBatch, pass: ParticlePass) {
  switch (pass) {
    case 'normal': return batch.material
    case 'before-scene-materials': return !batch.sceneMaterial && !batch.through ? batch.material : undefined
    case 'scene-materials': return batch.sceneMaterial ? batch.material : undefined
    case 'opaque': return batch.opaque && !batch.through ? batch.material : undefined
    case 'emission': return batch.emission ? batch.emitter : undefined
    case 'through': return batch.through ? batch.material : undefined
    case 'hidden': return undefined
    case 'transmittance': return batch.additive ? undefined : batch.oit?.[pass]
    default: return batch.oit?.[pass]
  }
}

export function particleMaterials({ texture, alphaCutoff = .10 }: TextureSample['image'], vertexShader: string,
  additive: boolean, opaque: boolean, through: boolean, transparency: Transparency, sceneMaterial = false, sceneDepth?: SceneDepthUniforms) {
  const appearance = { sprite: { value: texture }, alphaCutoff: { value: alphaCutoff } }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...appearance, bloom: { value: false }, ...(sceneMaterial ? sceneDepth : undefined) },
    defines: sceneMaterial ? { SCENE_MATERIAL: 1, ...(sceneDepth ? { SAMPLE_SCENE_DEPTH: 1 } : {}) } : {}, vertexShader, fragmentShader: fragment,
    transparent: !opaque, depthTest: !through, depthWrite: opaque && !through,
    side: THREE.DoubleSide, forceSinglePass: true,
    blending: additive ? THREE.CustomBlending : opaque ? THREE.NoBlending : THREE.NormalBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  })
  const emissionDepth = sceneMaterial ? sceneDepth : undefined
  const emitter = new THREE.ShaderMaterial({
    uniforms: { ...appearance, bloom: { value: true }, ...emissionDepth },
    defines: emissionDepth ? { SAMPLE_SCENE_DEPTH: 1 } : {}, vertexShader, fragmentShader: fragment,
    transparent: true, depthWrite: false, depthTest: !through, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false,
  })
  const oit = !through && !sceneMaterial && transparency.supported ? {
    bounds: makePass('WRITE_BOUNDS', THREE.MaxEquation),
    transmittance: makePass('WRITE_ABSORPTION'),
    accumulate: makePass('WRITE_ACCUMULATION'),
  } : undefined
  return { material, emitter, oit }

  function makePass(define: string, equation: THREE.BlendingEquation = THREE.AddEquation) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { [define]: 1 },
      uniforms: { ...appearance, additiveSurface: { value: additive },
        boundsMap: { value: transparency.bounds.texture }, absorption0: { value: transparency.absorption.textures[0] },
        absorption1: { value: transparency.absorption.textures[1] } },
      vertexShader, fragmentShader: oitFragment, depthTest: false, depthWrite: false, transparent: true,
      side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending,
      blendEquation: equation, blendEquationAlpha: equation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, toneMapped: false,
    })
  }
}
