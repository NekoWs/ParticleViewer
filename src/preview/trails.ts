import { Vector3 } from 'three'
import type { Vec3 } from '../command/input.ts'
import { mixColor, type RGBA } from '../command/appearance.ts'
import type { Point, Segment, Trail } from './model.ts'

const up = new Vector3(0, 1, 0)
const right = new Vector3(1, 0, 0)
const vector = (position: Vec3) => new Vector3(...position)
const normalized = (value: Vector3) => value.lengthSq() < 1e-8 ? value.setScalar(0) : value.normalize()

export function trailSegments(trail: Trail, halfHeight: number, camera: Vector3, capacity: number): Segment[] {
  const { point, history, partial, opacity } = trail
  const { look } = point
  const ticks = look.trail ?? 0
  const sides = look.trail_sides ?? 0
  const [tailWidth, headWidth] = look.trail_width ?? [0, 1]
  const [tailColor, headColor] = look.trail_color ?? [null, null]
  if (history.length < 2 || !ticks || halfHeight <= 0 || opacity <= 0 || !Math.max(tailWidth, headWidth)) return []
  const samples = [vector(point.position), ...history.slice(1).map(vector)]
  const distances = samples.map((sample, i) => i ? sample.distanceTo(samples[i - 1]) : 0)
  const length = tailWidth !== 0 || headWidth !== 1 || tailColor || headColor ? distances.reduce((sum, distance) => sum + distance, 0) : 0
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
    if (sides && !tangent.lengthSq()) tangent = lastTangent
    const basis = Math.abs(tangent.y) < .9 ? up : right
    travelled += distances[i]
    const progress = length ? Math.max(0, 1 - travelled / length) : i === 0 ? 1 : Math.max(0, 1 - (i - 1 + partial) / ticks)
    const radius = halfHeight * (tailWidth + (headWidth - tailWidth) * progress)
    const color = mixColor(tailColor ?? faded, headColor ?? point.color, progress)
    color[3] *= opacity
    const vertex = (position: Vector3): Point => ({ ...point, position: position.toArray(), color })
    let vertices: Point[]
    if (sides) {
      if (!tangent.lengthSq()) continue
      let normal = normalized(previousAxis.clone().addScaledVector(tangent, -previousAxis.dot(tangent)))
      if (!normal.lengthSq()) normal = normalized(tangent.clone().cross(basis))
      const binormal = normalized(tangent.clone().cross(normal))
      previousAxis = normal
      lastTangent = tangent
      vertices = Array.from({ length: sides }, (_, n) => {
        const angle = n * Math.PI * 2 / sides
        return vertex(sample.clone().addScaledVector(normal, Math.cos(angle) * radius).addScaledVector(binormal, Math.sin(angle) * radius))
      })
    } else {
      let axis = normalized(tangent.clone().cross(camera.clone().sub(sample)))
      if (!axis.lengthSq()) axis = previousAxis.lengthSq() ? previousAxis : normalized(tangent.clone().cross(basis))
      if (axis.dot(previousAxis) < 0) axis.negate()
      previousAxis = axis
      vertices = [vertex(sample.clone().addScaledVector(axis, radius)), vertex(sample.clone().addScaledVector(axis, -radius))]
    }
    if (previous && distances[i] > 0) {
      const range: [number, number] = [previous.progress, progress]
      if (sides) for (let n = 0; n < sides && segments.length < capacity; n++) {
        const next = (n + 1) % sides
        segments.push({ from: previous.vertices[next], to: vertices[next], edge: [previous.vertices[n], vertices[n]],
          range, across: [n / sides, (n + 1) / sides] })
      }
      else if (segments.length < capacity) segments.push({ from: previous.vertices[0], to: vertices[0], edge: [previous.vertices[1], vertices[1]], range })
    }
    if (segments.length >= capacity) break
    previous = { vertices, progress }
  }
  return segments
}
