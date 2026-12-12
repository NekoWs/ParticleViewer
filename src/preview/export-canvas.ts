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
    context,
    draw(source: HTMLCanvasElement) {
      context.drawImage(source, 0, 0, width, height)
    },
  }
}

export function filmstripFrameSize(width: number, height: number) {
  const scale = Math.min(1, 320 / width, 320 / height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function filmstripTimecode(seconds: number) {
  const [whole, fraction] = seconds.toFixed(6).split('.')
  const total = Number(whole)
  const minutes = String(Math.floor(total / 60)).padStart(2, '0')
  const remainder = String(total % 60).padStart(2, '0')
  return `${minutes}:${remainder}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`
}

const filmstripMargin = 12, filmstripGap = 8, filmstripPadding = 56

export function filmstripOutputSize(frame: { width: number; height: number }, shots: number, columns: number) {
  return {
    width: 2 * filmstripMargin + columns * Math.max(frame.width, 112) + (columns - 1) * filmstripGap,
    height: (frame.height + filmstripPadding) * Math.ceil(shots / columns),
  }
}

export function filmstripCanvas(source: HTMLCanvasElement, shots: number, columns: number,
  frame = filmstripFrameSize(source.width, source.height)) {
  const { width: imageWidth, height } = frame
  const width = Math.max(imageWidth, 112)
  const offset = 23, rowHeight = height + filmstripPadding
  const size = filmstripOutputSize(frame, shots, columns)
  const { canvas, context } = makeCanvas(size.width, size.height)
  context.fillStyle = '#0d0f15'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.font = '12px monospace'
  return {
    canvas,
    add(index: number, seconds: number) {
      const left = filmstripMargin + index % columns * (width + filmstripGap)
      const top = rowHeight * Math.floor(index / columns)
      context.fillStyle = '#20232e'
      context.fillRect(left - 4, top + 4, width + 8, rowHeight - 8)
      context.drawImage(source, left + (width - imageWidth) / 2, top + offset, imageWidth, height)
      context.fillStyle = '#0d0f15'
      for (let dx = 5; dx + 11 <= width; dx += 21) {
        context.fillRect(left + dx, top + 9, 11, 6)
        context.fillRect(left + dx, top + rowHeight - 14, 11, 6)
      }
      context.fillStyle = '#dce0ec'
      context.fillText(filmstripTimecode(seconds), left + 4, top + offset + height + 13, width - 8)
    },
  }
}
