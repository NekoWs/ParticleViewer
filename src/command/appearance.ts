import { namedColors, parseCommandColor, type RGBA } from './colors.ts'
import { readFormula, type Formula } from './formula.ts'
import { decimal, type CommandInput, type Vec3 } from './input.ts'
import { normalizeRef } from '../assets/texture-reference.ts'

export type { RGBA } from './colors.ts'
export type Curve = { tick: number; value: number; ease: string }[]
export type Style = 'soft_dot' | 'square' | 'line'
export type TrailProfile = { closed: boolean; points: [number, number][] }
export const bloomModes = ['auto', 'native', 'custom'] as const
export const glowModes = ['additive', 'normal', 'none'] as const
type GlowMode = typeof glowModes[number]
export type Look = {
  color?: RGBA; gradient?: [RGBA, RGBA]; colorFormula?: Formula
  size?: [number, number]; relativeSize?: boolean; scale?: number; style?: Style
  texture?: string; model?: string; additive?: boolean; glow?: boolean; billboard?: boolean
  spin?: Vec3; spin_space?: string; uv?: number[]; uv_grid?: Vec3; align_velocity?: boolean; stretch?: number
  depth_fade?: number; distortion?: number; dispersion?: number; refraction_tint?: number
  emission?: number; bloom?: typeof bloomModes[number]
  alpha_curve?: Curve; size_curve?: Curve; red_curve?: Curve; green_curve?: Curve; blue_curve?: Curve
  trail?: number; trail_width?: number[]; trail_color?: [RGBA | null, RGBA | null]
  trail_linger?: number; trail_sides?: number; trail_profile?: TrailProfile
  trail_twist?: number; trail_length?: number; trail_head?: boolean
  light_only?: boolean; through_blocks?: boolean; soft?: number; light?: number; light_intensity?: number
}
const flatGlow = new WeakMap<Look, { mode: GlowMode; implicitBlend: boolean }>()

function resolveGlow(look: Look, mode: GlowMode | undefined) {
  if (mode === undefined) return look
  const implicitBlend = look.additive === undefined
  flatGlow.set(look, { mode, implicitBlend })
  if (implicitBlend) look.additive = mode === 'additive'
  return look
}

function explicitLook(look: Look) {
  const explicit = { ...look }
  if (flatGlow.get(look)?.implicitBlend) delete explicit.additive
  return explicit
}

export function mergeLook(base: Look, changes: Look) {
  const mode = changes.glow === undefined ? flatGlow.get(base)?.mode : flatGlow.get(changes)?.mode
  return resolveGlow({ ...explicitLook(base), ...explicitLook(changes) }, mode)
}

export function removeLookField(look: Look, key: keyof Look) {
  const explicit = explicitLook(look)
  delete explicit[key]
  return resolveGlow(explicit, key === 'glow' ? undefined : flatGlow.get(look)?.mode)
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
export const mixColor = (a: RGBA, b: RGBA, t: number): RGBA =>
  [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)]
export const hidesTrailHead = (look: Look) => (look.trail ?? 0) > 0 && look.trail_head === false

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
  const raw = value ?? input.value('arg.color', 'color')
  return parseCommandColor(raw) ?? input.fail('issue.color', { token: raw })
}

const alias: Record<string, string> = { glowing: 'glow', intensity: 'light_intensity' }
const flags = ['glow', 'additive', 'billboard', 'light_only', 'align_velocity', 'through_blocks', 'trail_head'] as const
const curves = ['alpha_curve', 'size_curve', 'red_curve', 'green_curve', 'blue_curve'] as const
const sceneMaterial = {
  depth_fade: [0, 16], distortion: [0, 32], dispersion: [0, 1], refraction_tint: [0, 1], emission: [0, 8],
} as const
export const isSceneMaterialField = (key: string) => Object.hasOwn(sceneMaterial, key)
export const hasSceneMaterial = (look: Look) => Boolean(look.depth_fade || look.distortion || look.emission)
// The viewer has no shader pack. Keep the authored intensity for edits and disable only the native halo.
export const previewEmission = (look: Look | undefined) => look?.bloom === 'native' ? 0 : look?.emission ?? 0
export const blockLookWords = ['let', 'color', 'alpha', 'scale', 'texture', 'style', 'size', 'glow', 'bloom',
  ...Object.keys(sceneMaterial)] as const
const numeric = {
  scale: [0, Infinity], stretch: [0, 10], ...sceneMaterial,
  trail: [0, 32], trail_sides: [0, 12], trail_linger: [0, 200],
} as const
const worldNumeric: Record<string, [number, number]> = {
  light: [0, 15], light_intensity: [0, Infinity], light_range: [0, Infinity], soft: [0, 4],
}
const otherLookFields = [
  'color', 'gradient', 'style', 'texture', 'model', 'bloom', 'size', 'size_world', 'size_relative', 'uv', 'spin', 'spin_space',
  'trail_width', 'trail_color', 'trail_profile', 'trail_twist', 'trail_length', 'spot', 'light_dir', 'light_falloff', 'light_curve',
]
const fields = new Set([...flags, ...curves, ...Object.keys(numeric), ...Object.keys(worldNumeric), ...otherLookFields, ...Object.keys(alias)])
const emitterFields = new Set([...fields, 'uv_grid'])
const beamFields = new Set(['color', 'gradient', 'texture', 'additive', 'glow', 'through_blocks',
  ...curves, 'light_curve', 'bloom', ...Object.keys(sceneMaterial)])
export const drawingVariables = new Set(['i', 'n', 'u', 'sample'])

export function readLook(input: CommandInput, warnings: Set<string>, context: 'draw' | 'beam' | 'emitter' = 'draw',
  names?: ReadonlySet<string>, completionNames?: ReadonlySet<string>, mark?: (key: string, raw: string) => void): Look {
  const look: Look = {}
  const seen = new Set<string>()
  let glowMode: GlowMode | undefined
  const recognized = context === 'emitter' ? emitterFields : fields
  const available = () => [...(context === 'beam' ? beamFields : recognized)].filter(raw => {
    const key = Object.hasOwn(alias, raw) ? alias[raw] : raw
    const slot = key === 'gradient' ? 'color' : key.startsWith('size_') && key !== 'size_curve' ? 'size' : key
    return !seen.has(slot) && (context !== 'emitter' || key !== 'gradient')
  })
  while (recognized.has(input.peek())) {
    const raw = input.peek()
    input.expect(raw)
    const key = Object.hasOwn(alias, raw) ? alias[raw] : raw
    mark?.(key, raw)
    if (context === 'beam' && !beamFields.has(key) || context === 'emitter' && key === 'gradient') {
      input.fail('issue.option', { label: key })
    }
    const slot = key === 'gradient' ? 'color' : key.startsWith('size_') && key !== 'size_curve' ? 'size' : key
    if (seen.has(slot)) input.fail('issue.duplicate', { label: key })
    seen.add(slot)
    const flag = flags.find(field => field === key)
    const curve = curves.find(field => field === key)
    const number = (Object.keys(numeric) as (keyof typeof numeric)[]).find(field => field === key)
    if (flag === 'glow') {
      input.suggest(glowModes)
      const mode = input.peek()
      const legacyAdditive = mode === 'additive' && /^additive\s+(?:true|false)(?=\s|$)/.test(input.source.slice(input.skip()))
      const canonical = glowModes.find(value => value === mode)
      if (!legacyAdditive && canonical) {
        input.take(mode)
        look.glow = mode !== 'none'
        glowMode = canonical
      } else {
        if (mode === 'true' || mode === 'false') input.take(mode)
        look.glow = mode !== 'false'
      }
    } else if (flag) look[flag] = input.flag()
    else if (curve) look[curve] = readCurve(input, curve)
    else if (number) {
      const [min, max] = numeric[number]
      look[number] = number.startsWith('trail') ? input.integer(key, min, max, 'value') : input.number(key, min, max, 'value')
      if (number !== 'emission' && isSceneMaterialField(number)) warnings.add('warning.worldLook')
      if (number === 'trail_sides' && [1, 2].includes(look[number]!)) input.fail('issue.option', { label: key })
    } else if (Object.hasOwn(worldNumeric, key)) {
      const [min, max] = worldNumeric[key]
      const value = key === 'light' ? input.integer(key, min, max, 'value') : input.number(key, min, max, 'value')
      if (key === 'light' || key === 'light_intensity' || key === 'soft') look[key] = value
      warnings.add('warning.worldLook')
    } else {
      switch (key) {
        case 'color':
          if (input.take('expr')) look.colorFormula = readFormula(input, 'arg.formula',
            names ?? (context === 'emitter' ? undefined : drawingVariables), completionNames)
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
        case 'uv_grid': look.uv_grid = [input.integer(key, 1, 16), input.integer(key, 1, 16), input.integer(key, 1, 16)]; break
        case 'spin': look.spin = input.vector(key); break
        case 'bloom': look.bloom = input.choice(bloomModes); break
        case 'spin_space': look.spin_space = input.choice(['world', 'local']); break
        case 'trail_width': look.trail_width = [input.number(key, 0, 8), input.number(key, 0, 8)]; break
        case 'trail_color': {
          const stop = () => { const raw = input.value('arg.color', 'color'); return raw === 'inherit' ? null : color(input, raw) }
          look.trail_color = [stop(), stop()]
          break
        }
        case 'trail_profile': look.trail_profile = readTrailProfile(input); break
        case 'trail_twist': {
          const twist = readTrailFloat(input, key)
          if (Math.abs(twist) > 3600) input.fail('issue.trailTwist', { max: 3600 })
          look.trail_twist = twist
          break
        }
        case 'trail_length': {
          const length = readTrailFloat(input, key)
          if (length < 0) input.fail('issue.trailLength')
          look.trail_length = length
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
  return resolveGlow(look, glowMode)
}

function readTrailFloat(input: CommandInput, label: string) {
  const value = Math.fround(input.number(label))
  if (!Number.isFinite(value)) input.fail('issue.trailNumber', { label })
  return value
}

function readTrailProfile(input: CommandInput): TrailProfile {
  const closed = input.choice(['open', 'closed']) === 'closed'
  const parts = input.value('trail_profile').split(':', 17)
  const min = closed ? 3 : 2
  if (parts.length < min || parts.length > 16) input.fail('issue.trailProfileCount', { min, max: 16 })
  const points = parts.map((part): [number, number] => {
    const pair = part.split(',')
    if (pair.length !== 2) input.fail('issue.trailProfilePair')
    const [x, y] = pair.map(value => Math.fround(Number(value)))
    if (!pair.every(value => decimal.test(value)) || !Number.isFinite(x) || !Number.isFinite(y)) {
      input.fail('issue.trailNumber', { label: 'trail_profile' })
    }
    if (Math.abs(x) > 4 || Math.abs(y) > 4) input.fail('issue.trailProfileCoordinate', { max: 4 })
    return [x, y]
  })
  for (let index = 0; index < points.length - Number(!closed); index++) {
    const [x, y] = points[index]
    const [nextX, nextY] = points[(index + 1) % points.length]
    if (x === nextX && y === nextY) input.fail('issue.trailProfileEdge')
  }
  return { closed, points }
}
