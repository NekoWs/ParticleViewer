import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { suppressOrbitContextMenu } from './orbit-context-menu.ts'
import { MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import { SceneRenderer } from './scene-renderer.ts'
import { trailPath } from './trails.ts'
import { EMPTY_FRAME, type Frame, type Preview } from './model.ts'

const defaultDirection = new THREE.Vector3(0.66, 0.70, 1).normalize()
type CaptureSize = { width: number; height: number }

export class Viewport {
  private renderer: THREE.WebGLRenderer
  private scene: SceneRenderer
  private camera = new THREE.PerspectiveCamera(38, 1, .02, 20000)
  private controls: OrbitControls
  private gridTarget = new THREE.Vector3()
  private gridOpacity = 1
  private focus?: { center: THREE.Vector3; camera: THREE.Vector3 }
  private preview?: Preview
  private shot?: Preview['camera']
  private smoothing = 13
  private frame = EMPTY_FRAME
  private dirty = true
  private hasFramed = false
  private readonly touch = matchMedia('(pointer: coarse)')
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  private axisRotation?: THREE.Quaternion
  private gridEnabled = true

  constructor(private host: HTMLElement, private axis: HTMLElement | undefined, private assets: ParticleAssets,
    captureSize?: CaptureSize) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true })
    this.scene = new SceneRenderer(this.renderer, assets, this.touch.matches ? 2048 : MAX_PARTICLES)
    this.host.append(this.renderer.domElement)
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    if (!captureSize) suppressOrbitContextMenu(this.renderer.domElement)
    this.camera.position.copy(defaultDirection).multiplyScalar(12)
    this.controls = new OrbitControls(this.camera, captureSize ? null : this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = .12
    this.controls.minDistance = .15
    this.controls.maxDistance = 1600
    this.controls.target.set(0, 1, 0)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.controls.addEventListener('start', () => { this.focus = undefined })
    if (captureSize) this.resizeRenderer(captureSize.width, captureSize.height, 1)
    else {
      new ResizeObserver(() => this.resize()).observe(host)
      this.resize()
    }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const budget = this.touch.matches ? Math.max(1, Math.sqrt(1_600_000 / (width * height))) : 2
    this.resizeRenderer(width, height, Math.min(devicePixelRatio, budget, 2))
  }

  private resizeRenderer(width: number, height: number, ratio: number) {
    this.scene.resize(width, height, ratio)
    this.dirty = true
  }

  setPreview(preview: Preview | undefined, fit = false) {
    this.preview = preview
    const shot = preview?.camera
    if (shot && (fit || JSON.stringify(shot) !== JSON.stringify(this.shot))) {
      this.shot = shot
      this.camera.fov = shot.fov
      this.camera.updateProjectionMatrix()
      this.smoothing = shot.smooth
      const target = new THREE.Vector3(...shot.target)
      const camera = new THREE.Vector3(...shot.position)
      if (!shot.smooth || this.reducedMotion.matches) {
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
      for (const trail of this.frame.trails ?? []) for (const position of trailPath(trail)) {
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
    this.scene.grid.scale.setScalar(scale)
    this.scene.grid.material.uniforms.extent.value = scale
    if (!this.hasFramed || this.reducedMotion.matches) {
      this.camera.position.copy(camera)
      this.controls.target.copy(sphere.center)
      this.scene.grid.position.copy(this.gridTarget)
      this.controls.update()
    } else this.focus = { center: sphere.center, camera }
    this.hasFramed = true
    this.dirty = true
  }

  render(delta: number) {
    const fraction = this.reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(.05, delta) * (this.smoothing || 13))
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
      this.scene.grid.visible = this.gridOpacity > .003
      this.scene.grid.material.uniforms.opacity.value = this.gridOpacity
      this.dirty = true
    }
    if (this.scene.grid.position.distanceToSquared(this.gridTarget) > .00001) {
      this.scene.grid.position.lerp(this.gridTarget, fraction)
      this.dirty = true
    }
    if (!this.dirty) return
    this.updateAxis()
    this.scene.draw(this.frame, this.camera, this.controls.target, this.touch.matches)
    this.dirty = false
  }

  get aspect() { return this.camera.aspect }

  supportsCaptureSize({ width, height }: CaptureSize) {
    const gl = this.renderer.getContext()
    const limit = Math.min(this.renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    return Math.max(width, height) <= limit
  }

  captureView(size?: CaptureSize) {
    const canvas = this.renderer.domElement
    const camera = this.camera.clone()
    const target = this.controls.target.clone()
    const gridEnabled = this.gridEnabled
    const gridPosition = this.scene.grid.position.clone()
    if (size) {
      // Keep the original view inside the new frame when its aspect ratio is narrower.
      const aspect = size.width / size.height
      if (aspect < camera.aspect) {
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2)
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) * camera.aspect / aspect))
      }
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      const scale = this.scene.grid.scale.clone()
      const extent = this.scene.grid.material.uniforms.extent.value
      let capture: Viewport | undefined
      return {
        ...size,
        draw: (frame: Frame, copy: (source: HTMLCanvasElement) => void) => {
          if (!capture) {
            capture = new Viewport(document.createElement('div'), undefined, this.assets, size)
            capture.scene.grid.visible = gridEnabled
            capture.scene.grid.position.copy(gridPosition)
            capture.scene.grid.scale.copy(scale)
            capture.scene.grid.material.uniforms.extent.value = extent
          }
          capture.scene.draw(frame, camera, target)
          copy(capture.renderer.domElement)
        },
        dispose: () => {
          capture?.renderer.dispose()
          capture?.renderer.forceContextLoss()
          capture = undefined
        },
      }
    }
    return {
      width: canvas.width, height: canvas.height,
      draw: (frame: Frame, copy: (source: HTMLCanvasElement) => void) => {
        const visible = this.scene.grid.visible
        const opacity = this.scene.grid.material.uniforms.opacity
        const position = this.scene.grid.position.clone()
        this.scene.grid.visible = gridEnabled
        opacity.value = 1
        this.scene.grid.position.copy(gridPosition)
        try {
          this.scene.draw(frame, camera, target)
          copy(canvas)
        } finally {
          // Restore the live frame before the browser can paint the export frame.
          this.scene.grid.visible = visible
          opacity.value = this.gridOpacity
          this.scene.grid.position.copy(position)
          this.scene.draw(this.frame, this.camera, this.controls.target, this.touch.matches)
        }
      },
    }
  }

  private updateAxis() {
    const axesElement = this.axis
    const rotation = this.camera.quaternion
    if (!axesElement || this.axisRotation?.equals(rotation)) return
    this.axisRotation ??= new THREE.Quaternion()
    this.axisRotation.copy(rotation)
    const cameraSpace = rotation.clone().invert()
    const axes: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    axes.forEach((axis, i) => {
      const point = new THREE.Vector3(...axis).applyQuaternion(cameraSpace)
      const row = axesElement.children[i] as HTMLElement
      const radius = Math.hypot(point.x, point.y) * 21
      row.style.setProperty('--angle', Math.atan2(-point.y, point.x) + 'rad')
      row.style.setProperty('--axis-length', radius + 'px')
      row.style.setProperty('--axis-depth', (point.z > 0 ? .64 : .95).toString())
      const text = row.lastElementChild as HTMLElement
      text.style.transform = 'translate(' + (point.x * 25) + 'px,' + (-point.y * 25) + 'px)'
    })
  }
}
