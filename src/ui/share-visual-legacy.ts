import { crc32 } from './share-payload.ts'
import { correctBlock, visitInterleaved } from './share-error-correction.ts'
import type { VisualImage } from './share-visual-code.ts'

const columns = 208
const frameRows = 9
const bytesPerRow = 25
const maxPayloadLength = 2560
const magic = 0x5056
const dataSymbols = 223
const paritySymbols = 32

// Read the original large, high-contrast footer from already shared images.
function blockLengths(length: number): number[] {
  const count = Math.ceil(length / dataSymbols)
  return Array.from({ length: count }, (_, index) => Math.floor((length + index) / count))
}

function rowsForPayload(length: number): number {
  const dataLength = length + 4
  return 2 * frameRows + Math.ceil((dataLength + Math.ceil(dataLength / dataSymbols) * paritySymbols) / bytesPerRow)
}

function isFinderDark(x: number, y: number): boolean {
  return Math.max(Math.abs(x), Math.abs(y)) !== 2
}

function headerX(bit: number, copy: number): number {
  return 24 + ((bit + copy * 7) % 32) * 5
}

type Sample = (x: number, y: number) => number
type Finder = { dx: number; dy: number; threshold: number }

function finderContrast(sample: Sample, centerX: number, centerY: number) {
  let black = 0
  let white = 0
  const values: number[] = []
  for (let y = -3; y <= 3; y++) {
    for (let x = -3; x <= 3; x++) {
      const value = sample(centerX + x, centerY + y)
      values.push(value)
      if (isFinderDark(x, y)) black += value
      else white += value
    }
  }
  black /= 33
  white /= 16
  const contrast = white - black
  if (contrast < 75) return
  const threshold = (white + black) / 2
  const errors = values.filter((value, index) => (value < threshold) !== isFinderDark(index % 7 - 3, Math.floor(index / 7) - 3))
  if (errors.length <= 7) return { threshold, score: contrast - errors.length * 12 }
}

function findMarker(sample: Sample, x: number, y: number): Finder | null {
  let best: Finder | null = null
  let bestScore = -Infinity
  // The full-width footer gives a pitch estimate. Search close to each expected center
  // to recover sub-cell shifts caused by resizing and JPEG ringing.
  for (let dy = -.75; dy <= .75; dy += .25) {
    for (let dx = -.75; dx <= .75; dx += .25) {
      const candidate = finderContrast(sample, x + dx, y + dy)
      if (!candidate) continue
      const score = candidate.score - 10 * Math.hypot(dx, dy)
      if (score <= bestScore) continue
      bestScore = score
      best = { dx, dy, threshold: candidate.threshold }
    }
  }
  return best
}

function calibratedSample(sample: Sample, left: Finder, right: Finder, topLeft = left, topRight = right, rows = 9): Sample {
  return (x, y) => {
    const u = (x - 4) / (columns - 9)
    const v = rows > 9 ? (y - 4) / (rows - 9) : 0
    const dx = (left.dx * (1 - u) + right.dx * u) * (1 - v) + (topLeft.dx * (1 - u) + topRight.dx * u) * v
    const dy = (left.dy * (1 - u) + right.dy * u) * (1 - v) + (topLeft.dy * (1 - u) + topRight.dy * u) * v
    return sample(x + dx, y + dy)
  }
}

function timingTrackMatches(sample: Sample, row: number, threshold: number): boolean {
  let matches = 0
  for (let x = 0; x < columns; x++) {
    if ((sample(x, row) < threshold) === (x % 2 === 1)) matches++
  }
  return matches >= columns * 0.8
}

export function readLegacyShareVisualCode(image: VisualImage): Uint8Array | null {
  const { width, height, data } = image
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < columns * 1.75 || height < 1 || data.length !== width * height * 4) return null
  const cell = width / columns
  const luminance = (x: number, y: number) => {
    const index = (Math.min(height - 1, y) * width + Math.min(width - 1, x)) * 4
    return (data[index] + 2 * data[index + 1] + data[index + 2]) / 4
  }
  const sampleCenter: Sample = (x, y) => {
    const px = Math.max(0, (x + .5) * cell - .5)
    const py = Math.max(0, height - (y + .5) * cell - .5)
    const x0 = Math.floor(px), y0 = Math.floor(py)
    const u = px - x0, v = py - y0
    return (luminance(x0, y0) * (1 - u) + luminance(x0 + 1, y0) * u) * (1 - v) +
      (luminance(x0, y0 + 1) * (1 - u) + luminance(x0 + 1, y0 + 1) * u) * v
  }

  const left = findMarker(sampleCenter, 4, 4)
  const right = findMarker(sampleCenter, columns - 5, 4)
  if (!left || !right) return null
  const threshold = (left.threshold + right.threshold) / 2
  const sampleHeader = calibratedSample(sampleCenter, left, right)

  let header = 0
  for (let bit = 0; bit < 32; bit++) {
    let votes = 0
    for (let copy = 0; copy < 5; copy++) {
      const x = headerX(bit, copy)
      const sum = sampleHeader(x, 2 + copy) + sampleHeader(x + 1, 2 + copy) + sampleHeader(x + 2, 2 + copy)
      if (sum < 3 * threshold) votes++
    }
    header = (header << 1) | Number(votes >= 3)
  }
  const length = header & 0xffff
  if ((header >>> 16) !== magic || !length || length > maxPayloadLength) return null
  const rows = rowsForPayload(length)
  if (rows * cell > height + cell / 2) return null
  const topLeft = findMarker(sampleCenter, 4, rows - 5)
  const topRight = findMarker(sampleCenter, columns - 5, rows - 5)
  if (!topLeft || !topRight) return null
  const sample = calibratedSample(sampleCenter, left, right, topLeft, topRight, rows)
  if (!timingTrackMatches(sample, frameRows - 1, threshold) && !timingTrackMatches(sample, rows - frameRows, threshold)) return null

  const body = new Uint8Array(length + 4)
  const words = blockLengths(body.length).map(size => new Uint8Array(size + paritySymbols))
  const rowThresholds = Float32Array.from({ length: rows - 2 * frameRows }, (_, row) => {
    const y = row + frameRows
    const black = (sample(1, y) + sample(columns - 2, y)) / 2
    const white = (sample(2, y) + sample(columns - 3, y)) / 2
    return white - black >= 60 ? Math.max(threshold - 35, Math.min(threshold + 35, (white + black) / 2)) : threshold
  })
  visitInterleaved(words, (word, index, ordinal) => {
    const row = Math.floor(ordinal / bytesPerRow)
    const y = frameRows + row
    const x = 4 + (ordinal % bytesPerRow) * 8
    let value = 0
    for (let bit = 0; bit < 8; bit++) value = (value << 1) | Number(sample(x + bit, y) < rowThresholds[row])
    word[index] = value
  })
  let offset = 0
  for (const word of words) {
    if (!correctBlock(word, paritySymbols)) return null
    const decoded = word.subarray(0, word.length - paritySymbols)
    body.set(decoded, offset)
    offset += decoded.length
  }
  const result = body.subarray(0, length)
  return crc32(result) === new DataView(body.buffer).getUint32(length) ? result : null
}
