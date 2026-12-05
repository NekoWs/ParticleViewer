import { evaluateFormula } from '../command/formula.ts'
import { CommandIssue, MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import type { LocalOperation } from '../command/local.ts'
import type { PointResolver, PointTarget } from '../command/morph.ts'
import { add, multiply, progress, textPoints } from './geometry.ts'

type PointOperation = Extract<LocalOperation, { kind: 'pointset' }>
const axes = { x: 0, y: 1, z: 2 }

export function pointSource(target: PointTarget, count: number, resolve?: PointResolver): Vec3[] {
  if (target.kind === 'formula') {
    const n = target.count ?? count
    return Array.from({ length: n }, (_, i) => evaluateFormula(target.position, { i, n, u: progress(i, n), t: 0 }, 'vector'))
  }
  if (target.kind === 'text') return textPoints(target.text, target.height, target.count ?? count)
  if (target.kind === 'points') return target.points
  return resolve?.(target, count) ?? []
}

export function pointSetOperation(command: PointOperation, sets: Map<string, Vec3[]>, resolve: PointResolver): Vec3[] | undefined {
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
  if (result.length > MAX_PARTICLES || !sets.has(command.name) && sets.size >= 1_000_000 ||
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
