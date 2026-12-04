import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import type { Look } from '../command/appearance.ts'
import { EMPTY_FRAME, type Frame, type Point, type Preview, type Segment } from './model.ts'

const pointVertex = `
  attribute vec4 tint;
  attribute vec4 sprite;
  attribute vec2 look;
  uniform float pixelScale;
  uniform float maxPointSize;
  varying vec4 vTint;
  varying vec4 vSprite;
  varying vec2 vLook;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = max(sprite.x, sprite.y);
    gl_PointSize = clamp(size * pixelScale / max(0.001, -mv.z) * 2.6, 1.0, maxPointSize);
    vTint = tint;
    vSprite = vec4(sprite.xy / max(size, 0.00001), sprite.zw);
    vLook = look;
  }
`
const pointFragment = `
  varying vec4 vTint;
  varying vec4 vSprite;
  varying vec2 vLook;
  void main() {
    vec2 uv = (gl_PointCoord * 2.0 - 1.0) * 2.6;
    float c = cos(vSprite.w), s = sin(vSprite.w);
    vec2 p = mat2(c, s, -s, c) * uv / max(vSprite.xy, vec2(0.03));
    float r = length(p);
    float soft = exp(-r * r * 2.1) * (1.0 - smoothstep(1.0, 1.55, r));
    float square = 1.0 - smoothstep(0.86, 1.04, max(abs(p.x), abs(p.y)));
    float line = (1.0 - smoothstep(0.11, 0.23, abs(p.x + p.y))) * square;
    float alpha = vSprite.z > 1.5 ? line : vSprite.z > 0.5 ? square : soft;
    float bloom = exp(-r * r * 0.62) * (1.0 - smoothstep(1.8, 2.6, r)) * vLook.x;
    vec3 rgb = mix(vTint.rgb, vec3(1.0), soft * vLook.x * 0.24) * vLook.y;
    gl_FragColor = vec4(rgb, min(1.0, alpha + bloom) * vTint.a);
    if (gl_FragColor.a < 0.003) discard;
  }
`
const gridVertex = `
  varying vec3 world;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    world = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const gridFragment = `
  uniform vec2 focus;
  uniform float extent;
  uniform float opacity;
  varying vec3 world;
  float grid(vec2 p, float size) {
    vec2 v = p / size;
    vec2 width = min(fwidth(v), vec2(0.48));
    vec2 edge = abs(fract(v - 0.5) - 0.5) / max(width, vec2(0.00001));
    return 1.0 - min(min(edge.x, edge.y), 1.0);
  }
  void main() {
    vec2 p = world.xz;
    float near = 1.0 - smoothstep(extent * 0.24, extent, length(p - focus));
    float minor = grid(p, 1.0);
    float major = grid(p, 5.0);
    float axisX = 1.0 - smoothstep(0.0, max(fwidth(p.y) * 1.5, 0.005), abs(p.y));
    float axisZ = 1.0 - smoothstep(0.0, max(fwidth(p.x) * 1.5, 0.005), abs(p.x));
    vec3 rgb = mix(vec3(0.34, 0.42, 0.57), vec3(0.47, 0.48, 0.64), major);
    rgb = mix(rgb, vec3(0.66, 0.29, 0.34), axisX * 0.73);
    rgb = mix(rgb, vec3(0.28, 0.51, 0.76), axisZ * 0.78);
    gl_FragColor = vec4(rgb, max(max(minor * 0.31, major * 0.45), max(axisX, axisZ) * 0.62) * near * opacity);
  }
`

function makePoints(additive: boolean) {
  const geometry = new THREE.BufferGeometry()
  const location = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3)
  const tint = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 4), 4)
  const sprite = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 4), 4)
  const look = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 2), 2)
  for (const attribute of [location, tint, sprite, look]) attribute.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', location).setAttribute('tint', tint).setAttribute('sprite', sprite).setAttribute('look', look)
  geometry.setDrawRange(0, 0)
  const material = new THREE.ShaderMaterial({
    uniforms: { pixelScale: { value: 1 }, maxPointSize: { value: 128 } },
    vertexShader: pointVertex, fragmentShader: pointFragment, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const object = new THREE.Points(geometry, material)
  object.frustumCulled = false
  object.renderOrder = additive ? 3 : 2
  return { object, geometry, material, location, tint, sprite, look }
}

function makeStrips(additive: boolean) {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 18), 3).setUsage(THREE.DynamicDrawUsage)
  const tint = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 24), 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position).setAttribute('color', tint).setDrawRange(0, 0)
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const object = new THREE.Mesh(geometry, material)
  object.frustumCulled = false
  object.renderOrder = additive ? 3 : 2
  return { object, geometry, position, tint }
}

const styleCodes = { soft_dot: 0, square: 1, line: 2 }
const textureStyle = (look: Look) => {
  const texture = look.texture?.split(/[:/]/).at(-1)
  return texture && Object.hasOwn(styleCodes, texture) ? styleCodes[texture as keyof typeof styleCodes] : styleCodes[look.style ?? 'soft_dot']
}
const defaultDirection = new THREE.Vector3(0.66, 0.70, 1).normalize()
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Viewport {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, .02, 20000)
  private controls: OrbitControls
  private dots = [makePoints(false), makePoints(true)]
  private strips = [makeStrips(false), makeStrips(true)]
  private models = this.makeModels()
  private grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: gridVertex, fragmentShader: gridFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { focus: { value: new THREE.Vector2() }, extent: { value: 36 }, opacity: { value: 1 } },
  }))
  private gridTarget = new THREE.Vector3()
  private gridOpacity = 1
  private focus?: { center: THREE.Vector3; camera: THREE.Vector3 }
  private preview?: Preview
  private frame = EMPTY_FRAME
  private changed = true
  private dirty = true
  private hasFramed = false
  private gridEnabled = true

  constructor(private host: HTMLElement, private axis: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true })
    this.renderer.setClearColor(0x10131c, 0)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.host.append(this.renderer.domElement)
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    this.camera.position.copy(defaultDirection).multiplyScalar(12)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = .12
    this.controls.minDistance = .15
    this.controls.maxDistance = 1600
    this.controls.target.set(0, 1, 0)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.controls.addEventListener('start', () => { this.focus = undefined })
    this.grid.rotation.x = -Math.PI / 2
    this.grid.renderOrder = 0
    this.grid.scale.setScalar(36)
    const gl = this.renderer.getContext()
    const [, maxPointSize] = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array
    this.dots.forEach(({ material }) => { material.uniforms.maxPointSize.value = maxPointSize })
    this.scene.add(this.grid, ...this.dots.map(dots => dots.object), ...this.strips.map(strip => strip.object), ...Object.values(this.models))
    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
  }

  private makeModels() {
    const create = (geometry: THREE.BufferGeometry) => {
      const object = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), MAX_PARTICLES)
      object.count = 0
      object.frustumCulled = false
      object.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      return object
    }
    return { cube: create(new THREE.BoxGeometry()), octahedron: create(new THREE.OctahedronGeometry(.6)) }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
    const pixelHeight = height * this.renderer.getPixelRatio()
    this.dots.forEach(({ material }) => {
      material.uniforms.pixelScale.value = pixelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))
    })
    this.dirty = true
  }

  setPreview(preview: Preview | undefined, fit = false) {
    this.preview = preview
    if (preview && (fit || !this.hasFramed)) this.fit(false, false)
  }

  setFrame(frame: Frame) {
    this.frame = frame
    this.changed = true
    this.dirty = true
  }

  setGrid(enabled: boolean) {
    this.gridEnabled = enabled
    this.dirty = true
  }

  fit(reset: boolean, includeFrame = true) {
    if (!this.preview) return
    const { bounds, anchor } = this.preview
    const box = new THREE.Box3()
    for (const point of bounds) box.expandByPoint(new THREE.Vector3(...point))
    if (includeFrame) {
      for (const { position } of this.frame.points) box.expandByPoint(new THREE.Vector3(...position))
      for (const { from, to } of this.frame.segments) {
        box.expandByPoint(new THREE.Vector3(...from.position))
        box.expandByPoint(new THREE.Vector3(...to.position))
      }
    }
    if (box.isEmpty()) box.expandByPoint(new THREE.Vector3(...anchor))
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const direction = reset || !this.hasFramed ? defaultDirection.clone() : this.camera.position.clone().sub(this.controls.target).normalize()
    const halfAngle = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const visibleAngle = Math.min(halfAngle, Math.atan(Math.tan(halfAngle) * this.camera.aspect))
    const distance = Math.max(4.8, Math.min(1500, sphere.radius * 1.10 / Math.sin(visibleAngle)))
    const camera = sphere.center.clone().addScaledVector(direction, distance)
    const scale = Math.max(13, sphere.radius * 4)
    this.gridTarget.set(sphere.center.x, Math.min(0, box.min.y - Math.max(.18, sphere.radius * .1)), sphere.center.z)
    this.grid.scale.setScalar(scale)
    this.grid.material.uniforms.extent.value = scale
    if (!this.hasFramed || reducedMotion()) {
      this.camera.position.copy(camera)
      this.controls.target.copy(sphere.center)
      this.grid.position.copy(this.gridTarget)
      this.controls.update()
    } else this.focus = { center: sphere.center, camera }
    this.hasFramed = true
    this.dirty = true
  }

  render(delta: number) {
    const fraction = reducedMotion() ? 1 : 1 - Math.exp(-Math.min(.05, delta) * 13)
    if (this.focus) {
      this.controls.target.lerp(this.focus.center, fraction)
      this.camera.position.lerp(this.focus.camera, fraction)
      if (this.camera.position.distanceToSquared(this.focus.camera) < .0001) this.focus = undefined
      this.dirty = true
    }
    this.controls.update(delta)
    const goal = this.gridEnabled ? 1 : 0
    if (Math.abs(this.gridOpacity - goal) > .002) {
      this.gridOpacity = THREE.MathUtils.lerp(this.gridOpacity, goal, fraction)
      this.grid.visible = this.gridOpacity > .003
      this.grid.material.uniforms.opacity.value = this.gridOpacity
      this.dirty = true
    }
    if (this.grid.position.distanceToSquared(this.gridTarget) > .00001) {
      this.grid.position.lerp(this.gridTarget, fraction)
      this.dirty = true
    }
    if (!this.dirty) return
    this.grid.material.uniforms.focus.value.set(this.controls.target.x, this.controls.target.z)
    if (this.changed) this.updatePoints(this.frame.points)
    if (this.frame.segments.length || this.changed) this.updateStrips(this.frame.segments)
    this.updateAxis()
    this.renderer.render(this.scene, this.camera)
    this.changed = false
    this.dirty = false
  }

  private updatePoints(points: Point[]) {
    const indices = [0, 0]
    const transform = new THREE.Object3D()
    for (const model of Object.values(this.models)) model.count = 0
    for (const particle of points) {
      const { look, color, scale, position, velocity } = particle
      if (color[3] <= 0 || look.light_only || scale <= 0) continue
      const model = look.model === 'particledrawing:builtin/cube' ? this.models.cube
        : look.model === 'particledrawing:builtin/octahedron' ? this.models.octahedron : undefined
      const [width, height] = look.size ?? [.14, .14]
      const relative = look.relativeSize ? .14 : 1
      if (model) {
        transform.position.set(...position)
        transform.rotation.set(...(look.spin ?? [0, 0, 0]).map(THREE.MathUtils.degToRad) as Vec3)
        transform.scale.set(width * relative * scale, height * relative * scale, width * relative * scale)
        transform.updateMatrix()
        model.setMatrixAt(model.count, transform.matrix)
        model.setColorAt(model.count++, new THREE.Color().setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace))
        continue
      }
      const layer = Number(Boolean(look.additive))
      const i = indices[layer]++
      if (i >= MAX_PARTICLES) continue
      const dots = this.dots[layer]
      dots.location.setXYZ(i, ...position)
      dots.tint.setXYZW(i, ...color)
      const stretch = velocity ? 1 + Math.hypot(...velocity) * (look.stretch ?? 0) : 1
      dots.sprite.setXYZW(i, width * scale * relative, height * stretch * scale * relative, textureStyle(look), (look.spin?.[2] ?? 0) * Math.PI / 180)
      dots.look.setXY(i, Math.min(.7, (look.emission ?? 0) * .17 + (look.additive ? .1 : 0)), look.glow ? 1 : .87)
    }
    this.dots.forEach((dots, i) => {
      dots.geometry.setDrawRange(0, Math.min(indices[i], MAX_PARTICLES))
      for (const attr of [dots.location, dots.tint, dots.sprite, dots.look]) attr.needsUpdate = true
    })
    for (const model of Object.values(this.models)) {
      model.instanceMatrix.needsUpdate = true
      if (model.instanceColor) model.instanceColor.needsUpdate = true
    }
  }

  private updateStrips(segments: Segment[]) {
    const indices = [0, 0]
    const camera = this.camera.position
    for (const segment of segments) {
      const { from, to, width, taper } = segment
      const layer = Number(Boolean(from.look.additive))
      let i = indices[layer]
      if (i >= MAX_PARTICLES * 6) continue
      const { position, tint } = this.strips[layer]
      const a = new THREE.Vector3(...from.position)
      const b = new THREE.Vector3(...to.position)
      const side = b.clone().sub(a).cross(camera.clone().sub(a)).normalize()
      const w = width * .5
      const start = taper ? .24 : 1
      const corners = [a.clone().addScaledVector(side, w * start), a.clone().addScaledVector(side, -w * start),
        b.clone().addScaledVector(side, w), b.clone().addScaledVector(side, -w)]
      for (const vertex of [0, 1, 2, 2, 1, 3]) {
        const point = corners[vertex]
        const color = vertex < 2 ? from.color : to.color
        position.setXYZ(i, point.x, point.y, point.z)
        tint.setXYZW(i++, ...color)
      }
      indices[layer] = i
    }
    this.strips.forEach(({ geometry, position, tint }, i) => {
      geometry.setDrawRange(0, indices[i])
      position.needsUpdate = true
      tint.needsUpdate = true
    })
  }

  private updateAxis() {
    const cameraSpace = this.camera.quaternion.clone().invert()
    const axes: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    axes.forEach((axis, i) => {
      const point = new THREE.Vector3(...axis).applyQuaternion(cameraSpace)
      const row = this.axis.children[i] as HTMLElement
      const radius = Math.hypot(point.x, point.y) * 21
      row.style.setProperty('--angle', Math.atan2(-point.y, point.x) + 'rad')
      row.style.setProperty('--axis-length', radius + 'px')
      row.style.setProperty('--axis-depth', (point.z > 0 ? .64 : .95).toString())
      const text = row.lastElementChild as HTMLElement
      text.style.transform = 'translate(' + (point.x * 25) + 'px,' + (-point.y * 25) + 'px)'
    })
  }
}
