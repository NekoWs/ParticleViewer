import { sceneCanvas } from '../preview/export-canvas.ts'
import type { Frame } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { decodeSharePayload } from './share-payload.ts'
import { isPng, readSharePng, writeSharePng } from './share-png.ts'
import { createShareVisualCode, readShareVisualCode } from './share-visual-code.ts'

export async function encodeSharePng(canvas: HTMLCanvasElement, payload: Uint8Array) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png')
  })
  const bytes = writeSharePng(new Uint8Array(await blob.arrayBuffer()), payload)
  return new Blob([bytes], { type: 'image/png' })
}

export function renderShareImage(viewport: Viewport, frame: Frame, payload: Uint8Array, withVisualCode: boolean) {
  const size = viewport.aspect < 1 ? { width: 720, height: 1280 } : { width: 1280, height: 720 }
  const view = viewport.captureView(size)
  const shot = sceneCanvas(size.width, size.height)
  try {
    view.draw(frame, shot.draw)
  } finally {
    if ('dispose' in view) view.dispose()
  }
  const footer = withVisualCode ? createShareVisualCode(payload, size.width) : null
  if (!footer) return { canvas: shot.canvas, omittedVisualCode: withVisualCode }

  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height + footer.height
  const context = canvas.getContext('2d', { alpha: false })!
  context.drawImage(shot.canvas, 0, 0)
  const pixels = context.createImageData(footer.width, footer.height)
  pixels.data.set(footer.data)
  context.putImageData(pixels, 0, size.height)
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
    const payload = readShareVisualCode(context.getImageData(0, 0, canvas.width, canvas.height))
    return payload && decodeSharePayload(payload)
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
