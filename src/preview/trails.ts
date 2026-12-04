import { Vector3 } from 'three'
import type { Vec3 } from '../command/input.ts'
import { mixColor, type RGBA, type TrailProfile } from '../command/appearance.ts'
import { mixPosition } from './geometry.ts'
import type { Point, Segment, Trail } from './model.ts'

const up = new Vector3(0, 1, 0)
const right = new Vector3(1, 0, 0)
const vector = (position: Vec3) => new Vector3(...position)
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
  const samples = [point.position, ...history.slice(1)]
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
  const samples = trailPath(trail).map(vector)
  const distances = samples.map((sample, i) => i ? sample.distanceTo(samples[i - 1]) : 0)
  const byDistance = tailWidth !== 0 || headWidth !== 1 || tailColor || headColor ||
    look.trail_profile || twist || look.trail_length
  const length = byDistance ? distances.reduce((sum, distance) => sum + distance, 0) : 0
  const [r, g, b] = point.color
  const faded: RGBA = [r, g, b, 0]
  const segments: Segment[] = []
  let travelled = 0
  let lastTangent = new Vector3()
  let previousAxis = new Vector3()
  let previous: { vertices: Point[]; progress: number } | undefined
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]
    const before = samples[Math.max(i - 1, 0)]
    const older = samples[Math.min(i + 1, samples.length - 1)]
    let tangent = normalized(before.clone().sub(older))
    if (profile && !tangent.lengthSq()) tangent = lastTangent
    const basis = Math.abs(tangent.y) < .9 ? up : right
    travelled += distances[i]
    const progress = length ? Math.max(0, 1 - travelled / length) : i === 0 ? 1 : Math.max(0, 1 - (i - 1 + partial) / ticks)
    const radius = halfHeight * (tailWidth + (headWidth - tailWidth) * progress)
    const color = mixColor(tailColor ?? faded, headColor ?? point.color, progress)
    color[3] *= opacity
    const vertex = (position: Vector3): Point => ({ ...point, position: position.toArray(), color })
    let vertices: Point[]
    if (profile) {
      if (!tangent.lengthSq()) continue
      let normal = normalized(previousAxis.clone().addScaledVector(tangent, -previousAxis.dot(tangent)))
      if (!normal.lengthSq()) normal = normalized(tangent.clone().cross(basis))
      const binormal = normalized(tangent.clone().cross(normal))
      previousAxis = normal
      lastTangent = tangent
      const angle = twist * (1 - progress)
      const cos = Math.cos(angle), sin = Math.sin(angle)
      vertices = profile.points.map(([x, y]) => vertex(sample.clone()
        .addScaledVector(normal, (x * cos - y * sin) * radius)
        .addScaledVector(binormal, (x * sin + y * cos) * radius)))
    } else {
      let axis = normalized(tangent.clone().cross(camera.clone().sub(sample)))
      if (!axis.lengthSq()) axis = previousAxis.lengthSq() ? previousAxis : normalized(tangent.clone().cross(basis))
      if (axis.dot(previousAxis) < 0) axis.negate()
      previousAxis = axis
      vertices = [vertex(sample.clone().addScaledVector(axis, radius)), vertex(sample.clone().addScaledVector(axis, -radius))]
    }
    if (previous && distances[i] > 0) {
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
