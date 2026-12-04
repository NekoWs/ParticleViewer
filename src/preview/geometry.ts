import type { Figure } from '../command/draw.ts'
import { CommandIssue, MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import { evaluateFormula } from '../command/formula.ts'
import { mix } from '../command/appearance.ts'
import type { PointResolver } from '../command/morph.ts'

export type SamplePoint = { pos: Vec3; u: number; edge: number }
export const tau = 2 * Math.PI
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const multiply = (a: Vec3, n: number): Vec3 => [a[0] * n, a[1] * n, a[2] * n]
export const mixPosition = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const progress = (index: number, count: number) => count > 1 ? index / (count - 1) : 0

export function textPoints(text: string, height: number, count: number): Vec3[] {
  if (!text.trim()) return []
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  const lines = text.split('\n').slice(0, 48).map(line => line.slice(0, 256))
  const font = 'bold 40px monospace'
  ctx.font = font
  canvas.width = Math.min(4096, Math.ceil(Math.max(...lines.map(line => ctx.measureText(line).width))) + 4)
  canvas.height = lines.length * 48
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, i * 48 + 24, canvas.width))
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const locations: number[] = []
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 127) locations.push(i >> 2)
  const scale = height / 48
  return Array.from({ length: Math.min(count, locations.length) }, (_, i) => {
    const pixel = locations[Math.floor((i + .5) * locations.length / Math.min(count, locations.length))]
    return [(pixel % canvas.width - canvas.width / 2) * scale, -Math.floor(pixel / canvas.width) * scale + height / 2, 0]
  })
}

export function sampleFigure(f: Figure, pivot: Vec3, resolve?: PointResolver): SamplePoint[] {
  const points: SamplePoint[] = []
  const start = f.atAnchor ? pivot : f.origin
  const p = f.data
  const place = (offset: Vec3, u: number, edge = 0) => {
    const pos = add(start, offset)
    if (points.length >= MAX_PARTICLES) throw new CommandIssue('issue.particleLimit', f.offset)
    if (!pos.every(Number.isFinite)) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
    points.push({ pos, u, edge })
  }
  const plane = (u: number, v: number): Vec3 => f.plane === 'xy' ? [u, v, 0] : f.plane === 'yz' ? [0, u, v] : [u, 0, v]
  const ring = (radius: number, count: number, layer?: number) => {
    for (let i = 0; i < count; i++) {
      const angle = tau * i / count
      place(plane(radius * Math.cos(angle), radius * Math.sin(angle)), layer ?? i / count)
    }
  }
  switch (f.shape) {
    case 'pointset': {
      const named = resolve?.({ kind: 'pointset', name: f.pointset ?? '' }, MAX_PARTICLES)
      if (!named?.length) throw new CommandIssue('issue.pointSource', f.offset, { token: f.pointset ?? 'pointset' })
      named.forEach((point, i) => place(point, progress(i, named.length)))
      break
    }
    case 'dot': place([0, 0, 0], 0); break
    case 'field':
      for (let i = 0; i < p.count; i++) place([0, 0, 0], progress(i, p.count))
      break
    case 'line':
    case 'beam': {
      const delta = subtract(f.end, start)
      if (f.shape === 'beam' && Math.hypot(...delta) < 1e-6) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
      const count = p.count ?? 2
      for (let i = 0; i < count; i++) place(multiply(delta, progress(i, count)), progress(i, count))
      break
    }
    case 'helix':
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const angle = tau * p.turns * u
        place([p.radius * Math.cos(angle), p.height * u, p.radius * Math.sin(angle)], u)
      }
      break
    case 'circle': ring(p.radius, p.count); break
    case 'disc':
      for (let i = 0; i <= p.layers; i++) {
        const u = i / p.layers
        const r = p.radius * u
        ring(r, Math.max(i === 0 ? 1 : 0, Math.floor(p.perimeter * r / Math.max(.001, p.radius))), u)
      }
      break
    case 'triangle':
    case 'hexagram':
      for (let rotation = 0; rotation < (f.shape === 'triangle' ? 1 : 2); rotation++) {
        for (let edge = 0; edge < 3; edge++) {
          const a = tau * edge / 3 + rotation * Math.PI / 3
          const b = a + tau / 3
          for (let i = 0; i < p.segments; i++) {
            const u = i / p.segments
            place(plane(p.radius * mix(Math.cos(a), Math.cos(b), u), p.radius * mix(Math.sin(a), Math.sin(b), u)), (edge + u) / 3)
          }
        }
      }
      break
    case 'sphere':
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const y = 1 - 2 * u
        const r = p.radius * Math.sqrt(1 - y * y)
        const angle = Math.PI * (3 - Math.sqrt(5)) * i
        place([r * Math.cos(angle), p.radius * y, r * Math.sin(angle)], u)
      }
      break
    case 'rect':
    case 'cuboid': {
      const { width, height, depth = 0, density } = p
      if (f.edges) {
        const corners: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]
        const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7], [4, 5], [5, 6], [6, 7], [7, 4]]
        const seen = new Set<number>()
        let edgeIndex = 0
        const total = 8 + 12 * (density - 2)
        for (const [a, b] of edges) {
          const before = points.length
          for (let i = 0; i < density; i++) {
            const corner = i === 0 ? a : i === density - 1 ? b : -1
            if (seen.has(corner)) continue
            if (corner >= 0) seen.add(corner)
            const v = mixPosition(corners[a], corners[b], progress(i, density))
            place([(v[0] - .5) * width, (v[1] - .5) * height, (v[2] - .5) * depth], progress(points.length, total), edgeIndex)
          }
          if (points.length > before) edgeIndex++
        }
        break
      }
      const step = Math.max(width, height, depth) / (density - 1)
      const nx = Math.floor(width / step) + 1
      const ny = Math.floor(height / step) + 1
      const nz = f.shape === 'rect' ? 0 : Math.floor(depth / step) + 1
      const total = (nx + 1) * (ny + 1) * (nz + 1)
      if (!f.hollow && total > MAX_PARTICLES) throw new CommandIssue('issue.particleLimit', f.offset)
      for (let x = 0; x <= nx; x++) {
        for (let y = 0; y <= ny; y++) {
          const interior = f.hollow && x > 0 && x < nx && y > 0 && y < ny
          if (interior && f.shape === 'rect') continue
          const a = x * step - width / 2
          const b = y * step - height / 2
          for (let z = 0; z <= nz; z += interior && nz ? nz : 1) {
            place(f.shape === 'rect' ? plane(a, b) : [a, b, z * step - depth / 2], points.length / total)
          }
        }
      }
      break
    }
    case 'text': {
      const positions = textPoints(f.text ?? '', p.height, p.count)
      let angle = f.facing === 'north' ? Math.PI : f.facing === 'east' ? Math.PI / 2 : f.facing === 'west' ? -Math.PI / 2 : 0
      if (f.facing === 'source') angle = Math.atan2(-start[0], -start[2])
      positions.forEach(([x, y], i) => place([x * Math.cos(angle), y, -x * Math.sin(angle)], progress(i, positions.length)))
      break
    }
    case 'sin':
    case 'expr':
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const pos = f.formula ? evaluateFormula(f.formula, { i, n: p.count, u }, 'vector')
          : plane((u - .5) * p.width, Math.sin(u * tau * p.cycles) * p.height)
        place(pos, u)
      }
      break
  }
  if (!points.length) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
  return points
}
