import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Vec3 } from '../command/input.ts'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import { Sprites } from './sprites.ts'
import { Bloom } from './bloom.ts'
import { Transparency } from './transparency.ts'
import { Strands } from './strands.ts'
import { EMPTY_FRAME, type Frame, type Preview } from './model.ts'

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

const defaultDirection = new THREE.Vector3(0.66, 0.70, 1).normalize()
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Viewport {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(38, 1, .02, 20000)
  private controls: OrbitControls
  private sprites: Sprites
  private bloom: Bloom
  private transparency: Transparency
  private strands: Strands
  private grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: gridVertex, fragmentShader: gridFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { focus: { value: new THREE.Vector2() }, extent: { value: 36 }, opacity: { value: 1 } },
  }))
  private gridTarget = new THREE.Vector3()
  private gridOpacity = 1
  private focus?: { center: THREE.Vector3; camera: THREE.Vector3 }
  private preview?: Preview
  private shot?: Preview['camera']
  private smoothing = 13
  private frame = EMPTY_FRAME
  private dirty = true
  private hasFramed = false
  private gridEnabled = true

  constructor(private host: HTMLElement, private axis: HTMLElement, assets: ParticleAssets) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true })
    this.renderer.setClearColor(0x10131c, 0)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.transparency = new Transparency(this.renderer)
    this.sprites = new Sprites(this.scene, assets, this.transparency)
    this.strands = new Strands(this.scene, assets, this.transparency)
    this.bloom = new Bloom(this.renderer)
    this.host.append(this.renderer.domElement)
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    suppressOrbitContextMenu(this.renderer.domElement)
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
    this.scene.add(this.grid)
    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    this.bloom.resize(size.x, size.y)
    this.transparency.resize(size.x, size.y)
    this.dirty = true
  }

  setPreview(preview: Preview | undefined, fit = false) {
    this.preview = preview
    const shot = preview?.camera
    if (shot && JSON.stringify(shot) !== JSON.stringify(this.shot)) {
      this.shot = shot
      this.camera.fov = shot.fov
      this.camera.updateProjectionMatrix()
      this.smoothing = shot.smooth
      const target = new THREE.Vector3(...shot.target)
      const camera = new THREE.Vector3(...shot.position)
      if (!shot.smooth || reducedMotion()) {
        this.focus = undefined
        this.camera.position.copy(camera)
        this.controls.target.copy(target)
        this.controls.update()
      } else this.focus = { center: target, camera }
      this.hasFramed = true
      this.dirty = true
    } else if (!shot && (this.shot || preview && (fit || !this.hasFramed))) {
      this.shot = undefined
      this.fit(false, false)
    }
  }

  setFrame(frame: Frame) {
    this.frame = frame
    this.dirty = true
  }

  setGrid(enabled: boolean) {
    this.gridEnabled = enabled
    this.dirty = true
  }

  fit(reset: boolean, includeFrame = true) {
    if (!this.preview) return
    const { bounds, anchor } = this.preview
    this.camera.fov = 38
    this.camera.updateProjectionMatrix()
    this.smoothing = 13
    const box = new THREE.Box3()
    for (const point of bounds) box.expandByPoint(new THREE.Vector3(...point))
    if (includeFrame) {
      for (const { position } of this.frame.points) box.expandByPoint(new THREE.Vector3(...position))
      for (const trail of this.frame.trails ?? []) for (const position of trail.history) {
        box.expandByPoint(new THREE.Vector3(...position))
      }
      for (const segment of this.frame.segments) {
        for (const point of [segment.from, segment.to, ...('edge' in segment ? segment.edge : [])]) {
          box.expandByPoint(new THREE.Vector3(...point.position))
        }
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
    const fraction = reducedMotion() ? 1 : 1 - Math.exp(-Math.min(.05, delta) * (this.smoothing || 13))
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
    this.camera.updateMatrixWorld()
    this.sprites.write(this.frame.points, this.camera)
    this.strands.write(this.frame.segments, this.frame.trails ?? [], this.camera.position)
    this.updateAxis()
    const grid = this.grid.visible
    const compositeTransparency = this.transparency.supported && (this.sprites.hasTranslucency || this.strands.hasTranslucency)
    const compositeEmission = this.sprites.hasEmission || this.strands.hasEmission
    if (compositeTransparency) {
      this.grid.visible = false
      this.transparency.collect(this.scene, this.camera, pass => {
        this.sprites.orderIndependentPass(pass)
        this.strands.draw(pass)
      })
      this.sprites.visibility(true)
      this.strands.draw('normal')
    }
    if (compositeEmission) {
      this.grid.visible = false
      this.sprites.emissionPass(true)
      this.strands.draw('emission')
      this.bloom.collect(this.scene, this.camera)
      this.sprites.emissionPass(false)
      this.strands.draw('normal')
    }
    if (compositeTransparency) {
      this.sprites.visibility(false)
      this.strands.draw('hidden')
    }
    this.grid.visible = grid
    this.renderer.render(this.scene, this.camera)
    if (compositeTransparency) {
      this.transparency.composite()
      this.grid.visible = false
      this.sprites.orderIndependentPass()
      this.strands.draw('through')
      this.renderer.autoClear = false
      this.renderer.render(this.scene, this.camera)
      this.renderer.autoClear = true
      this.sprites.visibility(true)
      this.strands.draw('normal')
      this.grid.visible = grid
    }
    if (compositeEmission) this.bloom.composite()
    this.dirty = false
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

function suppressOrbitContextMenu(canvas: HTMLCanvasElement) {
  const owner = canvas.ownerDocument
  let sceneGesture = false
  owner.addEventListener('mousedown', event => {
    if (event.button === 2) sceneGesture = event.target === canvas
  }, { capture: true })
  owner.addEventListener('contextmenu', event => {
    if (sceneGesture && event.button === 2) {
      event.preventDefault()
      sceneGesture = false
    }
  }, { capture: true })
  owner.addEventListener('keydown', () => { sceneGesture = false }, { capture: true })
}
