import { timecode } from '../ui/timeline.ts'
import { TICKS_PER_SECOND } from './model.ts'

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })!
  return { canvas, context }
}

export function sceneCanvas(width: number, height: number) {
  const { canvas, context } = makeCanvas(width, height)
  return {
    canvas,
    draw(source: HTMLCanvasElement) {
      context.drawImage(source, 0, 0, width, height)
    },
  }
}

export function filmstripCanvas(source: HTMLCanvasElement, shots: number, columns: number) {
  const width = Math.min(320, source.width)
  const height = Math.max(1, Math.round(source.height * width / source.width))
  const pad = 12, gap = 8, offset = 23, rowHeight = height + 56
  const { canvas, context } = makeCanvas(2 * pad + columns * width + (columns - 1) * gap, rowHeight * Math.ceil(shots / columns))
  context.fillStyle = '#0d0f15'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.font = '12px monospace'
  return {
    canvas,
    add(index: number, seconds: number) {
      const left = pad + index % columns * (width + gap)
      const top = rowHeight * Math.floor(index / columns)
      context.fillStyle = '#20232e'
      context.fillRect(left - 4, top + 4, width + 8, rowHeight - 8)
      context.drawImage(source, left, top + offset, width, height)
      context.fillStyle = '#0d0f15'
      for (let dx = 5; dx + 11 <= width; dx += 21) {
        context.fillRect(left + dx, top + 9, 11, 6)
        context.fillRect(left + dx, top + rowHeight - 14, 11, 6)
      }
      context.fillStyle = '#dce0ec'
      context.fillText(timecode(seconds * TICKS_PER_SECOND), left + 4, top + offset + height + 13, width - 4)
    },
  }
}
