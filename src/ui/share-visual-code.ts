import { correctBlock, encodeBlock, visitInterleaved } from './share-error-correction.ts'
import { crc32 } from './share-payload.ts'

export interface VisualImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

const landscape = { width: 1280, height: 720, maxTrim: 96 }
const portrait = { width: 720, height: 1280, maxTrim: 128 }
export const margin = 20
export const padding = 9
export const pitch = 5
const parity = 24
const syncWord = 0xd6b1
const syncBits = 16
const frameBytes = 6 // 2 bytes for payload size and 4 for CRC32.
const slate = [0x10, 0x13, 0x1e] as const
const separator = [0x1e, 0x24, 0x36] as const
const dot = [0x2b, 0x34, 0x4c] as const
type Color = readonly [number, number, number]

export function shareImageSize(aspect: number) {
  return aspect < 1 ? portrait : landscape
}

const columnCount = (width: number) => (width - margin * 2) / pitch
export const trimHeight = (dataRows: number) => 2 * padding + (dataRows + 1) * pitch
const trimRows = (height: number) => Math.round((height - trimHeight(0)) / pitch)
const blockCount = (encodedBytes: number) => Math.ceil(encodedBytes / 255)
const payloadCapacity = (bytes: number) => bytes - blockCount(bytes) * parity - frameBytes

function payloadRows(length: number, bytesPerRow: number, maxTrim: number) {
  for (let rows = 1; trimHeight(rows) <= maxTrim; rows++) {
    if (length <= payloadCapacity(rows * bytesPerRow)) return rows
  }
  return 0
}

export function visualBandCapacity(width: number, maxTrim: number) {
  let capacity = 0
  for (let rows = 1; trimHeight(rows) <= maxTrim; rows++) {
    capacity = Math.max(capacity, payloadCapacity(rows * columnCount(width) / 8))
  }
  return capacity
}

export function visualBandHeight(height: number, maxTrim: number) {
  const rows = trimRows(height)
  const rounded = trimHeight(rows)
  return rows > 0 && rounded <= maxTrim ? rounded : 0
}

export function maxVisualBandHeight(maxTrim: number) {
  return trimHeight(Math.floor((maxTrim - trimHeight(0)) / pitch))
}

function wordsForRows(encodedBytes: number) {
  const count = blockCount(encodedBytes)
  return Array.from({ length: count }, (_, i) => new Uint8Array(Math.floor((encodedBytes + i) / count)))
}

function isClockDot(column: number): boolean {
  return column < syncBits
    ? Boolean(syncWord & 1 << (syncBits - 1 - column))
    : column % 2 === 1
}

export function createShareVisualCode(payload: Uint8Array, width: number, maxTrim?: number): VisualImage | null {
  const layout = width === portrait.width ? portrait : landscape
  if (layout.width !== width || !payload.length) return null
  return createVisualBand(payload, width, maxTrim ?? layout.maxTrim)
}

export function createVisualBand(payload: Uint8Array, width: number, maxTrim: number, ink: Color = dot): VisualImage | null {
  const columns = columnCount(width)
  const bytesPerRow = columns / 8
  if (!Number.isInteger(bytesPerRow) || columns <= syncBits || !payload.length || payload.length > 65535) return null
  const rows = payloadRows(payload.length, bytesPerRow, maxTrim)
  if (!rows) return null

  const encodedBytes = rows * bytesPerRow
  const blocks = wordsForRows(encodedBytes)
  const body = new Uint8Array(encodedBytes - blocks.length * parity)
  const header = new DataView(body.buffer)
  header.setUint16(0, payload.length)
  body.set(payload, 2)
  header.setUint32(payload.length + 2, crc32(body.subarray(0, payload.length + 2)))
  let offset = 0
  const words = blocks.map(block => {
    const end = offset + block.length - parity
    const word = encodeBlock(body.subarray(offset, end), parity)
    offset = end
    return word
  })

  const height = trimHeight(rows)
  const data = new Uint8ClampedArray(width * height * 4)
  function paint(left: number, top: number, rectWidth: number, rectHeight: number, [r, g, b]: Color) {
    for (let y = top; y < top + rectHeight; y++) {
      for (let x = left; x < left + rectWidth; x++) {
        const index = (y * width + x) * 4
        data[index] = r
        data[index + 1] = g
        data[index + 2] = b
        data[index + 3] = 255
      }
    }
  }
  function drawDot(column: number, row: number) {
    paint(margin + column * pitch + 1, padding + row * pitch + 1, 3, 3, ink)
  }

  paint(0, 0, width, height, slate)
  paint(margin, 0, width - 2 * margin, 1, separator)
  for (let column = 0; column < columns; column++) if (isClockDot(column)) drawDot(column, 0)
  visitInterleaved(words, (word, index, ordinal) => {
    const row = 1 + Math.floor(ordinal / bytesPerRow)
    const column = (ordinal % bytesPerRow) * 8
    const byte = word[index]
    for (let bit = 0; bit < 8; bit++) if (byte & 1 << (7 - bit)) drawDot(column + bit, row)
  })
  return { width, height, data }
}

type Sample = (x: number, y: number) => number

export function luminanceSampler({ data, width, height }: VisualImage): Sample {
  const luminance = (x: number, y: number) => {
    const i = (Math.min(height - 1, y) * width + Math.min(width - 1, x)) * 4
    return (77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) / 256
  }
  return (x, y) => {
    // Coordinates are measured from the image edge, with pixel centers at n + 0.5.
    const px = Math.max(0, x - .5)
    const py = Math.max(0, y - .5)
    const x0 = Math.floor(px), y0 = Math.floor(py)
    const u = px - x0, v = py - y0
    return (luminance(x0, y0) * (1 - u) + luminance(x0 + 1, y0) * u) * (1 - v) +
      (luminance(x0, y0 + 1) * (1 - u) + luminance(x0 + 1, y0 + 1) * u) * v
  }
}

function clockPhase(lightAt: Sample, centerX: (column: number) => number, y: number, columns: number) {
  let phase: { dx: number; dy: number } | undefined
  let best = 6
  for (let dy = -2.5; dy <= 2.5; dy += .5) {
    for (let dx = -2.5; dx <= 2.5; dx += .5) {
      let contrast = 0
      for (let column = syncBits; column < columns; column += 2) {
        contrast += lightAt(centerX(column + 1) + dx, y + dy) - lightAt(centerX(column) + dx, y + dy)
      }
      const score = 2 * contrast / (columns - syncBits) - .15 * Math.hypot(dx, dy)
      if (score > best) {
        best = score
        phase = { dx, dy }
      }
    }
  }
  return phase
}

function clockReference(clock: Float32Array, column: number, on: boolean) {
  let sum = 0
  let weight = 0
  for (let i = Math.max(syncBits, column - 4); i <= Math.min(clock.length - 1, Math.max(syncBits + 7, column + 4)); i++) {
    if (isClockDot(i) !== on) continue
    const proximity = 1 / (1 + Math.abs(i - column))
    sum += clock[i] * proximity
    weight += proximity
  }
  return sum / weight
}

function recoverPayload(margins: Float32Array, bytesPerRow: number, rows: number, maxTrim: number, bias: number) {
  const words = wordsForRows(rows * bytesPerRow)
  const body = new Uint8Array(rows * bytesPerRow - words.length * parity)
  const confidence = new Map<Uint8Array, Float32Array>(words.map(word => [word, new Float32Array(word.length)]))
  visitInterleaved(words, (word, index, ordinal) => {
    let value = 0
    let certainty = Infinity
    for (let bit = 0; bit < 8; bit++) {
      const distance = margins[ordinal * 8 + bit] - bias
      value = (value << 1) | Number(distance >= 0)
      certainty = Math.min(certainty, Math.abs(distance))
    }
    word[index] = value
    confidence.get(word)![index] = certainty
  })
  let offset = 0
  for (const word of words) {
    if (!correctWithConfidence(word, confidence.get(word)!)) return null
    const decoded = word.subarray(0, word.length - parity)
    body.set(decoded, offset)
    offset += decoded.length
  }

  const header = new DataView(body.buffer)
  const length = header.getUint16(0)
  if (!length || length + frameBytes > body.length || payloadRows(length, bytesPerRow, maxTrim) !== rows) return null
  const crcOffset = 2 + length
  return crc32(body.subarray(0, crcOffset)) === header.getUint32(crcOffset) ? body.subarray(2, crcOffset) : null
}

function correctWithConfidence(word: Uint8Array, confidence: Float32Array) {
  const original = word.slice()
  if (correctBlock(word, parity)) return true
  // Near-threshold bytes are candidates for erasures, which cost half as
  // many parity symbols as errors at unknown positions.
  const uncertain = Array.from(confidence.keys()).sort((a, b) => confidence[a] - confidence[b])
  for (const count of [6, 12, 18]) {
    word.set(original)
    if (correctBlock(word, parity, uncertain.slice(0, count))) return true
  }
  return false
}

function readGrid(sample: Sample, columns: number, rows: number, maxTrim: number) {
  const clock = Float32Array.from({ length: columns }, (_, column) => sample(column, 0))
  const darks = Float32Array.from(clock, (_, column) => clockReference(clock, column, false))
  const lights = Float32Array.from(clock, (_, column) => clockReference(clock, column, true))
  const contrast = Float32Array.from(lights, (light, column) => Math.max(6, light - darks[column]))
  let syncErrors = 0
  for (let column = 0; column < syncBits; column++) {
    if ((clock[column] > darks[column] + contrast[column] / 2) !== isClockDot(column)) syncErrors++
  }
  if (syncErrors > 4) return null

  const margins = Float32Array.from({ length: rows * columns }, (_, index) => {
    const column = index % columns
    const row = 1 + Math.floor(index / columns)
    return (sample(column, row) - darks[column]) / contrast[column]
  })
  for (const bias of [.5, .43, .57, .38]) {
    const payload = recoverPayload(margins, columns / 8, rows, maxTrim, bias)
    if (payload) return payload
  }
  // WebP can quantize the regular clock row differently from the data rows.
  // Correct only part of that shift so a row with few lit dots stays readable.
  for (let row = 0; row < rows; row++) {
    const values = margins.subarray(row * columns, (row + 1) * columns)
    const ordered = values.slice().sort()
    const midpoint = (ordered[Math.floor(columns * .18)] + ordered[Math.floor(columns * .84)]) / 2
    const correction = Math.max(-.22, Math.min(.22, (midpoint - .5) * .65))
    for (let column = 0; column < columns; column++) values[column] -= correction
  }
  for (const bias of [.5, .44, .56]) {
    const payload = recoverPayload(margins, columns / 8, rows, maxTrim, bias)
    if (payload) return payload
  }
  return null
}

export function readShareVisualCode(image: VisualImage): Uint8Array | null {
  const { width, height, data } = image
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) return null
  const layout = shareImageSize(width / height)
  const scaleX = width / layout.width
  const trim = visualBandHeight(height / scaleX - layout.height, layout.maxTrim)
  if (!trim) return null
  const originalHeight = layout.height + trim
  // Width and height can each move by half a pixel during resampling.
  if (Math.abs(height - originalHeight * scaleX) > .51 * (1 + originalHeight / layout.width)) return null
  const scaleY = height / originalHeight
  const lightAt = luminanceSampler(image)
  return readVisualBand((x, y) => lightAt(x, y + layout.height * scaleY), layout.width, trim, scaleX, scaleY)
}

// Sample an oriented band in its own pixel coordinates, measured out from the scene.
export function readVisualBand(lightAt: Sample, width: number, height: number, scaleX: number, scaleY: number): Uint8Array | null {
  const rows = trimRows(height)
  if (rows < 1 || payloadCapacity(rows * columnCount(width) / 8) < 1) return null
  const centerX = (column: number) => (margin + (column + .5) * pitch) * scaleX
  const centerY = (row: number) => (padding + (row + .5) * pitch) * scaleY
  const columns = columnCount(width)
  const phase = clockPhase(lightAt, centerX, centerY(0), columns)
  if (!phase) return null
  // Lossy transforms can shift the strongest clock contrast slightly off the
  // data dot centers. Recalibrate close alternatives and require a matching CRC.
  const xPhases = new Set([phase.dx, 0, -.25, .25])
  const yPhases = new Set([phase.dy, 0, phase.dy - .5, -.25, .25, phase.dy + .5])
  for (const radius of [0, Math.min(.55, scaleX * .65)]) {
    for (const dx of xPhases) {
      for (const dy of yPhases) {
        const sample = (column: number, row: number) => {
          const x = centerX(column) + dx
          const y = centerY(row) + dy
          if (!radius) return lightAt(x, y)
          return (lightAt(x - radius, y - radius) + lightAt(x + radius, y - radius) +
            lightAt(x - radius, y + radius) + lightAt(x + radius, y + radius)) / 4
        }
        const payload = readGrid(sample, columns, rows, height)
        if (payload) return payload
      }
    }
  }
  return null
}
