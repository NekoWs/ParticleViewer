import { sceneCanvas } from '../preview/export-canvas.ts'
import type { Frame } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { decodeSharePayload, decodeVisualSharePayload } from './share-payload.ts'
import { isPng, readSharePng, writeSharePng } from './share-png.ts'
import { readShareVisualCode, shareImageSize } from './share-visual-code.ts'
import { createShareVisualFrame, readShareVisualFrame } from './share-visual-frame.ts'
import { readLegacyShareVisualCode } from './share-visual-legacy.ts'

export async function encodeSharePng(canvas: HTMLCanvasElement, payload: Uint8Array) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png')
  })
  const bytes = writeSharePng(new Uint8Array(await blob.arrayBuffer()), payload)
  return new Blob([bytes], { type: 'image/png' })
}

export function captureShareImage(viewport: Viewport, frame: Frame) {
  const size = shareImageSize(viewport.aspect)
  const view = viewport.captureView(size)
  const shot = sceneCanvas(size.width, size.height)
  try {
    view.draw(frame, shot.draw)
  } finally {
    if ('dispose' in view) view.dispose()
  }
  return shot.canvas
}

export function renderShareImage(shot: HTMLCanvasElement, visualPayload?: Uint8Array | null) {
  const border = visualPayload && createShareVisualFrame(visualPayload, shot)
  if (!border) return { canvas: shot, omittedVisualCode: visualPayload !== undefined }

  const canvas = document.createElement('canvas')
  canvas.width = border.width
  canvas.height = border.height
  const context = canvas.getContext('2d', { alpha: false })!
  const pixels = context.createImageData(border.width, border.height)
  pixels.data.set(border.data)
  context.putImageData(pixels, 0, 0)
  context.drawImage(shot, border.insetX, border.insetY)
  return { canvas, omittedVisualCode: false }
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
    const payload = readShareVisualFrame(pixels) ?? readShareVisualCode(pixels)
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
