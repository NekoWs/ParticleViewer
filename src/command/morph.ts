import { readFormula, type Formula } from './formula.ts'
import { MAX_POINTSET_POINTS, MAX_PROGRAM_MEMBERS, MAX_RECIPE_SEEDS, type CommandInput, type Vec3 } from './input.ts'
import type { RGBA } from './appearance.ts'

export type PointTarget =
  | { kind: 'formula'; count?: number; position: Formula }
  | { kind: 'points'; points: Vec3[] }
  | { kind: 'text'; count?: number; text: string; height: number }
  | { kind: 'pointset' | 'group'; name: string }
  | { kind: 'image'; asset: string; resource: boolean; spacing: number; alpha: number; stride: number; plane: 'xy' | 'xz' | 'yz' }
  | { kind: 'mesh'; asset: string; resource: boolean; count?: number; seed: number }

export type MorphOptions = {
  target: PointTarget
  offset: number
  yaw?: Formula; pitch?: Formula; size?: Formula; control1?: Formula; control2?: Formula
  ticks: number; stagger: number; loop: number; max_speed: number; max_accel: number; converge: number
  path: 'straight' | 'quadratic' | 'cubic'
  easing: 'linear' | 'in_quad' | 'out_quad' | 'in_out_quad' | 'out_cubic' | 'in_out_cubic' | 'out_back'
  wobble: 'none' | 'bell' | 'noise' | 'vortex'; strength: number; peaks: number
  allocation: 'nearest' | 'index' | 'angle'
  dynamic: boolean; keep_velocity: boolean; attributes?: boolean; space: 'world' | 'local'
}
export type PointCloud = Vec3[] & { metadata?: { u: number; color?: RGBA; normal?: Vec3; uv?: [number, number]; face?: number; area?: number }[] }
export type PointResolver = (target: PointTarget, count: number) => PointCloud
const slotVars = new Set(['i', 'n', 'u', 't'])
const fields = ['yaw', 'pitch', 'size', 'control1', 'control2', 'ticks', 'stagger', 'loop', 'max_speed', 'max_accel',
  'converge', 'path', 'easing', 'wobble', 'allocation', 'dynamic', 'keep_velocity', 'attributes', 'space'] as const

export function readPointTarget(input: CommandInput, allowAll: boolean): PointTarget {
  const kind = input.choice(['formula', 'points', 'text', 'image', 'mesh', 'group', 'pointset'])
  switch (kind) {
    case 'formula': return { kind, count: allowAll && input.take('all') ? undefined : input.integer('count', 1, MAX_POINTSET_POINTS),
      position: readFormula(input, 'arg.formula', slotVars) }
    case 'points': return { kind, points: Array.from({ length: input.integer('count', 1, MAX_POINTSET_POINTS) }, () => input.vector('point')) }
    case 'text': {
      const text = input.value('arg.text')
      if (!text.trim() || text.length > 512) input.fail('issue.geometry', { token: 'text' })
      const height = input.take('size') ? input.number('size', .001, 1e6) : 2
      return { kind, text, height, count: input.take('count') ? input.integer('count', 1, MAX_POINTSET_POINTS) : undefined }
    }
    case 'group':
    case 'pointset': return { kind, name: input.name(kind) }
    case 'image':
    case 'mesh': {
      const resource = input.choice(['file', 'resource']) === 'resource'
      const asset = input.value('arg.path')
      if (kind === 'mesh') {
        const count = input.take('count') ? input.integer('count', 1, MAX_RECIPE_SEEDS) : undefined
        return { kind, resource, asset, count, seed: input.take('seed') ? input.integer('seed', -2147483648) : 0 }
      }
      const spacing = input.take('pixel_spacing') ? input.number('pixel_spacing', Number.MIN_VALUE) : .05
      const alpha = input.take('alpha') ? input.number('alpha', 0, 1) : 0
      const stride = input.take('stride') ? input.integer('stride', 1, MAX_RECIPE_SEEDS) : 1
      const plane = input.take('plane') ? input.choice(['xy', 'xz', 'yz'] as const) : 'xy'
      return { kind, resource, asset, spacing, alpha, stride, plane }
    }
  }
}

export function readMorph(input: CommandInput): MorphOptions {
  const offset = input.last
  let target: PointTarget
  if (input.take('target')) target = readPointTarget(input, true)
  else {
    input.expect('slots')
    const count = input.take('all') ? undefined : input.integer('slots', 1, MAX_PROGRAM_MEMBERS)
    target = { kind: 'formula', count, position: readFormula(input, 'arg.formula', slotVars) }
  }
  const options: MorphOptions = {
    target, offset, ticks: 40, stagger: 0, loop: 0, max_speed: 0, max_accel: 0, converge: .05,
    path: 'straight', easing: 'linear', wobble: 'none', strength: 0, peaks: 1, allocation: 'nearest',
    dynamic: false, keep_velocity: false, space: 'world',
  }
  const seen = new Set<string>()
  while (fields.includes(input.peek() as typeof fields[number])) {
    const field = input.choice(fields)
    if (seen.has(field)) input.fail('issue.duplicate', { label: field })
    seen.add(field)
    switch (field) {
      case 'yaw': case 'pitch': case 'size': case 'control1': case 'control2':
        options[field] = readFormula(input, 'arg.formula', slotVars); break
      case 'ticks': case 'stagger': options[field] = input.integer(field); break
      case 'loop': options.loop = input.integer(field, -1); break
      case 'max_speed': case 'max_accel': options[field] = input.number(field, 0); break
      case 'converge': options.converge = input.number(field, Number.MIN_VALUE); break
      case 'path': options.path = input.choice(['straight', 'quadratic', 'cubic'] as const); break
      case 'easing': {
        const modes = ['linear', 'in_quad', 'out_quad', 'in_out_quad', 'out_cubic', 'in_out_cubic', 'out_back']
        input.suggest(modes, 'value')
        const easing = input.value('arg.easing').toLowerCase()
        if (easing === 'none') options.easing = 'linear'
        else if (easing === 'back') options.easing = 'out_back'
        else if (modes.includes(easing)) options.easing = easing as MorphOptions['easing']
        else input.fail('issue.easing', { token: easing })
        break
      }
      case 'wobble':
        options.wobble = input.choice(['none', 'bell', 'noise', 'vortex'] as const)
        if (input.take('strength')) options.strength = input.number('strength', 0)
        if (input.take('peaks')) options.peaks = input.number('peaks')
        break
      case 'allocation': options.allocation = input.choice(['nearest', 'index', 'angle'] as const); break
      case 'dynamic': case 'keep_velocity': case 'attributes': options[field] = input.choice(['true', 'false']) === 'true'; break
      case 'space': options.space = input.choice(['world', 'local'] as const); break
    }
  }
  if (input.done) input.suggest(fields.filter(field => !seen.has(field)))
  if (target.kind !== 'formula' && (options.yaw || options.pitch || options.size || options.attributes || options.dynamic)) {
    input.fail('issue.morphStatic', {}, offset)
  }
  options.attributes ??= Boolean(options.yaw || options.pitch || options.size)
  return options
}
