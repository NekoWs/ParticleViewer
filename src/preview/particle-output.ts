import { mix, type RGBA } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import type { Frame, Point } from './model.ts'

export const FLOAT_MAX = 3.4028234663852886e38
const positionFields = ['pos.x', 'pos.y', 'pos.z'] as const
const colorFields = ['color.r', 'color.g', 'color.b', 'color.a'] as const

type Counts = { nan: number; positiveInfinity: number; negativeInfinity: number; floatOverflow: number }
type FieldCounts = Counts & { layer: string; field: string }
export type ParticleDiagnostics = Counts & { fields: FieldCounts[] }

const counts = (): Counts => ({ nan: 0, positiveInfinity: 0, negativeInfinity: 0, floatOverflow: 0 })
export function finiteAppearance(value: number, maximum: number) {
  if (Number.isFinite(value)) return value
  return value === Infinity ? maximum : 0
}

const boundAppearance = (value: number, maximum: number) => Math.max(0, Math.min(maximum, finiteAppearance(value, maximum)))

export function validPosition(position: Vec3) {
  return Math.abs(position[0]) <= FLOAT_MAX && Math.abs(position[1]) <= FLOAT_MAX && Math.abs(position[2]) <= FLOAT_MAX
}

export class ParticleOutputReport {
  private summary: ParticleDiagnostics = { ...counts(), fields: [] }
  private fields = new Map<string, Map<string, FieldCounts>>()

  private field(layer: string, field: string) {
    let fields = this.fields.get(layer)
    if (!fields) this.fields.set(layer, fields = new Map())
    let entry = fields.get(field)
    if (!entry) {
      fields.set(field, entry = { layer, field, ...counts() })
      this.summary.fields.push(entry)
    }
    return entry
  }

  record(layer: string, field: string, value: number) {
    const kind = Number.isNaN(value) ? 'nan' : value === Infinity ? 'positiveInfinity' :
      value === -Infinity ? 'negativeInfinity' : 'floatOverflow'
    this.summary[kind]++
    this.field(layer, field)[kind]++
  }

  merge(report?: ParticleDiagnostics) {
    for (const { layer, field, ...values } of report?.fields ?? []) {
      const entry = this.field(layer, field)
      for (const kind of ['nan', 'positiveInfinity', 'negativeInfinity', 'floatOverflow'] as const) {
        this.summary[kind] += values[kind]
        entry[kind] += values[kind]
      }
    }
  }

  get result() {
    return this.summary.fields.length ? this.summary : undefined
  }
}

export class ParticleOutput {
  private layer: string
  private report?: ParticleOutputReport

  constructor(layer: string) {
    this.layer = layer
  }

  private record(field: string, value: number) {
    const report = this.report ??= new ParticleOutputReport()
    report.record(this.layer, field, value)
  }

  position(position: Vec3) {
    if (validPosition(position)) return true
    for (let axis = 0; axis < 3; axis++) {
      if (!(Math.abs(position[axis]) <= FLOAT_MAX)) this.record(positionFields[axis], position[axis])
    }
    return false
  }

  private appearance(field: string, value: number, maximum: number, next?: number, fraction = 0) {
    if (!(Math.abs(value) <= FLOAT_MAX)) this.record(field, value)
    else if (next !== undefined && !(Math.abs(next) <= FLOAT_MAX)) this.record(field, next)
    const a = boundAppearance(value, maximum)
    return next === undefined ? a : mix(a, boundAppearance(next, maximum), fraction)
  }

  color(color: RGBA, next?: RGBA, fraction = 0): RGBA {
    return [
      this.appearance(colorFields[0], color[0], 1, next?.[0], fraction),
      this.appearance(colorFields[1], color[1], 1, next?.[1], fraction),
      this.appearance(colorFields[2], color[2], 1, next?.[2], fraction),
      this.appearance(colorFields[3], color[3], 1, next?.[3], fraction),
    ]
  }

  scale(value: number, next?: number, fraction = 0) {
    return this.appearance('scale', value, FLOAT_MAX, next, fraction)
  }

  finish(point: Point) {
    const [r, g, b, a] = point.color
    if (!(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1 && a >= 0 && a <= 1)) {
      point.color = this.color(point.color)
    }
    if (!(point.scale >= 0 && point.scale <= FLOAT_MAX)) point.scale = this.scale(point.scale)
    const emission = point.look.emission
    if (emission !== undefined && (!(emission >= 0) || emission > 8)) {
      point.look = { ...point.look, emission: this.appearance('emission', emission, 8) }
    }
    if (point.velocity && !validPosition(point.velocity)) point.velocity = undefined
    if (point.yaw !== undefined && !Number.isFinite(point.yaw)) point.yaw = undefined
    if (point.pitch !== undefined && !Number.isFinite(point.pitch)) point.pitch = undefined
    if (point.morphSize !== undefined) point.morphSize = this.scale(point.morphSize)
  }

  attach(frame: Frame) {
    if (this.report?.result) frame.nonFinite = this.report.result
    return frame
  }
}
