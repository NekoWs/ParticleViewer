import { ParticleAssets } from '../assets/particle-assets.ts'
import { builtinTextures } from '../assets/texture-reference.ts'
import type { CameraShot } from '../command/local.ts'
import { parseCommand } from '../command/parse.ts'
import { createPreview } from '../preview/create-preview.ts'
import type { Frame, Point, Preview } from '../preview/model.ts'
import { thumbnailShot, thumbnailSize, ThumbnailRenderer } from '../preview/thumbnail.ts'

export type ThumbnailRequest = { id: string; command: string; poster: number; elapsed?: number }
export type ThumbnailResult = { bitmap: ImageBitmap } | { frame: Frame; shot: CameraShot } | { failed: true }

let current: { id: string; preview: Preview; shot: CameraShot } | undefined
let surface: { canvas: OffscreenCanvas; renderer: ThumbnailRenderer } | undefined
if (typeof OffscreenCanvas === 'function') {
  try {
    const canvas = new OffscreenCanvas(thumbnailSize.width, thumbnailSize.height)
    const context = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
    if (context) surface = { canvas, renderer: new ThumbnailRenderer(canvas, new ParticleAssets(() => {}), context) }
  } catch { /* A main-thread renderer can consume the simulated frames instead. */ }
}

self.onmessage = (event: MessageEvent<ThumbnailRequest>) => {
  const { id, command, poster, elapsed } = event.data
  try {
    let posterFrame: Frame | undefined
    if (current?.id !== id) {
      const parsed = parseCommand(command).command
      if (!parsed) throw Error('Invalid example')
      const preview = createPreview(parsed)
      posterFrame = preview.frame(poster)
      current = { id, preview, shot: thumbnailShot(preview, posterFrame) }
    }
    const { preview, shot } = current
    const start = Math.max(0, poster - 15)
    const length = Math.max(1, Math.min(78, preview.duration - start))
    const tick = elapsed === undefined ? poster : start + (poster - start + elapsed) % length
    const frame = (tick === poster ? posterFrame : undefined) ?? preview.frame(tick)
    if (surface && preview.textures?.every(name => (builtinTextures as readonly string[]).includes(name)) !== false) {
      try {
        surface.renderer.draw(frame, shot)
        const bitmap = surface.canvas.transferToImageBitmap()
        self.postMessage({ bitmap } satisfies ThumbnailResult, { transfer: [bitmap] })
        return
      } catch { surface = undefined }
    }
    removeFormulas(frame)
    self.postMessage({ frame, shot } satisfies ThumbnailResult)
  } catch {
    self.postMessage({ failed: true } satisfies ThumbnailResult)
  }
}

// Texture and geometry rendering only need the values already calculated for each point.
function removeFormulas(frame: Frame) {
  const clean = (point: Point) => {
    if (point.look.colorFormula) point.look = { ...point.look, colorFormula: undefined }
  }
  frame.points.forEach(clean)
  for (const segment of frame.segments) {
    clean(segment.from)
    clean(segment.to)
    if ('edge' in segment) segment.edge.forEach(clean)
  }
  for (const trail of frame.trails ?? []) clean(trail.point)
}
