import type { Vec3 } from '../command/input.ts'
import type { MorphOptions } from '../command/morph.ts'

export const distanceSquared = (a: Vec3, b: Vec3) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

export function allocateMorph(from: Vec3[], to: Vec3[], mode: MorphOptions['allocation']): Int32Array {
  const slots = new Int32Array(from.length).fill(-1)
  if (!from.length || !to.length) return slots
  if (mode === 'index') {
    for (let i = 0; i < Math.min(from.length, to.length); i++) slots[i] = i
    return slots
  }
  if (mode === 'angle') {
    const sorted = (points: Vec3[]) => {
      let x = 0, z = 0
      for (const point of points) { x += point[0]; z += point[2] }
      const angle = points.map(point => Math.atan2(point[2] - z / points.length, point[0] - x / points.length))
      return points.map((_, i) => i).sort((a, b) => angle[a] - angle[b] || a - b)
    }
    const order = sorted(from)
    const target = sorted(to)
    for (let i = 0; i < Math.min(order.length, target.length); i++) slots[order[i]] = target[i]
    return slots
  }
  const free = Int32Array.from(to, (_, i) => i)
  let available = free.length
  for (let i = 0; i < from.length && available; i++) {
    let best = 0
    let min = Infinity
    const point = from[i]
    for (let j = 0; j < available; j++) {
      const d = distanceSquared(point, to[free[j]])
      if (d < min) { min = d; best = j }
    }
    slots[i] = free[best]
    free[best] = free[--available]
  }
  const ids = from.map((_, i) => i).filter(i => slots[i] >= 0)
  if (ids.length < 4) return slots
  const exact = from.length * to.length <= 65536
  if (!exact) ids.sort((a, b) => from[a][0] - from[b][0] || from[a][2] - from[b][2] || from[a][1] - from[b][1])
  for (let pass = 0; pass < (exact ? 8 : 2); pass++) {
    let moved = false
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i]
      const pa = from[a]
      const sa = to[slots[a]]
      for (let j = i + 1; j < (exact ? ids.length : Math.min(ids.length, i + 17)); j++) {
        const b = ids[j]
        const pb = from[b]
        const sb = to[slots[b]]
        const original = distanceSquared(pa, sa) + distanceSquared(pb, sb)
        const swapped = distanceSquared(pa, sb) + distanceSquared(pb, sa)
        if (swapped + 1e-12 < original && (!exact || crosses(pa, sa, pb, sb))) {
          const old = slots[a]
          slots[a] = slots[b]
          slots[b] = old
          moved = true
        }
      }
    }
    if (!moved) break
  }
  return slots
}

function crosses(a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  const orientation = (p: Vec3, q: Vec3, r: Vec3) => (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0])
  return orientation(a, b, c) * orientation(a, b, d) < 0 && orientation(c, d, a) * orientation(c, d, b) < 0
}
