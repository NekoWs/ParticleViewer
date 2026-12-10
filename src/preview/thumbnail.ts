import { PerspectiveCamera, Sphere, Vector3 } from 'three'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import type { CameraShot } from '../command/local.ts'
import type { Frame, Preview } from './model.ts'
import { renderSurface, type SceneCanvas } from './render-surface.ts'
import { sceneBounds } from './scene-bounds.ts'

export const thumbnailSize = { width: 300, height: 168 } as const

export function thumbnailShot(model: Preview, frame: Frame): CameraShot {
  if (model.camera) return model.camera
  const { center, radius } = sceneBounds(model, frame).getBoundingSphere(new Sphere())
  const camera = new Vector3(.66, .70, 1).normalize().multiplyScalar(Math.max(4.8, radius * 3.8)).add(center)
  return { position: camera.toArray(), target: center.toArray(), fov: 38, smooth: 0 }
}

export class ThumbnailRenderer<C extends SceneCanvas> {
  private readonly surface: ReturnType<typeof renderSurface<C>>
  private readonly camera = new PerspectiveCamera(38, thumbnailSize.width / thumbnailSize.height, .02, 20000)
  private readonly target = new Vector3()
  private shot?: CameraShot

  constructor(createCanvas: () => C, assets: ParticleAssets) {
    this.surface = renderSurface(createCanvas, assets)
    this.surface.scene.resize(thumbnailSize.width, thumbnailSize.height)
  }

  get canvas() { return this.surface.canvas }

  draw(frame: Frame, shot: CameraShot) {
    if (shot !== this.shot) {
      this.shot = shot
      this.camera.fov = shot.fov
      this.camera.updateProjectionMatrix()
      this.target.fromArray(shot.target)
      this.camera.position.fromArray(shot.position)
      this.camera.lookAt(this.target)
    }
    this.surface.scene.draw(frame, this.camera, this.target)
  }
}
