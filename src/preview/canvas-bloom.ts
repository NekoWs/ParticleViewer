import { scratchCanvas, type CanvasContext } from './canvas-sprites.ts'

const taps = [[0, .227027], [1.384615, .276216], [-1.384615, .276216],
  [3.230769, .085270], [-3.230769, .085270], [6, .025], [-6, .025]] as const

export class CanvasBloom {
  private readonly source = scratchCanvas(1, 1)
  private readonly sourceContext = this.source.getContext('2d') as CanvasContext
  private readonly half = scratchCanvas(1, 1)
  private readonly halfContext = this.half.getContext('2d', { willReadFrequently: true }) as CanvasContext
  private input = new Float32Array(0)
  private horizontal = new Float32Array(0)
  private vertical = new Float32Array(0)

  begin(width: number, height: number) {
    if (this.source.width !== width || this.source.height !== height || !this.input.length) {
      this.source.width = width
      this.source.height = height
      this.half.width = Math.ceil(width / 2)
      this.half.height = Math.ceil(height / 2)
      const size = this.half.width * this.half.height * 3
      this.input = new Float32Array(size)
      this.horizontal = new Float32Array(size)
      this.vertical = new Float32Array(size)
    } else this.sourceContext.clearRect(0, 0, width, height)
    return this.sourceContext
  }

  composite(target: CanvasContext, exposure: number) {
    const { width, height } = this.half
    this.halfContext.globalCompositeOperation = 'copy'
    this.halfContext.drawImage(this.source, 0, 0, width, height)
    const pixels = this.halfContext.getImageData(0, 0, width, height).data
    // Blur premultiplied RGB in floats. Repeated 8-bit blends round each tap
    // upward and can visibly brighten the residual emission behind a nearly opaque layer.
    for (let src = 0, dst = 0; src < pixels.length; src += 4, dst += 3) {
      const alpha = pixels[src + 3] / 255
      for (let c = 0; c < 3; c++) this.input[dst + c] = pixels[src + c] * alpha
    }
    blur(this.input, this.horizontal, width, height, true)
    blur(this.horizontal, this.vertical, width, height, false)

    const output = target.getImageData(0, 0, this.source.width, this.source.height)
    for (let y = 0, dst = 0; y < output.height; y++) {
      const sy = Math.max(0, (y + .5) * height / output.height - .5)
      const row = Math.floor(sy), bottom = Math.min(row + 1, height - 1), fy = sy - row
      for (let x = 0; x < output.width; x++, dst += 4) {
        const sx = Math.max(0, (x + .5) * width / output.width - .5)
        const col = Math.floor(sx), right = Math.min(col + 1, width - 1), fx = sx - col
        const a = (row * width + col) * 3, b = (row * width + right) * 3
        const c = (bottom * width + col) * 3, d = (bottom * width + right) * 3
        for (let channel = 0; channel < 3; channel++) {
          const top = this.vertical[a + channel] * (1 - fx) + this.vertical[b + channel] * fx
          const low = this.vertical[c + channel] * (1 - fx) + this.vertical[d + channel] * fx
          output.data[dst + channel] += (top * (1 - fy) + low * fy) * exposure
        }
      }
    }
    target.putImageData(output, 0, 0)
  }
}

function blur(input: Float32Array, output: Float32Array, width: number, height: number, horizontal: boolean) {
  const length = horizontal ? width : height
  const stride = horizontal ? 3 : width * 3
  const lines = horizontal ? height : width
  const lineStride = horizontal ? width * 3 : 3
  output.fill(0)
  for (let at = 0; at < length; at++) {
    for (const [offset, weight] of taps) {
      const position = Math.min(length - 1, Math.max(0, at + offset))
      const start = Math.floor(position), end = Math.min(start + 1, length - 1), fraction = position - start
      const first = weight * (1 - fraction), second = weight * fraction
      for (let line = 0; line < lines; line++) {
        const base = line * lineStride
        const dst = base + at * stride, a = base + start * stride, b = base + end * stride
        for (let c = 0; c < 3; c++) output[dst + c] += input[a + c] * first + input[b + c] * second
      }
    }
  }
}
