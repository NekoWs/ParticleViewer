import { gunzipSync, strFromU8 } from 'fflate'
import unifontChunks from '../assets/unifont_all-17.0.04.json' with { type: 'json' }
import { MAX_COMPOSE_SAMPLES, type Vec3 } from '../command/input.ts'

const glyphHeight = 16
const lineAdvance = 18
type Glyph = { width: number; hex?: string }

let font: Map<number, Glyph> | undefined

function glyphs() {
  if (font) return font
  const binary = atob(unifontChunks.join(''))
  const compressed = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) compressed[i] = binary.charCodeAt(i)
  const decoded = new Map<number, Glyph>()
  for (const line of strFromU8(gunzipSync(compressed)).split(/\r?\n/)) {
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const hex = line.slice(separator + 1)
    const width = hex.length / glyphHeight * 4
    if (width === 8 || width === 16) decoded.set(Number.parseInt(line.slice(0, separator), 16), { width, hex })
  }
  font = decoded
  return decoded
}

function layoutGlyph(code: number, font: Map<number, Glyph>): Glyph {
  if (code === 9) return { width: 32 }
  if (code <= 0x1f || code >= 0x7f && code <= 0x9f) return { width: 8 }
  return font.get(code) ?? font.get(0xfffd)!
}

export function composeTextPoints(text: string, height: number, count: number): Vec3[] {
  if (!text || text.length > 512 || !Number.isFinite(height) || height <= 0 ||
    !Number.isInteger(count) || count < 1 || count > MAX_COMPOSE_SAMPLES) return []
  const font = glyphs()
  const lines = text.split(/\r\n|\r|\n/).map(line => {
    const glyphs = Array.from(line, char => layoutGlyph(char.codePointAt(0)!, font))
    return { glyphs, width: glyphs.reduce((width, glyph) => width + glyph.width, 0) }
  })
  const width = Math.max(...lines.map(line => line.width))
  const rows = (lines.length - 1) * lineAdvance + glyphHeight
  if (!width || width > 4096 || rows > 4096 || width * rows > 1_048_576) return []
  const raster = new Uint8Array(width * rows)
  let minX = width, minY = rows, maxX = -1, maxY = -1
  for (const [lineIndex, line] of lines.entries()) {
    let left = Math.floor((width - line.width) / 2)
    for (const { width: glyphWidth, hex } of line.glyphs) {
      if (hex) {
        const digits = glyphWidth / 4
        for (let row = 0; row < glyphHeight; row++) {
          const bits = Number.parseInt(hex.slice(row * digits, (row + 1) * digits), 16)
          const y = lineIndex * lineAdvance + row
          for (let col = 0; col < glyphWidth; col++) {
            if (!(bits & 1 << (glyphWidth - 1 - col))) continue
            const x = left + col
            raster[y * width + x] = 1
            minX = Math.min(minX, x)
            maxX = Math.max(maxX, x)
            minY = Math.min(minY, y)
            maxY = Math.max(maxY, y)
          }
        }
      }
      left += glyphWidth
    }
  }
  if (maxX < 0) return []

  const ink: number[] = []
  for (let top = minY; top <= maxY; top += 4) {
    for (let left = minX; left <= maxX; left += 4) {
      for (let y = top; y <= Math.min(top + 3, maxY); y++) {
        for (let x = left; x <= Math.min(left + 3, maxX); x++) {
          const pixel = y * width + x
          if (raster[pixel]) ink.push(pixel)
        }
      }
    }
  }
  const sub = Math.max(1, Math.ceil(Math.sqrt(count / ink.length)))
  const area = sub * sub
  const scale = height / (maxY - minY + 1)
  return Array.from({ length: count }, (_, i) => {
    const cell = Math.floor((i + 0.5) * ink.length * area / count)
    const pixel = ink[Math.floor(cell / area)]
    const local = cell % area
    const x = pixel % width + (local % sub + 0.5) / sub
    const y = Math.floor(pixel / width) + (Math.floor(local / sub) + 0.5) / sub
    return [(x - (minX + maxX + 1) / 2) * scale, ((minY + maxY + 1) / 2 - y) * scale, 0]
  })
}
