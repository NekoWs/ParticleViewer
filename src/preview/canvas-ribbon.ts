import { LinearFilter, type DataTexture } from 'three'
import type { TextureSample } from '../assets/particle-assets.ts'
import { mix } from '../command/appearance.ts'
import { scratchCanvas, type CanvasContext } from './canvas-sprites.ts'
import { MIN_PARTICLE_ALPHA, type Point } from './model.ts'

type Corner = { x: number; y: number; depth: number }
export type RibbonCorners = [Corner, Corner, Corner, Corner]
type Vertex = Corner & { end: number; across: number }
type Column = { rgba: Float32Array; linear: boolean }

export class CanvasRibbons {
  private readonly canvas = scratchCanvas(1, 1)
  private readonly context = this.canvas.getContext('2d') as CanvasContext
  private pixels = this.context.createImageData(1, 1)
  private readonly columns = new WeakMap<TextureSample['image'], Map<number, Column>>()

  draw(target: CanvasContext, [a, b, c, d]: RibbonCorners, from: Point, to: Point, texture: TextureSample,
    white: boolean, firstGain: number, lastGain: number, emission: boolean) {
    const x = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x, d.x) - .5))
    const y = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y, d.y) - .5))
    const width = Math.min(target.canvas.width, Math.floor(Math.max(a.x, b.x, c.x, d.x) + .5)) - x
    const height = Math.min(target.canvas.height, Math.floor(Math.max(a.y, b.y, c.y, d.y) + .5)) - y
    if (width <= 0 || height <= 0) return
    if (width > this.pixels.width || height > this.pixels.height) {
      this.canvas.width = Math.max(this.pixels.width, width)
      this.canvas.height = Math.max(this.pixels.height, height)
      this.pixels = this.context.createImageData(this.canvas.width, this.canvas.height)
    }

    const { data, width: stride } = this.pixels
    for (let row = 0; row < height; row++) data.fill(0, row * stride * 4, (row * stride + width) * 4)
    const [u0, v0, u1, v1] = texture.uv
    const column = white ? undefined : this.column(texture.image, (u0 + u1) * .5)
    const textureHeight = texture.image.height
    const [left, right, farLeft, farRight] = [
      { ...a, end: 0, across: 1 }, { ...b, end: 0, across: 0 },
      { ...c, end: 1, across: 1 }, { ...d, end: 1, across: 0 },
    ]

    triangle(left, right, farLeft)
    triangle(farLeft, right, farRight)
    target.globalAlpha = 1
    this.context.putImageData(this.pixels, 0, 0, 0, 0, width, height)
    target.drawImage(this.canvas, 0, 0, width, height, x, y, width, height)

    function triangle(a: Vertex, b: Vertex, c: Vertex) {
      let ab = edge(a, b), bc = edge(b, c), ca = edge(c, a)
      const area = evaluate(ab, c.x, c.y)
      if (!area) return
      if (area < 0) {
        ab = edge(b, a)
        bc = edge(c, b)
        ca = edge(a, c)
      }
      const aDepth = 1 / a.depth, bDepth = 1 / b.depth, cDepth = 1 / c.depth
      const edges = [ab, bc, ca]
      const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - y - .5))
      const bottom = Math.min(height, Math.floor(Math.max(a.y, b.y, c.y) - y + .5))
      for (let row = top; row < bottom; row++) {
        const py = y + row + .5
        let left = 0, right = width
        for (const edge of edges) {
          if (!edge.x) continue
          const boundary = -(edge.y * py + edge.base) / edge.x - x
          if (edge.x > 0) left = Math.max(left, Math.floor(boundary - .5))
          else right = Math.min(right, Math.ceil(boundary + .5))
        }
        for (let col = left; col < right; col++) {
          const px = x + col + .5
          const wa = evaluate(bc, px, py), wb = evaluate(ca, px, py), wc = evaluate(ab, px, py)
          if (!covered(wa, bc) || !covered(wb, ca) || !covered(wc, ab)) continue
          const pa = wa * aDepth, pb = wb * bDepth, pc = wc * cDepth
          const sum = pa + pb + pc
          const t = (a.end * pa + b.end * pb + c.end * pc) / sum
          let alpha = mix(from.color[3], to.color[3], t)
          let lower = 0, upper = 0, fraction = 0
          if (column) {
            const across = (a.across * pa + b.across * pb + c.across * pc) / sum
            const v = mix(v0, v1, across) * textureHeight - (column.linear ? .5 : 0)
            const firstRow = Math.floor(v)
            lower = texel(firstRow, textureHeight) * 4
            upper = texel(firstRow + 1, textureHeight) * 4
            fraction = column.linear ? v - firstRow : 0
            alpha *= mix(column.rgba[lower + 3], column.rgba[upper + 3], fraction) / 255
          }
          if (alpha <= MIN_PARTICLE_ALPHA) continue
          const start = (row * stride + col) * 4
          const gain = emission ? mix(firstGain, lastGain, t) : 1
          for (let channel = 0; channel < 3; channel++) {
            const rgb = emission ? mix(from.color[channel], to.color[channel], t)
              : mix(from.color[channel] * firstGain, to.color[channel] * lastGain, t)
            const texel = column ? mix(column.rgba[lower + channel], column.rgba[upper + channel], fraction) : 255
            data[start + channel] = rgb * texel * gain
          }
          data[start + 3] = Math.max(1, alpha * 255)
        }
      }
    }
  }

  private column(image: TextureSample['image'], u: number) {
    let columns = this.columns.get(image)
    if (!columns) this.columns.set(image, columns = new Map())
    const existing = columns.get(u)
    if (existing) return existing
    const { width, height } = image
    const linear = image.texture.magFilter === LinearFilter
    const x = u * width - (linear ? .5 : 0)
    const start = Math.floor(x), left = texel(start, width), right = linear ? texel(start + 1, width) : left
    const fraction = linear ? x - start : 0
    const source = image.source?.getContext('2d')?.getImageData(left, 0, right - left + 1, height)
    const bits = source?.data ?? (image.texture as DataTexture).image.data!
    const stride = (source?.width ?? width) * 4
    const first = source ? 0 : left * 4
    const rgba = new Float32Array(height * 4)
    for (let row = 0; row < height; row++) {
      for (let channel = 0; channel < 4; channel++) {
        const index = row * stride + first + channel
        rgba[row * 4 + channel] = mix(bits[index], bits[index + (right - left) * 4], fraction)
      }
    }
    const column = { rgba, linear }
    if (columns.size === 16) columns.clear()
    columns.set(u, column)
    return column
  }
}

function texel(index: number, size: number) {
  return Math.max(0, Math.min(size - 1, index))
}

// Adjacent triangles traverse their common edge in opposite directions. Use a
// half-open edge rule so each pixel center is blended once, including at a join.
function edge(a: Corner, b: Corner) {
  return { x: a.y - b.y, y: b.x - a.x, base: a.x * b.y - b.x * a.y,
    include: a.y > b.y || a.y === b.y && a.x < b.x }
}

function evaluate(line: ReturnType<typeof edge>, x: number, y: number) {
  return line.x * x + line.y * y + line.base
}

function covered(value: number, line: ReturnType<typeof edge>) {
  return value > 0 || value === 0 && line.include
}
