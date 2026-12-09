import { strFromU8 } from 'fflate'
import { bitmap, type ParticleAssets } from './particle-assets.ts'
import { CommandIssue, MAX_RECIPE_SEEDS, type Vec3 } from '../command/input.ts'
import type { PointCloud, PointResolver, PointTarget } from '../command/morph.ts'
import { add, multiply, progress, subtract } from '../preview/geometry.ts'

type ImageRecord = 'pending' | 'error' | ImageData
type ImageTarget = Extract<PointTarget, { kind: 'image' }>
type MeshTarget = Extract<PointTarget, { kind: 'mesh' }>
type Triangle = { a: Vec3; b: Vec3; c: Vec3; normal: Vec3; magnitude: number; end: number; face: number; uv?: [Vec2, Vec2, Vec2]; normals?: [Vec3, Vec3, Vec3] }
type Vec2 = [number, number]
const cross = ([x, y, z]: Vec3, [a, b, c]: Vec3): Vec3 => [y * c - z * b, z * a - x * c, x * b - y * a]
const normalized = (vector: Vec3) => multiply(vector, 1 / (Math.hypot(...vector) || 1))

export function pointAssets(assets: ParticleAssets, changed: () => void): PointResolver {
  const images = new WeakMap<Uint8Array, ImageRecord>()
  const meshes = new WeakMap<Uint8Array, Triangle[]>()
  return (target, count) => {
    if (target.kind !== 'mesh' && target.kind !== 'image') return []
    const data = assets.pointBytes(target.asset, target.resource)
    if (!data) throw new CommandIssue('issue.pointSource', 0, { token: target.asset })
    if (data.length > 8 * 1024 * 1024) throw new CommandIssue('issue.pointAsset', 0, { token: target.asset })
    if (target.kind === 'mesh') {
      let mesh = meshes.get(data)
      if (!mesh) {
        try { mesh = readObj(data); meshes.set(data, mesh) }
        catch { throw new CommandIssue('issue.pointAsset', 0, { token: target.asset }) }
      }
      return meshSample(mesh, { ...target, count: target.count ?? count })
    }
    const record = images.get(data)
    if (record === 'error') throw new CommandIssue('issue.pointAsset', 0, { token: target.asset })
    if (!record) {
      images.set(data, 'pending')
      void readImage(data).then(pixels => { images.set(data, pixels); changed() })
        .catch(() => { images.set(data, 'error'); changed() })
    }
    if (!record || record === 'pending') throw new CommandIssue('issue.pointLoading', 0, { token: target.asset }, 'incomplete')
    return imageSample(record, target)
  }
}

async function readImage(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 24 || view.getUint32(16) * view.getUint32(20) > 1_048_576) throw Error('image size')
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = view.getUint32(i)
    if (view.getUint32(i + 4) === 0x6163544c) throw Error('animated PNG')
    i += size + 12
  }
  const image = await bitmap(bytes)
  try {
    if (image.width > 4096 || image.height > 4096) throw Error('image size')
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, image.width, image.height)
  } finally { image.close() }
}

export function imageSample({ width, height, data }: Pick<ImageData, 'width' | 'height' | 'data'>, target: ImageTarget): PointCloud {
  const samples: PointCloud = []
  samples.metadata = []
  for (let row = 0; row < height; row += target.stride) {
    for (let col = 0; col < width; col += target.stride) {
      const position = (row * width + col) * 4
      const alpha = data[position + 3] / 255
      if (alpha <= target.alpha) continue
      if (samples.length >= MAX_RECIPE_SEEDS) throw new CommandIssue('issue.particleLimit', 0)
      const x = (col - (width - 1) / 2) * target.spacing
      const y = ((height - 1) / 2 - row) * target.spacing
      samples.push(target.plane === 'xy' ? [x, y, 0] : target.plane === 'xz' ? [x, 0, y] : [0, x, y])
      samples.metadata.push({ color: [data[position] / 255, data[position + 1] / 255, data[position + 2] / 255, alpha],
        u: progress(col, width) })
    }
  }
  if (!samples.length) throw new CommandIssue('issue.pointAsset', 0, { token: target.asset })
  return samples
}

export function readObj(bytes: Uint8Array) {
  const vertices: Vec3[] = [], normals: Vec3[] = [], coordinates: Vec2[] = [], faces: Triangle[] = []
  let total = 0
  let face = 0
  for (const raw of strFromU8(bytes).split(/\r?\n/)) {
    const line = raw.split('#', 1)[0].trim()
    if (!line) continue
    const [verb, ...parts] = line.split(/\s+/)
    const numbers = verb === 'f' ? [] : parts.map(Number)
    if (verb === 'v' || verb === 'vn') {
      if (numbers.length !== 3 || !numbers.every(Number.isFinite)) throw Error('vertex')
      ;(verb === 'v' ? vertices : normals).push(numbers as Vec3)
    } else if (verb === 'vt') {
      if (numbers.length < 1 || numbers.length > 3 || !numbers.every(Number.isFinite)) throw Error('uv')
      coordinates.push([numbers[0], numbers[1] ?? 0])
    } else if (verb === 'f') {
      if (parts.length !== 3) throw Error('triangle')
      const refs = parts.map(item => item.split('/'))
      const v = refs.map(ref => index(vertices, ref[0])) as [Vec3, Vec3, Vec3]
      const [a,b,c] = v
      const direction = cross(subtract(b, a), subtract(c, a))
      const magnitude = Math.hypot(...direction)
      const id = face++
      if (magnitude <= 0) continue
      total += magnitude
      if (!Number.isFinite(total)) throw Error('area')
      const uv = refs.every(ref => ref[1]) ? refs.map(ref => index(coordinates, ref[1])) as [Vec2, Vec2, Vec2] : undefined
      const normal = refs.every(ref => ref[2]) ? refs.map(ref => index(normals, ref[2])) as [Vec3, Vec3, Vec3] : undefined
      faces.push({ a, b, c, magnitude, end: total, face: id, normal: normalized(direction), uv, normals: normal })
    } else if (!['o', 'g', 's', 'usemtl', 'mtllib'].includes(verb)) throw Error('OBJ directive')
    if (Math.max(vertices.length, normals.length, coordinates.length, face) > 100000) throw Error('OBJ limit')
  }
  if (!faces.length) throw Error('empty OBJ')
  return faces
}

function index<T>(values: T[], raw: string) {
  if (!/^[+-]?\d+$/.test(raw)) throw Error('OBJ index')
  const index = Number(raw)
  const value = values[index < 0 ? values.length + index : index - 1]
  if (value === undefined) throw Error('OBJ index')
  return value
}

export function meshSample(faces: Triangle[], target: MeshTarget): PointCloud {
  let state = target.seed | 0
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ state >>> 15, state | 1)
    value ^= value + Math.imul(value ^ value >>> 7, value | 61)
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
  const total = faces.at(-1)!.end
  const count = target.count ?? 256
  const sample: PointCloud = []
  const usage = new Map<number, number>()
  const metadata: NonNullable<PointCloud['metadata']> = []
  for (let i = 0; i < count; i++) {
    const pick = next() * total
    let low = 0, high = faces.length - 1
    while (low < high) {
      const middle = (low + high) >>> 1
      if (pick < faces[middle].end) high = middle
      else low = middle + 1
    }
    const face = faces[low]
    const spread = Math.sqrt(next()), across = next()
    const a = 1 - spread, b = spread * (1 - across), c = spread * across
    sample.push(add(face.a, add(multiply(subtract(face.b, face.a), b), multiply(subtract(face.c, face.a), c))))
    usage.set(face.face, (usage.get(face.face) ?? 0) + 1)
    const normals = face.normals?.map(normalized)
    const normal = normals ? normalized(add(multiply(normals[0], a), add(multiply(normals[1], b), multiply(normals[2], c)))) : face.normal
    const uv = face.uv ? [0, 1].map(axis => face.uv![0][axis] * a + face.uv![1][axis] * b + face.uv![2][axis] * c) as Vec2 : undefined
    metadata.push({ u: progress(i, count), face: face.face, area: face.magnitude / 2, normal, uv })
  }
  metadata.forEach(item => { item.area = item.area! / usage.get(item.face!)! })
  sample.metadata = metadata
  return sample
}
