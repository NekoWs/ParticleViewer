import { crc32 } from './share-payload.ts'

interface VisualImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

const columns = 208
const frameRows = 9
const bytesPerRow = 25
const maxPayloadLength = 2560
const magic = 0x5056
const dataSymbols = 223
const paritySymbols = 32
const dark = 16
const light = 240

// Reed–Solomon over GF(256), with the same 32 parity symbols in every shortened block.
const exp = new Uint8Array(512)
const log = new Uint8Array(256)
for (let power = 0, value = 1; power < 255; power++) {
  exp[power] = exp[power + 255] = value
  log[value] = power
  value <<= 1
  if (value & 256) value ^= 0x11d
}

function multiply(a: number, b: number): number {
  return a && b ? exp[log[a] + log[b]] : 0
}

function inverse(a: number): number {
  return exp[255 - log[a]]
}

const generator = new Uint8Array(paritySymbols + 1)
generator[0] = 1
for (let root = 0; root < paritySymbols; root++) {
  for (let index = root + 1; index > 0; index--) {
    generator[index] ^= multiply(generator[index - 1], exp[root])
  }
}

function encodeBlock(data: Uint8Array): Uint8Array {
  const word = new Uint8Array(data.length + paritySymbols)
  word.set(data)
  for (let index = 0; index < data.length; index++) {
    const value = word[index]
    for (let offset = 1; offset <= paritySymbols; offset++) {
      word[index + offset] ^= multiply(value, generator[offset])
    }
  }
  word.set(data)
  return word
}

function syndromes(word: Uint8Array): Uint8Array {
  return Uint8Array.from({ length: paritySymbols }, (_, root) => {
    let result = 0
    for (const value of word) result = multiply(result, exp[root]) ^ value
    return result
  })
}

function correctBlock(word: Uint8Array): boolean {
  const received = syndromes(word)
  if (received.every(value => value === 0)) return true

  // Berlekamp–Massey derives the error-locator polynomial from the syndromes.
  let locator = new Uint8Array(paritySymbols + 1)
  let previous = locator.slice()
  locator[0] = previous[0] = 1
  let degree = 0
  let shift = 1
  let lastDiscrepancy = 1
  for (let index = 0; index < paritySymbols; index++) {
    let discrepancy = received[index]
    for (let term = 1; term <= degree; term++) {
      discrepancy ^= multiply(locator[term], received[index - term])
    }
    if (!discrepancy) {
      shift++
      continue
    }
    const saved = locator.slice()
    const scale = multiply(discrepancy, inverse(lastDiscrepancy))
    for (let term = shift; term <= paritySymbols; term++) {
      locator[term] ^= multiply(scale, previous[term - shift])
    }
    if (2 * degree <= index) {
      degree = index + 1 - degree
      previous = saved
      lastDiscrepancy = discrepancy
      shift = 0
    }
    shift++
  }
  if (degree > paritySymbols / 2) return false

  const positions: number[] = []
  for (let position = 0; position < word.length; position++) {
    const root = exp[255 - (word.length - 1 - position)]
    let value = locator[degree]
    for (let term = degree - 1; term >= 0; term--) value = multiply(value, root) ^ locator[term]
    if (value === 0) positions.push(position)
  }
  if (positions.length !== degree) return false

  // The first syndromes form a Vandermonde system for the error magnitudes.
  const rows = Array.from({ length: degree }, (_, row) => {
    const coefficients = positions.map(position => exp[(row * (word.length - 1 - position)) % 255])
    return [...coefficients, received[row]]
  })
  for (let pivot = 0; pivot < degree; pivot++) {
    const reciprocal = inverse(rows[pivot][pivot])
    for (let column = pivot; column <= degree; column++) {
      rows[pivot][column] = multiply(rows[pivot][column], reciprocal)
    }
    for (let row = 0; row < degree; row++) {
      if (row === pivot) continue
      const scale = rows[row][pivot]
      for (let column = pivot; column <= degree; column++) {
        rows[row][column] ^= multiply(rows[pivot][column], scale)
      }
    }
  }
  positions.forEach((position, index) => { word[position] ^= rows[index][degree] })
  return syndromes(word).every(value => value === 0)
}

function blockLengths(length: number): number[] {
  const count = Math.ceil(length / dataSymbols)
  return Array.from({ length: count }, (_, index) => Math.floor((length + index) / count))
}

function visitInterleaved(words: Uint8Array[], visit: (word: Uint8Array, index: number, offset: number) => void): void {
  let offset = 0
  for (let index = 0; index < words[words.length - 1].length; index++) {
    for (const word of words) {
      if (index < word.length) visit(word, index, offset++)
    }
  }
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

export function createShareVisualCode(payload: Uint8Array, width: number): VisualImage | null {
  if (!Number.isInteger(width) || width < 624 || width > 16384 || !payload.length || payload.length > maxPayloadLength) return null
  const rows = rowsForPayload(payload.length)
  // Count rows from the bottom so locating the length header does not depend on footer height.
  const grid = Array.from({ length: rows }, () => new Uint8Array(columns).fill(1))
  const body = new Uint8Array(payload.length + 4)
  body.set(payload)
  new DataView(body.buffer).setUint32(payload.length, crc32(payload))
  let offset = 0
  const words = blockLengths(body.length).map(length => {
    const word = encodeBlock(body.subarray(offset, offset + length))
    offset += length
    return word
  })

  for (let y = frameRows; y < rows - frameRows; y++) {
    grid[y][2] = 0
    grid[y][columns - 3] = 0
  }
  for (const y of [frameRows - 1, rows - frameRows]) {
    for (let x = 0; x < columns; x++) grid[y][x] = x % 2
  }
  for (const centerY of [4, rows - 5]) {
    for (const centerX of [4, columns - 5]) {
      for (let y = -4; y <= 4; y++) {
        for (let x = -4; x <= 4; x++) {
          const radius = Math.max(Math.abs(x), Math.abs(y))
          grid[centerY + y][centerX + x] = Number(radius < 4 && isFinderDark(x, y))
        }
      }
    }
  }
  const header = (magic << 16) | payload.length
  for (let copy = 0; copy < 5; copy++) {
    for (let bit = 0; bit < 32; bit++) {
      const x = headerX(bit, copy)
      grid[2 + copy].fill((header >>> (31 - bit)) & 1, x, x + 3)
    }
  }
  visitInterleaved(words, (word, index, ordinal) => {
    const y = frameRows + Math.floor(ordinal / bytesPerRow)
    const x = 4 + (ordinal % bytesPerRow) * 8
    for (let bit = 0; bit < 8; bit++) grid[y][x + bit] = (word[index] >>> (7 - bit)) & 1
  })

  const cell = width / columns
  const height = Math.ceil(rows * cell)
  const data = new Uint8ClampedArray(width * height * 4)
  const pixelColumns = Uint16Array.from({ length: width }, (_, x) => Math.floor((x + 0.5) / cell))
  for (let y = 0, index = 0; y < height; y++) {
    const row = grid[Math.floor((height - y - 0.5) / cell)]
    for (const column of pixelColumns) {
      const gray = !row || row[column] ? dark : light
      data[index++] = gray
      data[index++] = gray
      data[index++] = gray
      data[index++] = 255
    }
  }
  return { width, height, data }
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

export function readShareVisualCode(image: VisualImage): Uint8Array | null {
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
    if (!correctBlock(word)) return null
    const decoded = word.subarray(0, word.length - paritySymbols)
    body.set(decoded, offset)
    offset += decoded.length
  }
  const result = body.subarray(0, length)
  return crc32(result) === new DataView(body.buffer).getUint32(length) ? result : null
}
