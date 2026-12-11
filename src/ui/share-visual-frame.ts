import { crc32 } from './share-payload.ts'
import {
  createShareVisualCode, luminanceSampler, maxVisualBandHeight, readVisualBand, shareImageSize, visualBandCapacity, visualBandHeight,
  type VisualImage,
} from './share-visual-code.ts'

type Size = { width: number; height: number }
type Profile = ReturnType<typeof shareImageSize>
type Direction = 'top' | 'bottom' | 'left' | 'right'
type Band = { x: number; y: number; length: number; depth: number; direction: Direction }

const frameTag = 0x46
const segmentHeader = 8 // Frame tag, segment index/count, total byte length, CRC32.
const idleSide = 9
const sideLimit = 83
const slate = new Uint32Array(Uint8Array.of(0x10, 0x13, 0x1e, 255).buffer)[0]
const keyline = new Uint32Array(Uint8Array.of(0x1e, 0x24, 0x36, 255).buffer)[0]
const axes = {
  top: { u: [1, 0], v: [0, -1] },
  bottom: { u: [1, 0], v: [0, 1] },
  left: { u: [0, 1], v: [-1, 0] },
  right: { u: [0, 1], v: [1, 0] },
} as const

function segmentSizes(length: number, scene: Profile): number[] | null {
  const horizontalCapacity = visualBandCapacity(scene.width, scene.maxTrim) - segmentHeader
  const horizontal = Math.min(horizontalCapacity, Math.ceil(length / 2))
  const remaining = length - 2 * horizontal
  if (remaining <= 0) return [horizontal, horizontal]
  const vertical = Math.ceil(remaining / 2)
  const sideCapacity = visualBandCapacity(scene.height, sideLimit) - segmentHeader
  return vertical <= sideCapacity ? [horizontal, horizontal, vertical, vertical] : null
}

function bands(scene: Size, insetX: number, insetY: number): Band[] {
  const placed: Band[] = [
    { x: insetX, y: insetY, length: scene.width, depth: insetY, direction: 'top' },
    { x: insetX, y: insetY + scene.height, length: scene.width, depth: insetY, direction: 'bottom' },
  ]
  if (insetX !== idleSide) placed.push(
    { x: insetX, y: insetY, length: scene.height, depth: insetX, direction: 'left' },
    { x: insetX + scene.width, y: insetY, length: scene.height, depth: insetX, direction: 'right' },
  )
  return placed
}

function placeBand(pixels: Uint32Array, stride: number, strip: VisualImage, band: Band) {
  const { u: [ux, uy], v: [vx, vy] } = axes[band.direction]
  const origin = (band.y + Math.min(vy, 0)) * stride + band.x + Math.min(vx, 0)
  const along = ux + uy * stride
  const outward = vx + vy * stride
  const dots = new Uint32Array(strip.data.buffer, strip.data.byteOffset, strip.data.byteLength / 4)
  for (let v = 0; v < strip.height; v++) {
    const stripRow = v * strip.width
    const frameRow = origin + v * outward
    for (let u = 0; u < strip.width; u++) pixels[frameRow + u * along] = dots[stripRow + u]
  }
}

export function createShareVisualFrame(payload: Uint8Array, size: Size) {
  const scene = shareImageSize(size.width / size.height)
  if (size.width !== scene.width || size.height !== scene.height || !payload.length) return null
  const sizes = segmentSizes(payload.length, scene)
  if (!sizes) return null

  const strips: VisualImage[] = []
  const checksum = crc32(payload)
  let offset = 0
  for (const [index, size] of sizes.entries()) {
    const part = new Uint8Array(segmentHeader + size)
    const header = new DataView(part.buffer)
    header.setUint8(0, frameTag)
    header.setUint8(1, (sizes.length << 4) | index)
    header.setUint16(2, payload.length)
    header.setUint32(4, checksum)
    part.set(payload.subarray(offset, offset + size), segmentHeader)
    const strip = index < 2
      ? createShareVisualCode(part, scene.width, scene.maxTrim)
      : createShareVisualCode(part, scene.height, sideLimit)
    if (!strip) return null
    strips.push(strip)
    offset += size
  }

  const insetX = strips[2]?.height ?? idleSide
  const insetY = strips[0].height
  const width = scene.width + 2 * insetX
  const height = scene.height + 2 * insetY
  const data = new Uint8ClampedArray(width * height * 4)
  const pixels = new Uint32Array(data.buffer)
  for (let y = 0; y < height; y++) {
    const row = y * width
    if (y < insetY || y >= insetY + scene.height) pixels.fill(slate, row, row + width)
    else {
      pixels.fill(slate, row, row + insetX)
      pixels.fill(slate, row + insetX + scene.width, row + width)
      if (insetX === idleSide && y >= insetY + 20 && y < insetY + scene.height - 20) {
        pixels[row + insetX - 1] = keyline
        pixels[row + insetX + scene.width] = keyline
      }
    }
  }
  bands(scene, insetX, insetY).forEach((band, index) => placeBand(pixels, width, strips[index], band))
  return { width, height, data, insetX, insetY }
}

function readFrame(image: VisualImage, scene: Profile, insetX: number, insetY: number) {
  if (!insetX || !insetY) return null
  const originalWidth = scene.width + 2 * insetX
  const originalHeight = scene.height + 2 * insetY
  const scaleX = image.width / originalWidth
  const scaleY = image.height / originalHeight
  const aspect = originalHeight / originalWidth
  // Account for the half-pixel rounding of each dimension after uniform scaling.
  if (Math.abs(image.height - image.width * aspect) > .51 * (1 + aspect)) return null

  const lightAt = luminanceSampler(image)
  const placed = bands(scene, insetX, insetY)
  let state: { data: Uint8Array; sizes: number[]; checksum: number; offset: number } | undefined
  for (const [index, band] of placed.entries()) {
    const { u: [ux, uy], v: [vx, vy] } = axes[band.direction]
    const local = (u: number, v: number) => lightAt(band.x * scaleX + ux * u + vx * v, band.y * scaleY + uy * u + vy * v)
    const part = readVisualBand(local, band.length, band.depth, ux ? scaleX : scaleY, vx ? scaleX : scaleY)
    if (!part || part.length <= segmentHeader) return null
    const header = new DataView(part.buffer, part.byteOffset, part.byteLength)
    if (header.getUint8(0) !== frameTag || header.getUint8(1) !== ((placed.length << 4) | index)) return null
    const size = header.getUint16(2)
    const checksum = header.getUint32(4)
    if (!state) {
      const sizes = size && segmentSizes(size, scene)
      if (!sizes || sizes.length !== placed.length) return null
      state = { data: new Uint8Array(size), sizes, checksum, offset: 0 }
    }
    const slot = state.sizes[index]
    if (size !== state.data.length || checksum !== state.checksum || part.length !== segmentHeader + slot) return null
    state.data.set(part.subarray(segmentHeader, segmentHeader + Math.min(slot, size - state.offset)), state.offset)
    state.offset += Math.min(slot, size - state.offset)
  }
  return state && crc32(state.data) === state.checksum ? state.data : null
}

export function readShareVisualFrame(image: VisualImage): Uint8Array | null {
  const { width, height, data } = image
  if (width < 1 || height < 1 || data.length !== width * height * 4) return null
  const scene = shareImageSize(width / height)
  const horizontalScale = width / (scene.width + 2 * idleSide)
  const horizontalDepth = visualBandHeight((height / horizontalScale - scene.height) / 2, scene.maxTrim)
  const horizontal = readFrame(image, scene, idleSide, horizontalDepth)
  if (horizontal) return horizontal

  // Once the horizontal bands are full their combined height determines the scale
  // independently of the variable width used by the side bands.
  const fullDepth = maxVisualBandHeight(scene.maxTrim)
  const verticalScale = height / (scene.height + 2 * fullDepth)
  const sideDepth = visualBandHeight((width / verticalScale - scene.width) / 2, sideLimit)
  return readFrame(image, scene, sideDepth, fullDepth)
}
