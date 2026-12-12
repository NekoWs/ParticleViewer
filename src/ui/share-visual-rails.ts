import { crc32 } from './share-payload.ts'
import {
  createVisualBand, luminanceSampler, margin, padding, pitch, readVisualBand, trimHeight, visualBandCapacity,
  type VisualImage,
} from './share-visual-code.ts'

type Size = { width: number; height: number }
// A fixed set of logical pitches makes the clock recoverable even after a chat app
// has discarded the PNG chunks and uniformly rescaled an arbitrary aspect ratio.
const lengths = [480, 640, 800, 960, 1280, 1600, 1920, 2080, 2400, 2560, 3200, 3840, 4480, 5120, 6400]
const maxRows = 80
const maxInset = .17
const header = 6 // Total length and CRC of the joined halves, in both strips.
const ink = [69, 83, 111] as const

export function shareRails(payload: Uint8Array, size: Size) {
  if (!payload.length || payload.length > 65535) return null
  const vertical = size.height > size.width
  const long = Math.max(size.width, size.height)
  const short = Math.min(size.width, size.height)
  const half = Math.ceil(payload.length / 2)
  for (const length of lengths) {
    const scale = long / length
    if (scale > 1.2 || scale < .58) continue
    const depth = Math.min(trimHeight(maxRows), Math.floor(short * maxInset / scale))
    if (visualBandCapacity(length, depth) < header + half) continue
    const crc = crc32(payload)
    const strips = [0, half].map(offset => {
      const part = new Uint8Array(header + half)
      const view = new DataView(part.buffer)
      view.setUint16(0, payload.length)
      view.setUint32(2, crc)
      part.set(payload.subarray(offset, offset + half), header)
      return createVisualBand(part, length, depth, ink)!
    })
    const inset = Math.round(strips[0].height * scale)
    return { vertical, strips, inset }
  }
  return null
}

// Both clock rows sit on the inside of the border. Locate them by scoring
// alternating clock pairs in both strips before attempting Reed–Solomon recovery.
export function readShareRails(image: VisualImage): Uint8Array | null {
  const { width, height, data } = image
  const long = Math.max(width, height), short = Math.min(width, height)
  if (short < 32 || long < 180 || data.length !== width * height * 4) return null
  const light = luminanceSampler(image)
  const sample = height > width ? (u: number, v: number) => light(v, u) : light
  const candidates: { length: number; depth: number; score: number }[] = []
  for (const length of lengths) {
    const scale = long / length
    if (scale < .39 || scale > 2.5) continue
    const columns = (length - margin * 2) / pitch
    const scoreAt = (y: number) => {
      let sum = 0
      for (let i = 0; i < 24; i++) {
        const column = 16 + 2 * Math.floor((columns - 16) * i / 48)
        const x = (margin + (column + .5) * pitch) * scale
        sum += sample(x + pitch * scale, y) - sample(x, y)
      }
      return sum / 24
    }
    for (let row = 1; row <= maxRows; row++) {
      const depth = trimHeight(row)
      if (depth * scale > short * maxInset + 2) break
      const y = (depth - padding - pitch / 2) * scale
      const score = Math.min(scoreAt(y), scoreAt(short - y))
      if (score > 6) candidates.push({ length, depth, score })
    }
  }
  for (const { length, depth } of candidates.sort((a, b) => b.score - a.score).slice(0, 3)) {
    const scale = long / length
    const inset = depth * scale
    const first = readVisualBand((x, y) => sample(x, inset - y), length, depth, scale, scale)
    if (!first || first.length <= header) continue
    const meta = new DataView(first.buffer, first.byteOffset, header)
    const count = meta.getUint16(0)
    if (Math.ceil(count / 2) !== first.length - header) continue
    const last = readVisualBand((x, y) => sample(x, short - inset + y), length, depth, scale, scale)
    if (!last || last.length !== first.length || !first.subarray(0, header).every((v, i) => v === last[i])) continue
    const bytes = new Uint8Array(count)
    bytes.set(first.subarray(header))
    bytes.set(last.subarray(header, header + Math.floor(count / 2)), first.length - header)
    if (crc32(bytes) === meta.getUint32(2)) return bytes
  }
  return null
}
