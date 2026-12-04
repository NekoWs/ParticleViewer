import type { Coverage } from '../command/coverage.ts'
import { CommandIssue, type Vec3 } from '../command/input.ts'
import { add, mixPosition, subtract, tau } from './geometry.ts'

export function coverage(request: Coverage) {
  const { center, shape, radius = 0, to = center, boundary, limit } = request
  const step = Math.min(request.footprint, request.gap ?? Infinity)
  const samples: Vec3[] = []
  let truncated = false
  const fill = () => {
    if (samples.length <= limit) return false
    truncated = true
    return true
  }
  const div = (length: number) => Math.max(1, Math.min(2147483647, Math.ceil(length / step)))
  switch (shape) {
    case 'line': {
      const length = Math.hypot(...subtract(to, center))
      if (length < 1e-9) samples.push(center)
      else {
        const count = div(length)
        if (boundary !== 'exclude') {
          for (let i = 0; i <= count && !fill(); i++) samples.push(mixPosition(center, to, i / count))
        } else {
          for (let i = 0; i < count - 1 && !fill(); i++) samples.push(mixPosition(center, to, (i + .5) / count))
          if (!samples.length) samples.push(mixPosition(center, to, .5))
        }
      }
      break
    }
    case 'sphere': {
      const count = Math.max(1, Math.min(2147483647, Math.ceil(4 * Math.PI * radius * radius / (step * step))))
      for (let i = 0; i < count && !fill(); i++) {
        const y = 1 - 2 * (i + .5) / count
        const ring = Math.sqrt(Math.max(0, 1 - y * y)) * radius
        const angle = i * 2.399963229728653
        samples.push(add(center, [Math.cos(angle) * ring, y * radius, Math.sin(angle) * ring]))
      }
      break
    }
    case 'disc': {
      const raw = div(radius)
      const count = Math.min(raw, Math.max(1, Math.trunc((Math.sqrt(limit * 8) - 1) / 2)))
      truncated = count < raw
      const available = radius - (boundary === 'exclude' ? step / 2 : 0)
      disc: for (let i = -count; i <= count; i++) for (let j = -count; j <= count; j++) {
        if (fill()) break disc
        if (Math.hypot(i * step, j * step) <= available) samples.push(add(center, [j * step, 0, i * step]))
      }
      if (boundary === 'include') {
        const n = Math.max(8, div(tau * radius))
        for (let i = 0; i < n && !fill(); i++) {
          const angle = i * tau / n
          samples.push(add(center, [Math.sin(angle) * radius, 0, Math.cos(angle) * radius]))
        }
      }
      if (!samples.length) samples.push(center)
      break
    }
    case 'box': {
      const lo = center.map((value, i) => Math.min(value, to[i])) as Vec3
      const hi = center.map((value, i) => Math.max(value, to[i])) as Vec3
      const size = subtract(hi, lo)
      if (size.some(value => !value || !Number.isFinite(value))) throw new CommandIssue('issue.geometry', request.offset, { token: 'box' })
      const seen = new Set<string>()
      outer: for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
        const [first, second] = [0, 1, 2].filter(index => index !== axis)
        const countA = div(size[first]), countB = div(size[second])
        const start = boundary === 'exclude' ? 1 : 0
        const lastA = countA - start, lastB = countB - start
        if (lastA < start || lastB < start) continue
        const scans = (lastA - start + 1) * (lastB - start + 1)
        let inspected = 0
        for (let a = start; a <= lastA; a++) for (let b = start; b <= lastB; b++) {
          if (fill()) break outer
          if (++inspected > Math.min(scans, Math.max(1_000_000, limit * 512))) { truncated = true; break outer }
          const position = [...lo] as Vec3
          position[axis] = sign < 0 ? lo[axis] : hi[axis]
          position[first] += size[first] * a / countA
          position[second] += size[second] * b / countB
          const key = position.map(v => Math.round(v * 512)).join('/')
          if (!seen.has(key)) { seen.add(key); samples.push(position) }
        }
      }
      break
    }
  }
  return { samples: samples.slice(0, limit), gap: step, truncated: truncated || samples.length > limit }
}
