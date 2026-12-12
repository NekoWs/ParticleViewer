import { deflateSync, Inflate, inflateSync, strFromU8, strToU8 } from 'fflate'

export type ShareCamera = readonly [number, number, number, number, number, number, number]
export type ShareState = { source: string; camera?: ShareCamera; tick?: number }

const maxJsonBytes = 16 * 1024 * 1024
const maxCompressedBytes = maxJsonBytes + 64 * 1024
const inflateChunkSize = 8 * 1024
const maxVisualSourceBytes = 1024 * 1024
const encoder = new TextEncoder()

// The byte sequence and order are part of visual payload version 1.
const visualPayloadVersion = 1
const visualDictionary = encoder.encode([
  'pdraw particle compose ', 'pdraw particle emitter ', 'pdraw particle pointset define ',
  'pdraw draw ', ' at ~ ~ ~ {', ' at ~ ~', ' radius ', ' count ', ' height ', ' turns ',
  ' segments ', ' axis xz', ' axis xy', ' formula ', ' model particledrawing:builtin/',
  ' style soft_dot size 0.', 'texture particledrawing:builtin/keyframe_glow',
  'texture particledrawing:builtin/soft_dot_hd', ' glow additive emission ', ' glow normal',
  'look gradient #', 'look color #', '\\n  also circle at ~ ~', '\\n  also sphere at ~ ~',
  '\\n  life ', '\\n    life ', ' enter fade_grow ', ' alpha_curve 0:0,',
  ':ease_out_cubic,', ':ease_in_quad', '\\n  then delay ', '\\n  then spin ',
  'then morph target pointset ', ' space local path quadratic wobble ', ' ticks ', ' stagger ',
  ' easing in_out_cubic', '\\n  let sec = time.s', '\\n  let fade = smoothstep(',
  ' * (1 - smoothstep(', ', sec))', '\\n  transform rotate_y(', ', then rotate_x(',
  '\\n  repeat ', ' as ring {', ' as strand {', '.index', 'sample.pos.', 'sample.u',
  '2 * PI * sample.u', 'TAU * sample.u', ' * sin(TAU * sample.u - ', ' * time.s))',
  ' * cos(2 * PI * u)', ' * sin(2 * PI * u)', 'draw curve polar(', 'draw curve (vec3(',
  'draw sphere radius ', 'draw circle plane xz radius ', 'draw line radial from ',
  'draw grid from ', 'draw path from ', 'draw path at ', 'render ribbon samples ',
  'render points samples ', 'seam duplicate {', ' {\\n    look {',
  '\\n      look {\\n        ', 'look { color = rgb(', 'rgb(sample.u, ',
  'color = mix(rgb(', 'alpha = fade * (', '; alpha = ', '; size ',
  '\\n        glow additive\\n      }\\n    }', '\\n      }\\n    }\\n  }',
  '\\n  life 120\\n  burst instanced\\n}',
  '\\n  emit stream rate ', '\\n  init {', '\\n  state {', '\\n  tick {',
  '\\n  frame {', '\\n    let ', 'rand01(', 'smoothstep(0.', 'vec3(',
  '\\n  draw ', '\\n    draw ', '\\n    where (', '\\n  }\\n}\\n',
  'pdraw draw helix at ~ ~', ' ~ radius ', ' size 0.', ' count ',
  '\\n  look gradient #', '\\n    look gradient #', '\\n    look color #',
  ' glow additive\\n    life ',
  'particle:minecraft:end_rod', 'render points max_gap', 'render ribbon max_gap',
  'sample.index', 'sample.count', 'offset local.',
].join('\x00'))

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

export function encodeVisualSharePayload({ source, camera, tick }: ShareState): Uint8Array {
  const cam = camera?.map(value => Number(value.toFixed(3)))
  const fields = tick !== undefined ? [source, cam ?? null, tick] : cam ? [source, cam] : [source]
  const bytes = encoder.encode(JSON.stringify(fields))
  if (bytes.length > maxJsonBytes) throw new RangeError('Share payload is too large')
  const compressed = deflateSync(bytes, { level: 9, dictionary: visualDictionary })
  const payload = new Uint8Array(compressed.length + 1)
  payload[0] = visualPayloadVersion
  payload.set(compressed, 1)
  return payload
}

export function prepareVisualSharePayload(state: ShareState): Uint8Array | null {
  const { source } = state
  if (source.length > maxVisualSourceBytes ||
    (source.length * 3 > maxVisualSourceBytes && encoder.encode(source).length > maxVisualSourceBytes)) return null
  return encodeVisualSharePayload(state)
}

function inflateJson(bytes: Uint8Array, dictionary?: Uint8Array) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  if (bytes.length <= inflateChunkSize) return decoder.decode(inflateSync(bytes, { dictionary }))
  // Bound expanded input from external links and images while reading large scripts.
  const chunks: string[] = []
  let size = 0
  const inflater = new Inflate({ dictionary }, (chunk, final) => {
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

export function isShareCamera(value: unknown): value is ShareCamera {
  if (!Array.isArray(value) || value.length !== 7 || !value.every(Number.isFinite)) return false
  const [x, y, z, tx, ty, tz, fov] = value
  const distance = Math.hypot(x - tx, y - ty, z - tz)
  return Number.isFinite(distance) && distance > 0 && fov > 0 && fov < 180
}

function readShareState(source: unknown, camera: unknown, tick: unknown): ShareState | null {
  if (typeof source !== 'string') return null
  if (camera !== undefined && !isShareCamera(camera)) return null
  if (tick !== undefined && (typeof tick !== 'number' || !Number.isFinite(tick) || tick < 0)) return null
  return { source, ...(camera === undefined ? {} : { camera }), ...(tick === undefined ? {} : { tick }) }
}

export function decodeSharePayload(bytes: Uint8Array): ShareState | null {
  if (bytes.length === 0 || bytes.length > maxCompressedBytes) return null
  try {
    const value = JSON.parse(inflateJson(bytes))
    if (value?.v !== 1) return null
    return readShareState(value.c, value.cam, value.tick)
  } catch {
    return null
  }
}

export function decodeVisualSharePayload(bytes: Uint8Array): ShareState | null {
  if (bytes.length < 2 || bytes.length > maxCompressedBytes || bytes[0] !== visualPayloadVersion) return null
  try {
    const fields = JSON.parse(inflateJson(bytes.subarray(1), visualDictionary))
    if (!Array.isArray(fields) || fields.length < 1 || fields.length > 3) return null
    const [source, camera, tick] = fields
    return readShareState(source, fields.length === 3 && camera === null ? undefined : camera, tick)
  } catch {
    return null
  }
}
