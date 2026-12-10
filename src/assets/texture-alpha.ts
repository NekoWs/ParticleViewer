export type UvRect = [number, number, number, number]

export class TextureAlpha {
  private readonly pixels?: Uint32Array
  private readonly cache = new Map<number, boolean>()
  private readonly width: number
  private readonly height: number
  readonly translucent: boolean
  readonly binary: boolean

  constructor(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number) {
    this.width = width
    this.height = height
    let pixels: Uint32Array | undefined
    let binary = true
    for (let i = 0, alpha = 3; alpha < rgba.length; i++, alpha += 4) {
      if (rgba[alpha] === 255) continue
      if (rgba[alpha] !== 0) binary = false
      pixels ??= new Uint32Array(Math.ceil(width * height / 32))
      pixels[i >>> 5] |= 1 << (i & 31)
    }
    this.pixels = pixels
    this.translucent = pixels !== undefined
    this.binary = binary
  }

  covers(uv: UvRect, linear: boolean) {
    if (!this.pixels) return true
    if (uv[0] === 0 && uv[1] === 0 && uv[2] === 1 && uv[3] === 1) return false
    const [x0, x1] = texelRange(uv[0], uv[2], this.width, linear)
    const [y0, y1] = texelRange(uv[1], uv[3], this.height, linear)
    if (!x0 && !y0 && x1 === this.width - 1 && y1 === this.height - 1) return false
    const key = (((y0 * this.width + x0) * this.height + y1) * this.width + x1)
    let opaque = this.cache.get(key)
    if (opaque === undefined) {
      opaque = this.isOpaque(this.pixels, x0, y0, x1, y1)
      if (this.cache.size === 8192) this.cache.clear()
      this.cache.set(key, opaque)
    }
    return opaque
  }

  private isOpaque(pixels: Uint32Array, x0: number, y0: number, x1: number, y1: number) {
    for (let y = y0; y <= y1; y++) {
      const first = y * this.width + x0, last = y * this.width + x1
      const firstWord = first >>> 5, lastWord = last >>> 5
      const firstMask = -1 << (first & 31), lastMask = -1 >>> (31 - (last & 31))
      if (firstWord === lastWord) {
        if (pixels[firstWord] & firstMask & lastMask) return false
        continue
      }
      if (pixels[firstWord] & firstMask || pixels[lastWord] & lastMask) return false
      for (let word = firstWord + 1; word < lastWord; word++) {
        if (pixels[word]) return false
      }
    }
    return true
  }
}

function texelRange(start: number, end: number, size: number, linear: boolean) {
  const clamp = (value: number) => Math.min(size - 1, Math.max(0, value))
  const low = snap(Math.min(start, end) * size), high = snap(Math.max(start, end) * size)
  if (linear) {
    // Linear filtering can include adjacent texels whose centers lie outside the crop.
    return [clamp(Math.floor(low - .5)), clamp(Math.ceil(high - .5))]
  }
  const first = clamp(Math.floor(low))
  // A texel touching only the upper edge has no area inside a nonempty crop.
  return [first, Math.max(first, clamp(Math.ceil(high) - 1))]
}

function snap(value: number) {
  const integer = Math.round(value)
  return Math.abs(value - integer) < 1e-9 ? integer : value
}
