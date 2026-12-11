import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { suppressOrbitContextMenu } from './orbit-context-menu.ts'
import { MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import type { ShareCamera } from '../ui/share-payload.ts'
import { renderSurface, type SceneBackground, type SceneGrid, type SceneSize } from './render-surface.ts'
import { sceneBounds } from './scene-bounds.ts'
import { EMPTY_FRAME, type Frame, type Preview } from './model.ts'

const defaultDirection = new THREE.Vector3(0.66, 0.70, 1).normalize()
const createCanvas = () => document.createElement('canvas')

export class Viewport {
  private readonly surface: ReturnType<typeof renderSurface<HTMLCanvasElement>>
  private camera = new THREE.PerspectiveCamera(38, 1, .02, 20000)
  private controls: OrbitControls
  private gridTarget = new THREE.Vector3()
  private grid: SceneGrid = { position: new THREE.Vector3(), scale: 36, opacity: 1, visible: true }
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
  private readonly oit = new URLSearchParams(location.search).get('transparency') === 'oit'

  constructor(private host: HTMLElement, private axis: HTMLElement | undefined, private assets: ParticleAssets,
    private readonly options: { background?: SceneBackground; orbitOnly?: boolean } = {}) {
    this.surface = renderSurface(createCanvas, assets, {
      batchSize: this.touch.matches ? 2048 : MAX_PARTICLES,
      depthWriteCutouts: this.touch.matches,
      oit: this.oit,
      background: this.options.background,
    })
    const { canvas, mode } = this.surface
    this.host.dataset.renderer = mode
    this.host.append(canvas)
    canvas.setAttribute('aria-hidden', 'true')
    suppressOrbitContextMenu(canvas)
    this.camera.position.copy(defaultDirection).multiplyScalar(12)
    this.controls = new OrbitControls(this.camera, canvas)
    if (options.orbitOnly) {
      // Embedded drawings can rotate without trapping page scroll or losing the subject.
      this.controls.enableZoom = false
      this.controls.enablePan = false
    }
    this.controls.enableDamping = true
    this.controls.dampingFactor = .12
    this.controls.minDistance = .15
    this.controls.maxDistance = 1600
    this.controls.target.set(0, 1, 0)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.controls.addEventListener('start', () => { this.focus = undefined })
    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    const budget = this.touch.matches ? Math.max(1, Math.sqrt(1_600_000 / (width * height))) : 2
    this.surface.scene.resize(width, height, Math.min(devicePixelRatio, budget, 2))
    this.dirty = true
  }

  setPreview(preview: Preview | undefined, fit = false, framing?: Frame, camera?: ShareCamera) {
    this.preview = preview
    const shot = preview?.camera
    if (camera) {
      this.shot = shot
      this.focus = undefined
      this.smoothing = shot?.smooth ?? 13
      // Clear pending orbit inertia before applying the imported pose.
      this.controls.enableDamping = false
      this.controls.update()
      const [x, y, z, tx, ty, tz, fov] = camera
      this.camera.position.set(x, y, z)
      this.controls.target.set(tx, ty, tz)
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
      this.controls.update()
      this.controls.enableDamping = true
      this.hasFramed = true
      this.dirty = true
    } else if (shot && (fit || JSON.stringify(shot) !== JSON.stringify(this.shot))) {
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
      this.fit(false, framing ?? EMPTY_FRAME)
    }
  }

  setFrame(frame: Frame) {
    this.frame = frame
    this.dirty = true
  }

  setGrid(enabled: boolean) {
    this.gridEnabled = enabled
    if (!this.hasFramed) {
      this.grid.visible = enabled
      this.grid.opacity = Number(enabled)
    }
    this.dirty = true
  }

  fit(reset: boolean, frame = this.frame) {
    if (!this.preview) return
    this.camera.fov = 38
    this.camera.updateProjectionMatrix()
    this.smoothing = 13
    const box = sceneBounds(this.preview, frame)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const direction = reset || !this.hasFramed ? defaultDirection.clone() : this.camera.position.clone().sub(this.controls.target).normalize()
    const halfAngle = THREE.MathUtils.degToRad(this.camera.fov / 2)
    const visibleAngle = Math.min(halfAngle, Math.atan(Math.tan(halfAngle) * this.camera.aspect))
    const distance = Math.max(4.8, Math.min(1500, sphere.radius * 1.10 / Math.sin(visibleAngle)))
    const camera = sphere.center.clone().addScaledVector(direction, distance)
    const scale = Math.max(13, sphere.radius * 4)
    this.gridTarget.set(sphere.center.x, Math.min(0, box.min.y - Math.max(.18, sphere.radius * .1)), sphere.center.z)
    this.grid.scale = scale
    if (!this.hasFramed || this.reducedMotion.matches) {
      this.camera.position.copy(camera)
      this.controls.target.copy(sphere.center)
      this.grid.position.copy(this.gridTarget)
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
    if (Math.abs(this.grid.opacity - goal) > .002) {
      this.grid.opacity = THREE.MathUtils.lerp(this.grid.opacity, goal, fraction)
      this.grid.visible = this.grid.opacity > .003
      this.dirty = true
    }
    if (this.grid.position.distanceToSquared(this.gridTarget) > .00001) {
      this.grid.position.lerp(this.gridTarget, fraction)
      this.dirty = true
    }
    if (!this.dirty) return
    this.updateAxis()
    this.surface.scene.draw(this.frame, this.camera, this.controls.target, this.grid, this.touch.matches)
    this.dirty = false
  }

  get aspect() { return this.camera.aspect }
  get mode() { return this.surface.mode }

  cameraPose(): ShareCamera {
    const { position, fov } = this.camera
    const { target } = this.controls
    return [position.x, position.y, position.z, target.x, target.y, target.z, fov]
  }

  supportsCaptureSize(size: SceneSize) {
    return this.surface.scene.supportsCaptureSize(size)
  }

  captureView(size?: SceneSize) {
    const { canvas, scene } = this.surface
    const camera = this.camera.clone()
    const target = this.controls.target.clone()
    const grid = { ...this.grid, position: this.grid.position.clone(), opacity: 1, visible: this.gridEnabled }
    if (size) {
      // Keep the original view inside the new frame when its aspect ratio is narrower.
      const aspect = size.width / size.height
      if (aspect < camera.aspect) {
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2)
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) * camera.aspect / aspect))
      }
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      let capture: typeof this.surface | undefined
      return {
        ...size,
        draw: (frame: Frame, copy: (source: HTMLCanvasElement) => void) => {
          if (!capture) {
            capture = renderSurface(createCanvas, this.assets, {
              cpu: this.mode === 'cpu',
              oit: this.oit,
              background: this.options.background,
              batchSize: this.touch.matches ? 2048 : MAX_PARTICLES,
            })
            capture.scene.resize(size.width, size.height)
          }
          capture.scene.draw(frame, camera, target, grid)
          copy(capture.canvas)
        },
        dispose: () => {
          capture?.scene.dispose()
          capture = undefined
        },
      }
    }
    return {
      width: canvas.width, height: canvas.height,
      draw: (frame: Frame, copy: (source: HTMLCanvasElement) => void) => {
        try {
          scene.draw(frame, camera, target, grid)
          copy(canvas)
        } finally {
          // Restore the live frame before the browser can paint the export frame.
          scene.draw(this.frame, this.camera, this.controls.target, this.grid, this.touch.matches)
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
