import { LinearFilter, type DataTexture } from 'three'
import type { TextureSample } from '../assets/particle-assets.ts'
import { clamp01, type RGBA } from '../command/appearance.ts'
import type { SceneCanvas } from './render-surface.ts'

export type CanvasContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type SpriteImage = { source: SceneCanvas; x: number; y: number; width: number; height: number; smooth: boolean }

const channel = (value: number) => Math.round(clamp01(value) * 255)

export function tintColor(color: RGBA, light: number, alpha = 1) {
  return `rgba(${channel(color[0] * light)},${channel(color[1] * light)},${channel(color[2] * light)},${clamp01(alpha)})`
}

export function scratchCanvas(width: number, height: number) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export class CanvasSprites {
  private readonly sources = new WeakMap<TextureSample['image'], SceneCanvas>()
  private readonly tints = new Map<string, SpriteImage>()
  private tintPixels = 0

  sample({ image, uv }: TextureSample, color: RGBA, light: number): SpriteImage {
    const smooth = image.texture.magFilter === LinearFilter
    const x = uv[0] * image.width, y = uv[1] * image.height
    const width = (uv[2] - uv[0]) * image.width, height = (uv[3] - uv[1]) * image.height
    let source: SceneCanvas | undefined = image.source ?? this.sources.get(image)
    if (!source) {
      source = scratchCanvas(image.width, image.height)
      const pixels = (image.texture as DataTexture).image.data
      const context = source.getContext('2d') as CanvasContext
      context.putImageData(new ImageData(new Uint8ClampedArray(pixels!), image.width, image.height), 0, 0)
      this.sources.set(image, source)
    }
    const r = channel(color[0] * light)
    const g = channel(color[1] * light)
    const b = channel(color[2] * light)
    if (r === 255 && g === 255 && b === 255) return { source, x, y, width, height, smooth }
    const key = `${image.texture.id}/${uv}/${r},${g},${b}`
    const cached = this.tints.get(key)
    if (cached) return cached

    const scale = Math.min(1, 128 / Math.max(width, height))
    const tw = Math.max(1, Math.ceil(width * scale)), th = Math.max(1, Math.ceil(height * scale))
    const tinted = scratchCanvas(tw, th)
    const context = tinted.getContext('2d', { willReadFrequently: true }) as CanvasContext
    context.imageSmoothingEnabled = smooth
    context.drawImage(source, x, y, width, height, 0, 0, tw, th)
    const pixels = context.getImageData(0, 0, tw, th)
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] *= r / 255
      pixels.data[i + 1] *= g / 255
      pixels.data[i + 2] *= b / 255
    }
    context.putImageData(pixels, 0, 0)
    if (this.tints.size >= 512 || this.tintPixels + tw * th > 2_097_152) {
      this.tints.clear()
      this.tintPixels = 0
    }
    const sprite = { source: tinted, x: 0, y: 0, width: tw, height: th, smooth }
    this.tints.set(key, sprite)
    this.tintPixels += tw * th
    return sprite
  }
}
