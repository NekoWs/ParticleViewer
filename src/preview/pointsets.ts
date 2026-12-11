import { evaluateFormula, FormulaSlotLayout } from '../command/formula.ts'
import { CommandIssue, MAX_POINTSET_POINTS, type Vec3 } from '../command/input.ts'
import type { LocalOperation } from '../command/local.ts'
import type { PointResolver, PointTarget } from '../command/morph.ts'
import { add, multiply, progress, subtract, textPoints } from './geometry.ts'

type PointOperation = Extract<LocalOperation, { kind: 'pointset' }>
const axes = { x: 0, y: 1, z: 2 }
const numberBits = new DataView(new ArrayBuffer(8))

export function pointSource(target: PointTarget, count: number, resolve?: PointResolver): Vec3[] {
  if (target.kind === 'formula') {
    const n = target.count ?? count
    const slots = new FormulaSlotLayout(new Set(['i', 'n', 'u', 't']))
    const position = slots.bind(target.position)
    const frame = slots.frame()
    return Array.from({ length: n }, (_, i) =>
      evaluateFormula(position, slots.attach({ i, n, u: progress(i, n), t: 0 }, frame), 'vector', 'finite'))
  }
  if (target.kind === 'text') return textPoints(target.text, target.height, target.count ?? count)
  if (target.kind === 'points') return target.points
  return resolve?.(target, count) ?? []
}

export function querySegmentIndices(points: readonly Vec3[], start: Vec3, end: Vec3, radius: number): number[] {
  const indices: number[] = []
  const magnitude = Math.max(...start.map(Math.abs), ...end.map(Math.abs), radius)
  const scale = magnitude > 1e150 ? 2 ** -600 : magnitude > 0 && magnitude < 1e-150 ? 2 ** 600 : 1
  const a = multiply(start, scale), b = multiply(end, scale)
  const lower = start.map((value, axis) => Math.min(value, end[axis]) - radius)
  const upper = start.map((value, axis) => Math.max(value, end[axis]) + radius)
  const segment = subtract(b, a)
  const segmentMagnitude = Math.max(...segment.map(Math.abs))
  const lengthSquared = dot(segment, segment)
  const minNormal = 2 ** -1022
  const smallDirection = lengthSquared < minNormal && segmentMagnitude > 0
    ? segment.map(value => value / segmentMagnitude) as Vec3 : undefined
  const smallLengthSquared = smallDirection ? dot(smallDirection, smallDirection) : 0
  const radiusScaled = radius * scale
  // The bounds limit each candidate coordinate to twice the query magnitude.
  numberBits.setFloat64(0, magnitude * scale)
  const exponent = (numberBits.getUint32(0) >>> 20) & 0x7ff
  const epsilon = 2 ** Math.max(-1074, exponent - 1075) * 128
  const inner = Math.max(0, radiusScaled - epsilon), outer = radiusScaled + epsilon
  for (let index = 0; index < points.length; index++) {
    const point = points[index]
    if (!point.every((value, axis) => Number.isFinite(value) && value >= lower[axis] && value <= upper[axis])) continue
    const scaled = multiply(point, scale)
    const relative = subtract(scaled, a)
    const projection = smallDirection ? dot(relative, smallDirection) / smallLengthSquared / segmentMagnitude
      : lengthSquared > 0 ? dot(relative, segment) / lengthSquared : 0
    const t = Math.min(1, Math.max(0, projection))
    const delta = subtract(relative, multiply(segment, t))
    const distanceSquared = dot(delta, delta)
    if (distanceSquared < inner * inner ||
      (!(distanceSquared > outer * outer) && exactSegmentHit(point, start, end, radius))) indices.push(index)
  }
  return indices
}

function dot(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function exactSegmentHit(point: Vec3, start: Vec3, end: Vec3, radius: number) {
  // Express every original IEEE-754 value as an integer in a shared power-of-two unit.
  const parts = [...point, ...start, ...end, radius].map(value => {
    numberBits.setFloat64(0, value)
    const bits = numberBits.getBigUint64(0)
    const exponent = Number((bits >> 52n) & 0x7ffn)
    const mantissa = (bits & 0xfffffffffffffn) | (exponent ? 1n << 52n : 0n)
    return { coefficient: bits >> 63n ? -mantissa : mantissa, exponent: Math.max(1, exponent) }
  })
  const unit = parts.reduce((min, item) => item.coefficient === 0n ? min : Math.min(min, item.exponent), 2046)
  const [px, py, pz, ax, ay, az, bx, by, bz, r] = parts.map(({ coefficient, exponent }) =>
    coefficient === 0n ? 0n : coefficient << BigInt(exponent - unit))
  const dx = bx - ax, dy = by - ay, dz = bz - az
  const wx = px - ax, wy = py - ay, wz = pz - az
  const lengthSquared = dx * dx + dy * dy + dz * dz
  const projection = wx * dx + wy * dy + wz * dz
  const radiusSquared = r * r
  const startDistanceSquared = wx * wx + wy * wy + wz * wz
  if (projection <= 0n) return startDistanceSquared <= radiusSquared
  if (projection >= lengthSquared) {
    const x = px - bx, y = py - by, z = pz - bz
    return x * x + y * y + z * z <= radiusSquared
  }
  return (startDistanceSquared - radiusSquared) * lengthSquared <= projection * projection
}

export function pointSetOperation(command: Exclude<PointOperation, { op: 'query_segment' }>, sets: Map<string, Vec3[]>, resolve: PointResolver): Vec3[] | undefined {
  const { op } = command
  if (op === 'list' || op === 'delete') return
  if (op === 'inspect') return named(command.name)
  let result: Vec3[]
  if (op === 'define') result = pointSource(command.target, command.target.kind === 'mesh' ? 256 : 1024, resolve)
  else {
    const points = named(command.source)
    switch (op) {
      case 'copy': result = points.slice(); break
      case 'combine': result = [...points, ...named(command.other)]; break
      case 'transform':
        result = points.map(point => command.transforms.reduce((value, transform) => {
          if (transform.kind === 'translate') return add(value, transform.vector)
          if (transform.kind === 'scale') return multiply(value, transform.scale)
          const axis = axes[transform.axis]
          const next = [...value] as Vec3
          if (transform.kind === 'mirror') next[axis] = -value[axis]
          else {
            const u = (axis + 1) % 3, v = (axis + 2) % 3
            const cos = Math.cos(transform.angle), sin = Math.sin(transform.angle)
            next[u] = cos * value[u] - sin * value[v]
            next[v] = sin * value[u] + cos * value[v]
          }
          return next
        }, point))
        break
      case 'filter':
        result = points.filter(([x, y, z], i) => {
          const result = command.formula({ x, y, z, i, n: points.length, u: progress(i, points.length) })
          if (typeof result === 'number' && Number.isFinite(result) || typeof result === 'boolean') return Boolean(result)
          throw new CommandIssue('issue.formulaResult', command.offset, { label: 'arg.boolean' })
        })
        break
      case 'sort': {
        result = points.slice()
        if (command.axis !== 'index') {
          const axis = axes[command.axis]
          result.sort((a, b) => a[axis] - b[axis])
        }
        break
      }
      case 'shuffle': result = shuffle(points, command.seed); break
    }
  }
  if (result.length > MAX_POINTSET_POINTS || !sets.has(command.name) && sets.size >= 1_000_000 ||
    result.some(point => !point.every(Number.isFinite))) throw new CommandIssue('issue.particleLimit', command.offset)
  if (!command.dryrun) sets.set(command.name, result)
  return result

  function named(name: string) {
    const points = sets.get(name)
    if (!points) throw new CommandIssue('issue.localName', command.offset, { name })
    return points
  }
}

function shuffle(points: Vec3[], seed: bigint) {
  let x = Number(BigInt.asIntN(32, seed)), y = Number(BigInt.asIntN(32, seed >> 32n))
  let z = 0, w = 0, v = ~x, addend = (x << 10) ^ (y >>> 4)
  const next = () => {
    const t = x ^ x >>> 2
    x = y; y = z; z = w; w = v
    v = (v ^ v << 4) ^ (t ^ t << 1)
    addend = (addend + 362437) | 0
    return (v + addend) | 0
  }
  for (let i = 0; i < 64; i++) next()
  const copy = points.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const bound = i + 1
    let j: number
    if ((bound & (bound - 1)) === 0) j = next() >>> (32 - Math.log2(bound))
    else {
      let value: number
      do { value = next() >>> 1; j = value % bound } while (((value - j + (bound - 1)) | 0) < 0)
    }
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
