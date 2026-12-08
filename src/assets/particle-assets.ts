import { strFromU8, unzip } from 'fflate'
import * as THREE from 'three'
import { TextureAlpha, type UvRect } from './texture-alpha.ts'
import { builtinTextures, minecraftClient, normalizeRef, resourceId, softDotHdTexture, textureFrame, textureFrameRect, type ParticleTextureReference } from './texture-reference.ts'

type ImageTexture = {
  texture: THREE.Texture; width: number; height: number; alpha?: TextureAlpha; alphaCutoff?: number; source?: HTMLCanvasElement
}
type Sequence = { image: ImageTexture; frames: number; width: number; height: number; columns: number; fps?: number; inset: number }
type Entry = { state: 'loading' | 'ready' | 'missing'; sequence?: Sequence; promise?: Promise<Sequence | undefined> }
export type TextureSample = { image: ImageTexture; uv: UvRect; sizeFactor: number }
export type TexturePreview = Pick<Sequence, 'frames' | 'width' | 'height' | 'columns' | 'fps'> & {
  source: HTMLCanvasElement; firstFrame: number
}
export type AssetStatus = { sources: number; state: 'idle' | 'loading' | 'ready' | 'error'; missing: string[] }

const png = /^assets\/[a-z0-9_.-]+\/textures\/.+\.png$/
const definitions = /^assets\/([a-z0-9_.-]+)\/(particles|particle_sheets)\/([a-z0-9_./-]+)\.json$/
const pointFiles = /^(?:assets|data)\/[a-z0-9_.-]+\/.+\.(?:png|obj)$/
const pixelLimit = 16_777_216
const fullUv = (): UvRect => [0, 0, 1, 1]
const bounded = (value: number) => Math.min(1, Math.max(0, value))

export class ParticleAssets {
  private assets = new Map<string, Uint8Array>()
  private vanilla = new Map<string, Uint8Array>()
  private files = new Map<string, Uint8Array>()
  private sequences = new Map<string, Entry>()
  private textures = new Set<ImageTexture>()
  private builtin = new Map<string, ImageTexture>()
  private builtinPreviews = new Map<string, HTMLCanvasElement>()
  private versionDownload?: Promise<void>
  private active = new Set<string>()
  private packs = 0
  private revision = 0

  private changed: () => void

  constructor(changed: () => void) { this.changed = changed }

  get catalog() {
    const entries = new Map<string, number>()
    for (const [path, bytes] of this.assets) {
      const match = definitions.exec(path)
      if (!match) continue
      try {
        const value = JSON.parse(strFromU8(bytes))
        const count = match[2] === 'particles' ? value.textures?.length : Number(value.frames)
        if (Number.isInteger(count) && count > 0 && count <= 256) entries.set((match[2] === 'particles' ? 'particle:' : 'sheet:') + match[1] + ':' + match[3], count)
      } catch { /* Invalid pack definitions are resolved when a command refers to them. */ }
    }
    for (const name of this.files.keys()) if (name.endsWith('.png')) entries.set(name, 1)
    return entries
  }

  get status(): AssetStatus {
    const entries = [...this.active].map(name => [name, this.sequences.get(name)?.state] as const)
    const missing = entries.filter(([, state]) => state === 'missing').map(([name]) => name)
    return { sources: this.packs, state: entries.some(([, state]) => state === 'loading') ? 'loading' : missing.length ? 'error'
      : entries.length ? 'ready' : 'idle', missing }
  }

  setActive(names: Iterable<string>) {
    const active = new Set([...names].filter(name => !this.isBuiltin(name)))
    if (active.size === this.active.size && [...active].every(name => this.active.has(name))) return
    this.active = active
    for (const name of active) this.request(name)
    this.changed()
  }

  async prepareActive() {
    await Promise.all([...this.active].map(name => this.sequences.get(name)?.promise))
    return this.status.missing
  }

  async importFiles(files: Iterable<File>) {
    const assets = new Map<string, Uint8Array>()
    const raw = new Map<string, Uint8Array>()
    let imported = 0
    for (const file of files) {
      if (file.size > 150_000_000) throw Error('asset size')
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (/\.(zip|jar)$/i.test(file.name)) {
        const archive = await unzipAssets(bytes)
        if (archive.size === 0) throw Error('empty pack')
        for (const [path, value] of archive) assets.set(path, value)
      } else if (/\.(png|obj)$/i.test(file.name)) raw.set(file.name, bytes)
      else continue
      imported++
    }
    if (!imported) return
    for (const [path, bytes] of assets) this.assets.set(path, bytes)
    for (const [name, bytes] of raw) this.files.set(name, bytes)
    this.packs += imported
    this.reload()
  }

  reload() {
    this.revision++
    this.sequences.clear()
    for (const image of this.textures) image.texture.dispose()
    this.textures.clear()
    for (const name of this.active) this.request(name)
    this.changed()
  }

  pointBytes(name: string, resource: boolean) {
    if (resource) {
      const id = resourceId(name)
      if (!id) return undefined
      const [namespace, path] = id.split(':')
      return this.assets.get('data/' + namespace + '/' + path) ?? this.read('assets/' + namespace + '/' + path)
    }
    return this.files.get(name) ?? this.files.get(name.replaceAll('\\', '/').split('/').at(-1) ?? '')
  }

  async preview(name: string): Promise<TexturePreview | undefined> {
    if (this.isBuiltin(name)) {
      const image = this.makeBuiltin(name)
      let source = this.builtinPreviews.get(name)
      if (!source) {
        source = canvasFor(image.width, image.height)
        const data = (image.texture as THREE.DataTexture).image.data
        if (!data) return
        const pixels = new Uint8ClampedArray(data)
        source.getContext('2d')!.putImageData(new ImageData(pixels, image.width, image.height), 0, 0)
        this.builtinPreviews.set(name, source)
      }
      return { source, width: image.width, height: image.height, columns: 1, frames: 1, firstFrame: 0 }
    }
    const entry = this.request(name)
    const sequence = entry?.sequence ?? await entry?.promise
    if (!sequence?.image.source) return
    return { source: sequence.image.source, width: sequence.width, height: sequence.height,
      columns: sequence.columns, frames: sequence.frames, fps: sequence.fps, firstFrame: normalizeRef(name)?.frame ?? 0 }
  }

  sample(name: string | undefined, style: string | undefined, age: number, lifetime: number, uv?: number[]): TextureSample {
    let key = name ?? (style === 'soft_dot' || style === 'line' ? 'particledrawing:builtin/' + style : 'white')
    let sequence: Sequence | undefined
    if (!this.isBuiltin(key)) {
      this.request(key)
      const entry = this.sequences.get(key)
      sequence = entry?.sequence
      if (!sequence) key = entry?.state === 'missing' ? 'missing' : 'white'
    }
    const image = sequence?.image ?? this.makeBuiltin(key)
    const texelsPerUnit = key === softDotHdTexture ? image.width : 16
    const crop = uv && uv[2] > uv[0] && uv[3] > uv[1] ? uv : undefined
    if (uv && !crop && (name || style && style !== 'square')) return { image: this.makeBuiltin('white'), uv: fullUv(), sizeFactor: 1 }
    if (!sequence && !crop) return { image, uv: fullUv(), sizeFactor: image.width / texelsPerUnit }
    const frame = sequence ? textureFrame(age, lifetime, sequence.frames, sequence.fps) : 0
    const inset = sequence?.inset ?? 0
    const w = crop ? Math.max(1, Math.round(crop[2] - crop[0])) : sequence?.width ?? image.width
    const h = crop ? Math.max(1, Math.round(crop[3] - crop[1])) : sequence?.height ?? image.height
    const offset = sequence ? textureFrameRect(sequence, frame) : undefined
    const x = (crop ? Math.round(crop[0]) : 0) + (offset?.x ?? 0)
    const y = (crop ? Math.round(crop[1]) : 0) + (offset?.y ?? 0)
    const omitsDensity = key.startsWith('particle:') || key.startsWith('sheet:')
    return { image, uv: [bounded((x + inset) / image.width), bounded((y + inset) / image.height),
      bounded((x + w - inset) / image.width), bounded((y + h - inset) / image.height)],
      sizeFactor: crop || !omitsDensity ? Math.max(w, h) / texelsPerUnit : 1 }
  }

  private isBuiltin(name: string) {
    return name === 'white' || (builtinTextures as readonly string[]).includes(name)
  }

  private makeBuiltin(name: string) {
    const existing = this.builtin.get(name)
    if (existing) return existing
    const keyframe = name.endsWith('keyframe_glow')
    const highResolution = name === softDotHdTexture
    const softDot = highResolution || name.endsWith('soft_dot')
    const size = highResolution ? 128 : keyframe ? 64 : 16
    const rgba = new Uint8Array(size * size * 4)
    const smooth = (value: number) => { const t = bounded(value); return t * t * (3 - 2 * t) }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1), v = y / (size - 1)
        const index = (y * size + x) * 4
        if (name === 'missing') {
          rgba.set((x < 8) === (y < 8) ? [255, 0, 255, 255] : [0, 0, 0, 255], index)
          continue
        }
        const r2 = (u * 2 - 1) ** 2 + (v * 2 - 1) ** 2
        let luminance = 255
        let alpha = 1
        if (softDot) alpha = smooth(1 - Math.sqrt(r2))
        if (name.endsWith('/line')) alpha = smooth(u / .2) * smooth((1 - u) / .2) * smooth(1 - Math.abs(v - .5) / .5)
        if (keyframe) luminance = Math.floor(255 * bounded((1 - r2) * 3) *
          (.69 * Math.exp(-41 * r2) + .23 * Math.exp(-9 * r2) + .08 * Math.exp(-3.6 * r2)))
        rgba.set([luminance, luminance, luminance, Math.round(alpha * 255)], index)
      }
    }
    const texture = configure(new THREE.DataTexture(rgba, size, size))
    if (highResolution) texture.magFilter = texture.minFilter = THREE.LinearFilter
    const image = { texture, width: size, height: size, alpha: new TextureAlpha(rgba, size, size),
      alphaCutoff: highResolution ? .001 : undefined }
    this.builtin.set(name, image)
    return image
  }

  private request(name: string) {
    const previous = this.sequences.get(name)
    if (previous || this.isBuiltin(name)) return previous
    const entry: Entry = { state: 'loading' }
    this.sequences.set(name, entry)
    const revision = this.revision
    entry.promise = this.load(name).then(sequence => {
      if (revision !== this.revision) {
        sequence.image.texture.dispose()
        return undefined
      }
      this.textures.add(sequence.image)
      entry.sequence = sequence
      entry.state = 'ready'
      if (this.active.has(name)) this.changed()
      return sequence
    }).catch(() => {
      if (revision === this.revision) {
        entry.state = 'missing'
        if (this.active.has(name)) this.changed()
      }
      return undefined
    }).finally(() => { entry.promise = undefined })
    return entry
  }

  private read(path: string) { return this.assets.get(path) ?? this.vanilla.get(path) }

  private async load(name: string): Promise<Sequence> {
    const ref = normalizeRef(name)
    if (ref?.kind === 'particle') return this.loadParticles(ref)
    if (ref?.kind === 'sheet') return this.loadSheet(ref)
    const raw = this.pointBytes(name, false)
    if (!raw) throw Error('missing texture')
    const image = await decode(raw)
    return { image, frames: 1, width: image.width, height: image.height, columns: 1, inset: 0 }
  }

  private async loadParticles(ref: ParticleTextureReference): Promise<Sequence> {
    const [namespace, id] = ref.id.split(':')
    const key = 'assets/' + namespace + '/particles/' + id + '.json'
    if (namespace === 'minecraft' && !this.read(key)) await this.loadVanilla()
    const { textures } = documentJson(this.read(key))
    if (!Array.isArray(textures) || textures.length < 1 || ref.frame !== undefined && ref.frame >= textures.length) throw Error('particle frames')
    const frames = ref.frame === undefined ? textures : [textures[ref.frame]]
    if (frames.length > 256) throw Error('particle limit')
    const bitmaps: ImageBitmap[] = []
    try {
      for (const frame of frames) {
        const id = typeof frame === 'string' ? resourceId(frame) : undefined
        if (!id) throw Error('particle frame')
        const [namespace, path] = id.split(':')
        const file = 'assets/' + namespace + '/textures/particle/' + path + '.png'
        if (namespace === 'minecraft' && !this.read(file)) await this.loadVanilla()
        bitmaps.push(await bitmap(this.read(file)))
      }
      const { width, height } = bitmaps[0]
      if (width * height * frames.length > pixelLimit || bitmaps.some(frame => frame.width !== width || frame.height !== height)) {
        throw Error('particle dimensions')
      }
      const columns = Math.max(1, Math.ceil((height * bitmaps.length) / 4096))
      const canvas = canvasFor(width * columns, height * Math.ceil(bitmaps.length / columns))
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      bitmaps.forEach((frame, i) => ctx.drawImage(frame, i % columns * width, Math.floor(i / columns) * height))
      const image = fromCanvas(canvas)
      return { image, width, height, columns, frames: frames.length, fps: ref.fps, inset: columns > 1 ? .5 : 0 }
    } finally {
      bitmaps.forEach(frame => frame.close())
    }
  }

  private async loadSheet(ref: ParticleTextureReference): Promise<Sequence> {
    const [namespace, id] = ref.id.split(':')
    const sheet = documentJson(this.read('assets/' + namespace + '/particle_sheets/' + id + '.json'))
    const width = Number(sheet.frame_width), height = Number(sheet.frame_height), frames = Number(sheet.frames), fps = Number(sheet.fps)
    if (![width, height, frames].every(Number.isInteger) || width < 1 || height < 1 || width > 4096 || height > 4096 ||
      frames < 1 || frames > 256 || !(fps > 0 && fps <= 120)) throw Error('sheet definition')
    if (('texture' in sheet) === ('textures' in sheet)) throw Error('sheet texture')
    const textures = 'texture' in sheet ? [sheet.texture] : sheet.textures
    if (!Array.isArray(textures) || textures.length < 1 || textures.length > 16) throw Error('sheet textures')
    let canvas: HTMLCanvasElement | undefined
    for (const [i, name] of textures.entries()) {
      const texture = typeof name === 'string' ? resourceId(name) : undefined
      if (!texture) throw Error('sheet texture')
      const [domain, imagePath] = texture.split(':')
      if (!imagePath.startsWith('textures/') || !imagePath.endsWith('.png')) throw Error('sheet texture')
      const path = 'assets/' + domain + '/' + imagePath
      if (domain === 'minecraft' && !this.read(path)) await this.loadVanilla()
      const tile = await bitmap(this.read(path))
      try {
        const totalWidth = tile.width * textures.length
        if (!canvas) {
          if (totalWidth % width || tile.height % height || frames > (totalWidth / width) * (tile.height / height)) {
            throw Error('sheet dimensions')
          }
          canvas = canvasFor(totalWidth, tile.height)
        } else if (totalWidth !== canvas.width || tile.height !== canvas.height) throw Error('sheet dimensions')
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(tile, i * tile.width, 0)
      } finally { tile.close() }
    }
    const image = fromCanvas(canvas!)
    return { image, frames, fps, columns: image.width / width, width, height, inset: .5 }
  }

  private loadVanilla() {
    if (!this.versionDownload) {
      this.versionDownload = downloadClient().then(async bytes => {
        this.vanilla = await unzipAssets(bytes, true)
      }).catch(error => { this.versionDownload = undefined; throw error })
    }
    return this.versionDownload
  }
}

function documentJson(bytes: Uint8Array | undefined) {
  if (!bytes || bytes.length > 262144) throw Error('missing or oversized texture definition')
  return JSON.parse(strFromU8(bytes))
}

function configure(texture: THREE.Texture) {
  texture.flipY = false
  texture.colorSpace = THREE.NoColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

function canvasFor(width: number, height: number) {
  if (!width || !height || width > 8192 || height > 8192 || width * height > pixelLimit) throw Error('texture dimensions')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function fromCanvas(canvas: HTMLCanvasElement): ImageTexture {
  const { width, height } = canvas
  let alpha: TextureAlpha | undefined
  try {
    const pixels = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data
    alpha = new TextureAlpha(pixels, width, height)
  } catch { /* A texture with unreadable alpha remains eligible for blending. */ }
  return { texture: configure(new THREE.CanvasTexture(canvas)), width, height, alpha, source: canvas }
}

export async function bitmap(bytes?: Uint8Array) {
  if (!bytes || bytes.length < 24 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) throw Error('missing PNG')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16), height = view.getUint32(20)
  if (!width || !height || width > 8192 || height > 8192 || width * height > pixelLimit) throw Error('PNG dimensions')
  return createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
    { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

async function decode(bytes?: Uint8Array) {
  const image = await bitmap(bytes)
  try {
    const canvas = canvasFor(image.width, image.height)
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0)
    return fromCanvas(canvas)
  } finally { image.close() }
}

async function unzipAssets(bytes: Uint8Array, official = false) {
  let extracted = 0
  return new Promise<Map<string, Uint8Array>>((resolve, reject) => {
    unzip(bytes, { filter: file => {
      const selected = official ? definitions.test(file.name) || /^assets\/minecraft\/textures\/.+\.png$/.test(file.name)
        : definitions.test(file.name) || png.test(file.name) || pointFiles.test(file.name)
      if (!selected || file.name.split('/').some(part => part === '..') || file.originalSize > 25_000_000) return false
      extracted += file.originalSize
      return extracted <= 100_000_000
    } }, (error, entries) => {
      if (error || extracted > 100_000_000) reject(error ?? Error('archive budget'))
      else resolve(new Map(Object.entries(entries)))
    })
  })
}

async function downloadClient() {
  let cache: Cache | undefined
  let cached: Response | undefined
  try {
    cache = await caches.open('particle-viewer-minecraft-client-' + minecraftClient.version)
    cached = await cache.match(minecraftClient.url)
  } catch { /* Embedded browsers may disable disk caching. */ }
  const response = cached ?? await fetch(minecraftClient.url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw Error('Minecraft client download')
  const bytes = new Uint8Array(await response.clone().arrayBuffer())
  if (bytes.byteLength !== minecraftClient.bytes) throw Error('Minecraft client length')
  if (globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))
    const sha = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('')
    if (sha !== minecraftClient.sha1) throw Error('Minecraft client hash')
  }
  if (cache && !cached) void cache.put(minecraftClient.url, response).catch(() => {})
  return bytes
}
