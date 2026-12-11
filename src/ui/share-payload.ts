import { deflateSync, Inflate, inflateSync, strFromU8, strToU8 } from 'fflate'

export type ShareCamera = readonly [number, number, number, number, number, number, number]
export type ShareState = { source: string; camera?: ShareCamera; tick?: number }

const maxJsonBytes = 16 * 1024 * 1024
const maxCompressedBytes = maxJsonBytes + 64 * 1024
const inflateChunkSize = 8 * 1024
const encoder = new TextEncoder()

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0)
  return byte
})

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(strFromU8(bytes, true)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function decodeBase64Url(value: string): Uint8Array | null {
  if (value.length > Math.ceil(maxCompressedBytes * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    return strToU8(atob(value.replaceAll('-', '+').replaceAll('_', '/')), true)
  } catch {
    return null
  }
}

export function encodeSharePayload({ source, camera, tick }: ShareState): Uint8Array {
  const cam = camera?.map(value => Number(value.toFixed(3)))
  const bytes = encoder.encode(JSON.stringify({ v: 1, c: source, cam, tick }))
  if (bytes.length > maxJsonBytes) throw new RangeError('Share payload is too large')
  return deflateSync(bytes, { level: 9 })
}

function inflateJson(bytes: Uint8Array) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  if (bytes.length <= inflateChunkSize) return decoder.decode(inflateSync(bytes))
  // Bound expanded input from external links and images while reading large scripts.
  const chunks: string[] = []
  let size = 0
  const inflater = new Inflate((chunk, final) => {
    size += chunk.length
    if (size > maxJsonBytes) throw new RangeError('Share payload is too large')
    chunks.push(decoder.decode(chunk, { stream: !final }))
  })
  for (let offset = 0; offset < bytes.length; offset += inflateChunkSize) {
    const end = offset + inflateChunkSize
    inflater.push(bytes.subarray(offset, end), end >= bytes.length)
  }
  return chunks.join('')
}

function isCamera(value: unknown): value is ShareCamera {
  if (!Array.isArray(value) || value.length !== 7 || !value.every(Number.isFinite)) return false
  const [x, y, z, tx, ty, tz, fov] = value
  const distance = Math.hypot(x - tx, y - ty, z - tz)
  return Number.isFinite(distance) && distance > 0 && fov > 0 && fov < 180
}

export function decodeSharePayload(bytes: Uint8Array): ShareState | null {
  if (bytes.length === 0 || bytes.length > maxCompressedBytes) return null
  try {
    const value = JSON.parse(inflateJson(bytes))
    if (value?.v !== 1 || typeof value.c !== 'string') return null
    const { c, cam, tick } = value
    if (cam !== undefined && !isCamera(cam)) return null
    if (tick !== undefined && (!Number.isFinite(tick) || tick < 0)) return null
    return { source: c, ...(cam === undefined ? {} : { camera: cam }), ...(tick === undefined ? {} : { tick }) }
  } catch {
    return null
  }
}
