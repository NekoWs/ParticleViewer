import { Vector3 } from 'three'
import type { Vec3 } from '../command/input.ts'
import { mixColor, type RGBA, type TrailProfile } from '../command/appearance.ts'
import { mixPosition } from './geometry.ts'
import type { Point, Segment, Trail } from './model.ts'

const up = new Vector3(0, 1, 0)
const right = new Vector3(1, 0, 0)
const normalized = (value: Vector3) => value.lengthSq() < 1e-8 ? value.setScalar(0) : value.normalize()
const strip: TrailProfile = { closed: false, points: [[-1, 0], [1, 0]] }
const tubes = Array.from({ length: 13 }, (_, sides): TrailProfile | undefined => sides < 3 ? undefined : ({
  closed: true,
  points: Array.from({ length: sides }, (_, n) => {
    const angle = n * Math.PI * 2 / sides
    return [Math.cos(angle), Math.sin(angle)]
  }),
}))
const textureStops = new WeakMap<TrailProfile, number[]>()

function profileStops(profile: TrailProfile) {
  let stops = textureStops.get(profile)
  if (stops) return stops
  stops = [0]
  const { closed, points } = profile
  for (let edge = 0; edge < points.length - Number(!closed); edge++) {
    const [x, y] = points[edge]
    const [nextX, nextY] = points[(edge + 1) % points.length]
    stops.push(stops[edge] + Math.hypot(x - nextX, y - nextY))
  }
  const total = stops.at(-1)!
  stops = stops.map(distance => distance / total)
  textureStops.set(profile, stops)
  return stops
}

export function trailPath({ point, history }: Trail): Vec3[] {
  const samples = history.slice()
  samples[0] = point.position
  const limit = point.look.trail_length ?? 0
  if (!limit) return samples
  let travelled = 0
  for (let i = 1; i < samples.length; i++) {
    const [x, y, z] = samples[i - 1]
    const [nextX, nextY, nextZ] = samples[i]
    const distance = Math.hypot(nextX - x, nextY - y, nextZ - z)
    if (travelled + distance >= limit) {
      samples[i] = mixPosition(samples[i - 1], samples[i], (limit - travelled) / distance)
      samples.length = i + 1
      break
    }
    travelled += distance
  }
  return samples
}

export function trailSegments(trail: Trail, halfHeight: number, camera: Vector3, capacity: number): Segment[] {
  const { point, history, partial, opacity } = trail
  const { look } = point
  const ticks = look.trail ?? 0
  const twist = (look.trail_twist ?? 0) * Math.PI / 180
  const profile = look.trail_profile ?? tubes[look.trail_sides ?? 0] ?? (twist ? strip : undefined)
  const across = profile && profileStops(profile)
  const [tailWidth, headWidth] = look.trail_width ?? [0, 1]
  const [tailColor, headColor] = look.trail_color ?? [null, null]
  if (history.length < 2 || !ticks || halfHeight <= 0 || opacity <= 0 || !Math.max(tailWidth, headWidth)) return []
  const samples = trailPath(trail)
  const byDistance = tailWidth !== 0 || headWidth !== 1 || tailColor || headColor ||
    look.trail_profile || twist || look.trail_length
  const distances = byDistance ? new Array<number>(samples.length) : undefined
  let length = 0
  if (distances) {
    distances[0] = 0
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i], b = samples[i - 1]
      const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]
      distances[i] = Math.sqrt(dx * dx + dy * dy + dz * dz)
      length += distances[i]
    }
  }
  const [r, g, b] = point.color
  const faded: RGBA = [r, g, b, 0]
  const segments: Segment[] = []
  let travelled = 0
  const sample = new Vector3(), tangent = new Vector3(), axis = new Vector3()
  const lastTangent = new Vector3(), previousAxis = new Vector3()
  const binormal = new Vector3(), corner = new Vector3()
  let previous: { vertices: Point[]; progress: number } | undefined
  for (let i = 0; i < samples.length; i++) {
    sample.fromArray(samples[i])
    const before = samples[Math.max(i - 1, 0)]
    const older = samples[Math.min(i + 1, samples.length - 1)]
    normalized(tangent.set(before[0] - older[0], before[1] - older[1], before[2] - older[2]))
    if (profile && !tangent.lengthSq()) tangent.copy(lastTangent)
    const basis = Math.abs(tangent.y) < .9 ? up : right
    if (distances) travelled += distances[i]
    const progress = length ? Math.max(0, 1 - travelled / length) : i === 0 ? 1 : Math.max(0, 1 - (i - 1 + partial) / ticks)
    const radius = halfHeight * (tailWidth + (headWidth - tailWidth) * progress)
    const color = mixColor(tailColor ?? faded, headColor ?? point.color, progress)
    color[3] *= opacity
    const vertex = (position: Vector3): Point => ({ ...point, position: position.toArray(), color })
    let vertices: Point[]
    if (profile) {
      if (!tangent.lengthSq()) continue
      normalized(axis.copy(previousAxis).addScaledVector(tangent, -previousAxis.dot(tangent)))
      if (!axis.lengthSq()) normalized(axis.crossVectors(tangent, basis))
      normalized(binormal.crossVectors(tangent, axis))
      lastTangent.copy(tangent)
      const angle = twist * (1 - progress)
      const cos = Math.cos(angle), sin = Math.sin(angle)
      vertices = new Array<Point>(profile.points.length)
      for (let n = 0; n < vertices.length; n++) {
        const [x, y] = profile.points[n]
        vertices[n] = vertex(corner.copy(sample)
          .addScaledVector(axis, (x * cos - y * sin) * radius)
          .addScaledVector(binormal, (x * sin + y * cos) * radius))
      }
    } else {
      normalized(axis.crossVectors(tangent, corner.subVectors(camera, sample)))
      if (!axis.lengthSq()) {
        if (previousAxis.lengthSq()) axis.copy(previousAxis)
        else normalized(axis.crossVectors(tangent, basis))
      }
      if (axis.dot(previousAxis) < 0) axis.negate()
      vertices = [vertex(corner.copy(sample).addScaledVector(axis, radius)), vertex(corner.copy(sample).addScaledVector(axis, -radius))]
    }
    previousAxis.copy(axis)
    if (previous && (distances ? distances[i] > 0 : sample.distanceToSquared(corner.fromArray(before)) > 0)) {
      const range: [number, number] = [previous.progress, progress]
      if (across) for (let n = 0; n < across.length - 1 && segments.length < capacity; n++) {
        const next = (n + 1) % vertices.length
        segments.push({ from: previous.vertices[next], to: vertices[next], edge: [previous.vertices[n], vertices[n]],
          range, across: [across[n], across[n + 1]] })
      }
      else if (segments.length < capacity) segments.push({ from: previous.vertices[0], to: vertices[0], edge: [previous.vertices[1], vertices[1]], range })
    }
    if (segments.length >= capacity) break
    previous = { vertices, progress }
  }
  return segments
}
