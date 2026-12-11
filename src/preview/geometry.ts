import type { Figure } from '../command/draw.ts'
import { CommandIssue, MAX_POINTSET_POINTS, type Vec3 } from '../command/input.ts'
import { evaluateFormula, FormulaSlotLayout } from '../command/formula.ts'
import { mix } from '../command/appearance.ts'
import type { PointResolver } from '../command/morph.ts'

export type SamplePoint = { pos: Vec3; u: number; edge: number }
export const tau = 2 * Math.PI
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const multiply = (a: Vec3, n: number): Vec3 => [a[0] * n, a[1] * n, a[2] * n]
export const mixPosition = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const progress = (index: number, count: number) => count > 1 ? index / (count - 1) : 0
export const cross = ([x, y, z]: Vec3, [a, b, c]: Vec3): Vec3 => [y * c - z * b, z * a - x * c, x * b - y * a]
export const normalized = (v: Vec3) => multiply(v, 1 / (Math.hypot(...v) || 1))

export function beamOrientation(vector: Vec3): Vec3 {
  const x = normalized(vector)
  const z = normalized(cross(x, Math.abs(x[1]) > .999 ? [0, 0, 1] : [0, 1, 0]))
  const y = cross(z, x)
  const sb = Math.min(1, Math.max(-1, z[0]))
  const locked = Math.abs(sb) > .9999
  const pitch = locked ? Math.atan2(sb > 0 ? x[1] : -x[1], y[1]) : Math.atan2(-z[1], z[2])
  const roll = locked ? 0 : Math.atan2(-y[0], x[0])
  return [pitch * 180 / Math.PI, Math.asin(sb) * 180 / Math.PI, roll * 180 / Math.PI]
}

export function textPoints(text: string, height: number, count: number): Vec3[] {
  if (typeof document === 'undefined' || !text.trim() || text.length > 512) return []
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []
  const lines = text.split('\n')
  const font = 'bold 64px Arial, "Microsoft YaHei", sans-serif'
  ctx.font = font
  const fontMetrics = ctx.measureText('Hg')
  const lineHeight = (fontMetrics.fontBoundingBoxAscent + fontMetrics.fontBoundingBoxDescent) || 74
  const metrics = lines.map(line => ctx.measureText(line))
  const width = Math.ceil(Math.max(...metrics.map(m => m.actualBoundingBoxLeft + m.actualBoundingBoxRight))) + 4
  const rows = Math.ceil(lines.length * lineHeight) + 12
  if (width > 4096 || rows > 4096 || width * rows > 1_048_576) return []
  canvas.width = width
  canvas.height = rows
  ctx.font = font
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff'
  lines.forEach((line, i) => ctx.fillText(line, width / 2 + (metrics[i].actualBoundingBoxLeft - metrics[i].actualBoundingBoxRight) / 2,
    i * lineHeight + (fontMetrics.fontBoundingBoxAscent || 60) + 2))
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let minX = width, minY = rows, maxX = -1, maxY = -1
  for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] < 128) continue
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  if (maxX < 0) return []
  const ink: number[] = []
  for (let top = minY; top <= maxY; top += 4) for (let left = minX; left <= maxX; left += 4) {
    for (let y = top; y <= Math.min(top + 3, maxY); y++) for (let x = left; x <= Math.min(left + 3, maxX); x++) {
      if (pixels[(y * width + x) * 4 + 3] >= 128) ink.push(y * width + x)
    }
  }
  const sub = Math.max(1, Math.ceil(Math.sqrt(count / ink.length)))
  const area = sub * sub
  const scale = height / (maxY + 1 - minY)
  return Array.from({ length: count }, (_, i) => {
    const cell = Math.floor((i + .5) * ink.length * area / count)
    const pixel = ink[Math.floor(cell / area)]
    const local = cell % area
    const x = pixel % width + (local % sub + .5) / sub
    const y = Math.floor(pixel / width) + (Math.floor(local / sub) + .5) / sub
    return [(x - (minX + maxX + 1) / 2) * scale, ((minY + maxY + 1) / 2 - y) * scale, 0]
  })
}

export function sampleFigure(
  f: Figure, pivot: Vec3, resolve: PointResolver | undefined, limit: number, rasterText = textPoints,
): SamplePoint[] {
  const points: SamplePoint[] = []
  const start = f.atAnchor ? pivot : f.origin
  const p = f.data
  if (limit <= 0 || p.count > limit && f.shape !== 'text') throw new CommandIssue('issue.particleLimit', f.offset)
  const place = (offset: Vec3, u: number, edge = 0) => {
    const pos = add(start, offset)
    if (points.length >= limit) throw new CommandIssue('issue.particleLimit', f.offset)
    if (!f.formula && !pos.every(Number.isFinite)) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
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
      const named = resolve?.({ kind: 'pointset', name: f.pointset ?? '' }, MAX_POINTSET_POINTS)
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
      if (f.shape === 'beam') {
        if (Math.hypot(...delta) < 1e-4) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
        place(multiply(delta, .5), .5)
        break
      }
      const count = p.count
      for (let i = 0; i < count; i++) place(multiply(delta, progress(i, count)), progress(i, count))
      break
    }
    case 'helix':
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const angle = tau * p.turns * u
        place([p.radius * Math.cos(angle), p.height * (u - .5), p.radius * Math.sin(angle)], u)
      }
      break
    case 'circle': ring(p.radius, p.count); break
    case 'path':
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const angle = tau * mix(p.from, p.to, u)
        place(plane(p.radius * Math.cos(angle), p.radius * Math.sin(angle)), u)
      }
      break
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
      if (!f.hollow && total > limit) throw new CommandIssue('issue.particleLimit', f.offset)
      for (let x = 0; x <= nx; x++) {
        const interiorColumn = f.hollow && x > 0 && x < nx
        const yStride = interiorColumn && f.shape === 'rect' ? Math.max(1, ny) : 1
        for (let y = 0; y <= ny; y += yStride) {
          const interior = interiorColumn && y > 0 && y < ny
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
      const positions = rasterText(f.text ?? '', p.height, p.count)
      const angle = Math.atan2(-start[0], -start[2])
      const right: Vec3 = f.facing === 'north' ? [-1, 0, 0] : f.facing === 'east' ? [0, 0, -1]
        : f.facing === 'west' ? [0, 0, 1] : f.facing === 'source' ? [Math.cos(angle), 0, -Math.sin(angle)] : [1, 0, 0]
      positions.forEach(([x, y], i) => place([right[0] * x, y, right[2] * x], progress(i, positions.length)))
      break
    }
    case 'sin':
    case 'expr':
    case 'curve': {
      const slots = new FormulaSlotLayout(new Set(['i', 'n', 'u', 'sample.index', 'sample.ordinal', 'sample.count', 'sample.u']))
      const formula = f.formula && slots.bind(f.formula)
      const frame = formula && slots.frame()
      for (let i = 0; i < p.count; i++) {
        const u = progress(i, p.count)
        const pos = formula ? evaluateFormula(formula, slots.attach(
          { i, n: p.count, u, sample: { index: i, ordinal: i, count: p.count, u } }, frame), 'vector') :
          plane((u - .5) * p.width, Math.sin(u * tau * p.cycles) * p.height)
        place(pos, u)
      }
      break
    }
  }
  if (!points.length) throw new CommandIssue('issue.geometry', f.offset, { token: f.shape })
  return points
}
