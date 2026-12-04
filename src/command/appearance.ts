import { namedColors } from './colors.ts'
import { readFormula, type Formula } from './formula.ts'
import { decimal, type CommandInput, type Vec3 } from './input.ts'
import { normalizeRef } from '../assets/texture-reference.ts'

export type RGBA = [number, number, number, number]
export type Curve = { tick: number; value: number; ease: string }[]
export type Style = 'soft_dot' | 'square' | 'line'
export type Look = {
  color?: RGBA; gradient?: [RGBA, RGBA]; colorFormula?: Formula
  size?: [number, number]; relativeSize?: boolean; scale?: number; style?: Style
  texture?: string; model?: string; additive?: boolean; glow?: boolean; billboard?: boolean
  spin?: Vec3; spin_space?: string; uv?: number[]; align_velocity?: boolean; stretch?: number
  emission?: number; alpha_curve?: Curve; size_curve?: Curve; red_curve?: Curve; green_curve?: Curve; blue_curve?: Curve
  trail?: number; trail_width?: number[]; trail_color?: [RGBA | null, RGBA | null]
  trail_linger?: number; trail_sides?: number; light_only?: boolean; through_blocks?: boolean
}

const bezier: Record<string, [number, number, number, number]> = {
  ease_in: [.42, 0, 1, 1], ease_out: [0, 0, .58, 1], ease_in_out: [.42, 0, .58, 1],
  ease_in_quad: [.55, .085, .68, .53], ease_out_quad: [.25, .46, .45, .94], ease_in_out_quad: [.455, .03, .515, .955],
  ease_in_cubic: [.55, .055, .675, .19], ease_out_cubic: [.215, .61, .355, 1], ease_in_out_cubic: [.645, .045, .355, 1],
  ease_in_bounce: [.71, .01, .53, 1.61], ease_out_bounce: [.29, -.61, .47, .99],
  ease_in_elastic: [.56, .01, .73, 1.61], ease_out_elastic: [.25, -.61, .44, .99],
}
const normalizeEase = (key: string) => key.toLowerCase().replaceAll('-', '_')
const validEase = (key: string) => ['linear', 'none', 'step'].includes(key) || Object.hasOwn(bezier, key)
export const clamp01 = (value: number) => Math.max(0, Math.min(1, value))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mixColor = (a: RGBA, b: RGBA, t: number) => a.map((v, i) => mix(v, b[i], t)) as RGBA

export function ease(input: CommandInput, fallback: string, acceptsAlias = true) {
  if (!input.take('ease') && !(acceptsAlias && input.take('easing'))) return fallback
  input.suggest(['linear', 'none', 'step', ...Object.keys(bezier)], 'value')
  const mode = normalizeEase(input.value('arg.easing'))
  if (!validEase(mode)) input.fail('issue.easing', { token: mode })
  return mode
}

export function easeAt(mode: string, time: number) {
  if (time <= 0) return 0
  if (time >= 1) return 1
  if (mode === 'none' || mode === 'step') return 0
  const curve = bezier[mode]
  if (!curve) return time
  const [x1, y1, x2, y2] = curve
  const cubic = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3
  let low = 0
  let high = 1
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2
    if (cubic(mid, x1, x2) < time) low = mid
    else high = mid
  }
  return cubic((low + high) / 2, y1, y2)
}

export function curveAt(curve: Curve | undefined, tick: number, fallback = 1) {
  if (!curve?.length) return fallback
  if (tick <= curve[0].tick) return curve[0].value
  if (tick >= curve.at(-1)!.tick) return curve.at(-1)!.value
  const next = curve.findIndex(frame => frame.tick >= tick)
  if (next === 0) return curve[0].value
  if (next === -1) return curve.at(-1)!.value
  const a = curve[next - 1]
  const b = curve[next]
  return mix(a.value, b.value, easeAt(b.ease, (tick - a.tick) / (b.tick - a.tick)))
}

function readCurve(input: CommandInput, key: string): Curve {
  const points = input.value(key).split(',').map(part => {
    const [tick, value, mode = 'linear', ...tail] = part.split(':')
    const easing = normalizeEase(mode)
    if (!decimal.test(tick) || !decimal.test(value ?? '') || !validEase(easing) || tail.length ||
      Number(tick) < 0 || !Number.isFinite(Number(tick)) || !Number.isFinite(Number(value))) input.fail('issue.curve', { label: key })
    return { tick: Number(tick), value: Number(value), ease: easing }
  }).sort((a, b) => a.tick - b.tick)
  if (points.length > 256) input.fail('issue.curve', { label: key })
  return points
}

export function color(input: CommandInput, value?: string): RGBA {
  if (value === undefined) input.suggest(Object.keys(namedColors), 'value')
  const raw = value ?? input.value('arg.color')
  const key = raw.trim().toLowerCase()
  const hex = (Object.hasOwn(namedColors, key) ? namedColors[key] : raw).replace(/^#/, '')
  if (!/^(?:[\da-f]{6}|[\da-f]{8})$/i.test(hex)) input.fail('issue.color', { token: raw })
  return [0, 2, 4, 6].map(i => i === 6 && hex.length === 6 ? 1 : parseInt(hex.slice(i, i + 2), 16) / 255) as RGBA
}

const alias: Record<string, string> = { glowing: 'glow', intensity: 'light_intensity' }
const flags = ['glow', 'additive', 'billboard', 'light_only', 'align_velocity', 'through_blocks'] as const
const curves = ['alpha_curve', 'size_curve', 'red_curve', 'green_curve', 'blue_curve'] as const
const numeric = {
  scale: [0, Infinity], stretch: [0, 10], emission: [0, 8],
  trail: [0, 32], trail_sides: [0, 12], trail_linger: [0, 200],
} as const
const worldNumeric: Record<string, [number, number]> = {
  light: [0, 15], light_intensity: [0, Infinity], light_range: [0, Infinity], soft: [0, 4],
  depth_fade: [0, 16], distortion: [0, 32], dispersion: [0, 1], refraction_tint: [0, 1],
}
const otherLookFields = [
  'color', 'gradient', 'style', 'texture', 'model', 'size', 'size_world', 'size_relative', 'uv', 'spin', 'spin_space',
  'trail_width', 'trail_color', 'spot', 'light_dir', 'light_falloff', 'light_curve',
]
const fields = new Set([...flags, ...curves, ...Object.keys(numeric), ...Object.keys(worldNumeric), ...otherLookFields, ...Object.keys(alias)])
const beamFields = new Set(['color', 'gradient', 'texture', 'additive', 'glow', 'through_blocks', ...curves, 'light_curve'])
export const drawingVariables = new Set(['i', 'n', 'u'])

export function readLook(input: CommandInput, warnings: Set<string>, context: 'draw' | 'beam' | 'emitter' = 'draw', names?: ReadonlySet<string>): Look {
  const look: Look = {}
  const seen = new Set<string>()
  const available = () => [...(context === 'beam' ? beamFields : fields)].filter(raw => {
    const key = Object.hasOwn(alias, raw) ? alias[raw] : raw
    const slot = key === 'gradient' ? 'color' : key.startsWith('size_') && key !== 'size_curve' ? 'size' : key
    return !seen.has(slot) && (context !== 'emitter' || key !== 'gradient')
  })
  while (fields.has(input.peek())) {
    const raw = input.peek()
    input.expect(raw)
    const key = Object.hasOwn(alias, raw) ? alias[raw] : raw
    if (context === 'beam' && !beamFields.has(key) || context === 'emitter' && key === 'gradient') {
      input.fail('issue.option', { label: key })
    }
    const slot = key === 'gradient' ? 'color' : key.startsWith('size_') && key !== 'size_curve' ? 'size' : key
    if (seen.has(slot)) input.fail('issue.duplicate', { label: key })
    seen.add(slot)
    const flag = flags.find(field => field === key)
    const curve = curves.find(field => field === key)
    const number = (Object.keys(numeric) as (keyof typeof numeric)[]).find(field => field === key)
    if (flag) look[flag] = input.flag()
    else if (curve) look[curve] = readCurve(input, curve)
    else if (number) {
      const [min, max] = numeric[number]
      look[number] = number.startsWith('trail') ? input.integer(key, min, max, 'value') : input.number(key, min, max, 'value')
      if (number === 'trail_sides' && [1, 2].includes(look[number]!)) input.fail('issue.option', { label: key })
    } else if (Object.hasOwn(worldNumeric, key)) {
      const [min, max] = worldNumeric[key]
      if (key === 'light') input.integer(key, min, max, 'value')
      else input.number(key, min, max, 'value')
      warnings.add('warning.worldLook')
    } else {
      switch (key) {
        case 'color':
          if (input.take('expr')) look.colorFormula = readFormula(input, 'arg.formula', names ?? (context === 'emitter' ? undefined : drawingVariables))
          else look.color = color(input)
          break
        case 'gradient': look.gradient = [color(input), color(input)]; break
        case 'size':
        case 'size_world':
        case 'size_relative': {
          const width = input.number(key, -1024, 1024)
          look.size = [width, key === 'size' ? width : input.number(key, -1024, 1024)]
          look.relativeSize = key === 'size_relative'
          break
        }
        case 'style': {
          look.style = input.choice<Style>(['square', 'soft_dot', 'line'])
          break
        }
        case 'texture':
          input.suggest([], 'texture')
          look.texture = input.value('arg.texture')
          if (look.texture.length > 256 || /^(particle|sheet):/.test(look.texture) && !normalizeRef(look.texture)) {
            input.fail('issue.textureReference', { token: look.texture })
          }
          break
        case 'model':
          input.suggest(['none', 'particledrawing:builtin/cube', 'particledrawing:builtin/octahedron'], 'value')
          look.model = input.value('arg.model')
          if (!['none', 'particledrawing:builtin/cube', 'particledrawing:builtin/octahedron'].includes(look.model)) warnings.add('warning.resource')
          break
        case 'uv': look.uv = [0, 0, 0, 0].map(() => input.number(key)); break
        case 'spin': look.spin = input.vector(key); break
        case 'spin_space': look.spin_space = input.choice(['world', 'local']); break
        case 'trail_width': look.trail_width = [input.number(key, 0, 8), input.number(key, 0, 8)]; break
        case 'trail_color': {
          const stop = () => { const raw = input.value('arg.color'); return raw === 'inherit' ? null : color(input, raw) }
          look.trail_color = [stop(), stop()]
          break
        }
        case 'light_dir': input.number(key); input.number(key); warnings.add('warning.worldLook'); break
        case 'light_curve': readCurve(input, key); warnings.add('warning.worldLook'); break
        case 'spot':
        case 'light_falloff': input.value(key); warnings.add('warning.worldLook'); break
      }
    }
  }
  if (input.done) input.suggest(available())
  if (!seen.size) input.want('arg.look')
  if (look.spin_space && !look.spin) input.fail('issue.option', { label: 'spin_space' })
  return look
}
