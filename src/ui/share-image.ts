import { sceneCanvas } from '../preview/export-canvas.ts'
import type { Frame } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { decodeSharePayload, decodeVisualSharePayload, encodeSharePayload, prepareVisualSharePayload, type ShareState } from './share-payload.ts'
import { validOutputSize, type OutputSize } from './output-size.ts'
import { isPng, readSharePng, writeSharePng } from './share-png.ts'
import { readShareVisualCode } from './share-visual-code.ts'
import { readShareVisualFrame } from './share-visual-frame.ts'
import { readShareRails, shareRails } from './share-visual-rails.ts'
import { readLegacyShareVisualCode } from './share-visual-legacy.ts'

export async function encodeSharePng(canvas: HTMLCanvasElement, payload: Uint8Array) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png')
  })
  const bytes = writeSharePng(new Uint8Array(await blob.arrayBuffer()), payload)
  return new Blob([bytes], { type: 'image/png' })
}

/** Capture the visible frame and both representations of its state before playback can advance. */
export async function captureSharePng({ viewport, frame }: { viewport: Viewport; frame: Frame },
  state: ShareState, size: OutputSize, visualCode = false) {
  if (!validOutputSize(size) || !viewport.supportsCaptureSize(size)) return null
  const payload = encodeSharePayload(state)
  const visual = visualCode ? prepareVisualSharePayload(state) : undefined
  const { canvas, omittedVisualCode } = captureShareImage(viewport, frame, size, visual)
  const blob = await encodeSharePng(canvas, payload)
  return { blob, omittedVisualCode, width: canvas.width, height: canvas.height }
}

export function captureShareImage(viewport: Viewport, frame: Frame, size: OutputSize,
  visualPayload?: Uint8Array | null) {
  const rails = visualPayload && shareRails(visualPayload, size)
  const x = rails?.vertical ? rails.inset : 0
  const y = rails && !rails.vertical ? rails.inset : 0
  const inner = { width: size.width - 2 * x, height: size.height - 2 * y }
  const view = viewport.captureView(inner)
  const shot = sceneCanvas(size.width, size.height)
  const ctx = shot.context
  try {
    view.draw(frame, source => ctx.drawImage(source, x, y, inner.width, inner.height))
  } finally {
    if ('dispose' in view) view.dispose()
  }
  if (rails) {
    // The encoded strips are part of the requested resolution. Only the strips
    // are scaled. The scene itself was rendered with the inner camera aspect.
    const long = Math.max(size.width, size.height)
    const short = Math.min(size.width, size.height)
    rails.strips.forEach((strip, i) => {
      const tile = sceneCanvas(strip.width, strip.height)
      const pixels = tile.context.createImageData(strip.width, strip.height)
      pixels.data.set(strip.data)
      tile.context.putImageData(pixels, 0, 0)
      ctx.save()
      if (rails.vertical) ctx.transform(0, 1, 1, 0, 0, 0)
      if (!i) ctx.transform(1, 0, 0, -1, 0, rails.inset)
      else ctx.translate(0, short - rails.inset)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(tile.canvas, 0, 0, long, rails.inset)
      ctx.restore()
    })
  }
  return { canvas: shot.canvas, omittedVisualCode: visualPayload !== undefined && !rails }
}

export async function readShareImage(file: File) {
  if (isPng(new Uint8Array(await file.slice(0, 8).arrayBuffer()))) {
    const metadata = readSharePng(new Uint8Array(await file.arrayBuffer()))
    const state = metadata && decodeSharePayload(metadata)
    if (state) return state
  }
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 3072 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    const payload = readShareRails(pixels) ?? readShareVisualFrame(pixels) ?? readShareVisualCode(pixels)
    if (payload) return decodeVisualSharePayload(payload)
    const legacy = readLegacyShareVisualCode(pixels)
    return legacy && decodeSharePayload(legacy)
  } finally {
    image.close()
  }
}

export function downloadBlob(parent: HTMLElement, blob: Blob, name: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name
  parent.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
