import { Box3, PerspectiveCamera, Sphere, Vector3, WebGLRenderer } from 'three'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import type { CameraShot } from '../command/local.ts'
import type { Frame, Preview } from './model.ts'
import { SceneRenderer } from './scene-renderer.ts'

export const thumbnailSize = { width: 300, height: 168 } as const

export function thumbnailShot(model: Preview): CameraShot {
  if (model.camera) return model.camera
  const bounds = new Box3()
  const vector = new Vector3()
  for (const position of model.bounds) bounds.expandByPoint(vector.fromArray(position))
  if (bounds.isEmpty()) bounds.expandByPoint(vector.fromArray(model.anchor))
  const { center, radius } = bounds.getBoundingSphere(new Sphere())
  const camera = new Vector3(.66, .70, 1).normalize().multiplyScalar(Math.max(4.8, radius * 3.8)).add(center)
  return { position: camera.toArray(), target: center.toArray(), fov: 38, smooth: 0 }
}

export class ThumbnailRenderer {
  private readonly scene: SceneRenderer
  private readonly camera = new PerspectiveCamera(38, thumbnailSize.width / thumbnailSize.height, .02, 20000)
  private readonly target = new Vector3()
  private shot?: CameraShot

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, assets: ParticleAssets, context?: WebGL2RenderingContext) {
    const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true, premultipliedAlpha: true })
    this.scene = new SceneRenderer(renderer, assets)
    this.scene.grid.visible = false
    this.scene.resize(thumbnailSize.width, thumbnailSize.height)
  }

  draw(frame: Frame, shot: CameraShot) {
    if (shot !== this.shot) {
      this.shot = shot
      this.camera.fov = shot.fov
      this.camera.updateProjectionMatrix()
      this.target.fromArray(shot.target)
      this.camera.position.fromArray(shot.position)
      this.camera.lookAt(this.target)
    }
    this.scene.draw(frame, this.camera, this.target)
  }
}
