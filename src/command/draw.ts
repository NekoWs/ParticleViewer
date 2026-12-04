import { color, drawingVariables, ease, readLook, type Look, type RGBA } from './appearance.ts'
import { readFormula, type Formula } from './formula.ts'
import { decimal, MAX_PARTICLES, MAX_TICK, type CommandInput, type Vec3 } from './input.ts'
import { readExpression, type ExpressionProgram } from './expression.ts'
import { readMorph, type MorphOptions } from './morph.ts'

export const shapes = ['dot', 'field', 'line', 'beam', 'helix', 'circle', 'disc', 'triangle', 'hexagram',
  'rect', 'sphere', 'cuboid', 'text', 'sin', 'expr', 'pointset'] as const
type Shape = typeof shapes[number]
type Plane = 'xy' | 'xz' | 'yz'
type Entrance = { mode: 'fade' | 'grow' | 'fade_grow'; ticks: number; ease: string }
export type Figure = {
  shape: Shape; origin: Vec3; end: Vec3; data: Record<string, number>; look: Look; life: number; offset: number
  plane: Plane; stagger: number; entrance?: Entrance; formula?: Formula; text?: string; facing?: string; pointset?: string
  hollow: boolean; edges: boolean; edgeGap: number; taper: boolean; thickness?: number
  velocity?: Vec3; force?: Vec3; forceTicks: number; atAnchor: boolean
}

type Timed = { tick: number; duration: number; ease: string }
export type Action =
  | (Timed & { type: 'move' | 'pivot'; vector: Vec3 })
  | (Timed & { type: 'move_path'; points: Vec3[] })
  | (Timed & { type: 'rotate'; axis: Vec3; angle: number })
  | (Timed & { type: 'spin'; axis: Vec3; angle: number })
  | (Timed & { type: 'scale_by' | 'scale_to' | 'move_offset'; ratio: number })
  | (Timed & { type: 'recolor'; color: RGBA })
  | (Timed & { type: 'fade_in' | 'fade_out' | 'fade_out_keep' | 'stop_continuous' | 'destroy_after' | 'retire' })
  | (Timed & { type: 'pulse'; peak: number; period: number; cycles: number })
  | (Timed & { type: 'expression'; local: boolean; evaluate: ExpressionProgram; offset: number })
  | (Timed & { type: 'morph'; options: MorphOptions })
  | (Timed & { type: 'variable'; name: string; mode: 'set' | 'live' | 'ease'; value: number | Formula; offset: number })
export interface DrawCommand {
  kind: 'draw'
  figures: Figure[]
  actions: Action[]
  pivot: Vec3
  name?: string
  dryrun: boolean
}

const planeFigures = new Set<Shape>(['circle', 'disc', 'triangle', 'hexagram', 'rect', 'sin'])
const MAX_ACTION_TICK = Math.floor(MAX_TICK / 50)
const geometry: Partial<Record<Shape, [string, number, ('count' | 'signed')?][]>> = {
  field: [['count', 1, 'count']], line: [['count', 24, 'count']],
  helix: [['radius', 1], ['height', 2], ['turns', 2, 'signed'], ['count', 64, 'count']],
  circle: [['radius', 1.5], ['count', 48, 'count']],
  sphere: [['radius', 1.5], ['count', 128, 'count']],
  disc: [['radius', 1.5], ['perimeter', 48, 'count'], ['layers', 6, 'count']],
  triangle: [['radius', 1.5], ['segments', 12, 'count']],
  hexagram: [['radius', 1.5], ['segments', 12, 'count']],
  rect: [['width', 2], ['height', 2], ['density', 10, 'count']],
  cuboid: [['width', 2], ['height', 2], ['depth', 2], ['density', 5, 'count']],
  sin: [['width', 3], ['height', .75], ['cycles', 1, 'signed'], ['count', 48, 'count']],
  expr: [['count', 48, 'count']],
}

export function parseDraw(input: CommandInput, quick: boolean, warnings: Set<string>): DrawCommand {
  const shape = input.choice(shapes)
  const name = input.take('as') ? input.name() : undefined
  const explicitPivot = input.take('group_pivot') ? input.position() : undefined
  const figures = [readFigure(input, shape, quick, warnings)]
  while (input.take('also')) figures.push(readFigure(input, input.choice(shapes), quick, warnings))
  const pivot = explicitPivot ?? (figures[0].atAnchor ? [0, 0, 0] : figures[0].origin)
  const actions = readActions(input)
  return { kind: 'draw', figures, pivot, actions, name, dryrun: input.finish() }
}

function readFigure(input: CommandInput, shape: Shape, quick: boolean, warnings: Set<string>): Figure {
  const offset = input.last
  const segment = shape === 'line' || shape === 'beam'
  const required = (key: string) => {
    if (quick) return input.take(key)
    input.expect(key)
    return true
  }
  const pointset = shape === 'pointset' ? input.name() : undefined
  const hasStart = required(segment ? 'from' : 'at')
  const atAnchor = hasStart && shape === 'field' && input.take('anchor')
  const position = hasStart && !atAnchor ? input.position() : undefined
  const end: Vec3 = segment && required('to') ? input.position() : [-1.5, 1, 4]
  const data: Record<string, number> = {}
  const cubeSize = shape === 'cuboid' && input.take('size') ? input.number('size', Number.MIN_VALUE) : undefined
  for (const [key, fallback, type] of geometry[shape] ?? []) {
    if (cubeSize !== undefined && ['width', 'height', 'depth'].includes(key)) data[key] = cubeSize
    else if (!required(key)) data[key] = fallback
    else if (type === 'count') data[key] = input.integer(key, key === 'density' ? 2 : 1, MAX_PARTICLES)
    else data[key] = input.number(key, type === 'signed' ? -Infinity : 0)
  }
  if ((shape === 'cuboid' || shape === 'rect') && Math.max(data.width, data.height, data.depth ?? 0) === 0) {
    input.fail('issue.geometry', { token: shape })
  }
  let text: string | undefined
  let facing: string | undefined
  if (shape === 'text') {
    if (!quick) input.expect('text')
    else if (!input.take('text') && input.peek()) input.want('text')
    text = input.value('arg.text')
    data.height = input.take('size') ? input.number('size', Number.MIN_VALUE) : 2
    data.count = input.take('count') ? input.integer('count', 1, MAX_PARTICLES) : 1024
    facing = input.take('facing') ? input.choice(['source', 'north', 'south', 'east', 'west']) : quick ? 'source' : 'south'
    warnings.add('warning.textFont')
  }
  const formula = shape === 'expr' ? readFormula(input, 'arg.formula', drawingVariables) : undefined
  const plane = planeFigures.has(shape) && input.take('axis') ? input.choice(['xy', 'xz', 'yz']) : shape === 'sin' ? 'xy' : 'xz'
  const thickness = shape === 'beam' ? input.take('thickness') ? input.number('thickness', Number.MIN_VALUE) : .1 : undefined
  const taper = ['line', 'beam', 'helix'].includes(shape) && input.take('taper') ? input.flag() : shape === 'beam'
  const edges = shape === 'cuboid' && input.take('edges')
  if (edges && Math.min(data.width, data.height, data.depth) <= 0) input.fail('issue.geometry', { token: shape })
  const edgeGap = edges && input.take('edge_gap') ? input.integer('edge_gap') : 0
  const hollow = !edges && ['rect', 'cuboid'].includes(shape) && input.take('hollow') ? input.flag() : false
  const velocity = shape === 'field' && input.take('velocity') ? input.vector('velocity') : undefined
  const force = shape === 'field' && input.take('force') ? input.vector('force') : undefined
  const forceTicks = force && input.take('force_ticks') ? input.integer('force_ticks', -1) : -1
  const look = input.take('look') ? readLook(input, warnings, shape === 'beam' ? 'beam' : 'draw') : {}
  if (quick) look.glow ??= true
  const life = input.take('life') ? input.integer('life', -1) : quick ? 100 : -1
  const stagger = input.take('stagger') ? input.integer('stagger', 0, MAX_TICK - 1) : 0
  if (stagger && ['field', 'dot'].includes(shape)) input.fail('issue.option', { label: 'stagger' })
  let entrance: Entrance | undefined
  if (input.take('enter')) {
    entrance = { mode: input.choice(['fade', 'grow', 'fade_grow']), ticks: input.integer('arg.ticks', 1), ease: ease(input, 'ease_out_quad', false) }
  }
  const height = planeFigures.has(shape) && plane !== 'xz' || ['sphere', 'cuboid', 'helix', 'text'].includes(shape) ? 1.6 : .3
  const origin = position ?? (segment ? [1.5, 1, 4] : [0, height, 4])
  return { shape, origin, end, data, look, life, offset, plane, stagger, entrance, formula, text, facing, pointset,
    hollow, edges, edgeGap, taper, thickness, velocity, force, forceTicks, atAnchor }
}

export function readActions(input: CommandInput): Action[] {
  const actions: Action[] = []
  let tick = 0
  while (input.take('then')) {
    const type = input.choice(['delay', 'pivot', 'follow', 'anchor', 'move', 'move_offset', 'move_path', 'rotate',
      'recolor', 'scale_by', 'scale_to', 'spin', 'pulse', 'fade_in', 'fade_out', 'fade_out_keep',
      'expression', 'entity', 'variable', 'stop_continuous', 'destroy_after', 'retire', 'morph', 'if', 'repeat', 'call'])
    const offset = input.last
    const timed = (fallback = 'linear'): Timed => {
      const duration = input.integer('arg.ticks', 0, MAX_ACTION_TICK)
      if (tick + duration > MAX_ACTION_TICK) input.fail('issue.timeLimit')
      return { tick, duration, ease: ease(input, fallback) }
    }
    const instant = { tick, duration: 0, ease: 'linear' }
    switch (type) {
      case 'delay':
        tick += input.integer('arg.ticks', 0, MAX_ACTION_TICK)
        if (tick > MAX_ACTION_TICK) input.fail('issue.timeLimit')
        break
      case 'pivot':
      case 'anchor':
        if (type === 'anchor' && !input.take('fixed')) input.fail('issue.worldCommand', { token: type }, offset, 'unsupported')
        actions.push({ ...instant, type: 'pivot', vector: input.position() })
        break
      case 'move': {
        const vector = input.vector(type)
        actions.push({ ...timed(), type, vector })
        break
      }
      case 'move_offset':
      case 'scale_by':
      case 'scale_to': {
        const ratio = input.number(type, type === 'move_offset' ? -Infinity : 0)
        actions.push({ ...timed(), type, ratio })
        break
      }
      case 'move_path': {
        const duration = input.integer('arg.ticks', 0, MAX_ACTION_TICK)
        if (tick + duration > MAX_ACTION_TICK) input.fail('issue.timeLimit')
        const points = input.value('arg.path').split(';').map(point => {
          const parts = point.split(',')
          if (parts.length !== 3 || parts.some(part => !decimal.test(part) || !Number.isFinite(Number(part)))) input.fail('issue.path')
          return parts.map(Number) as Vec3
        })
        if (points.length < 2) input.fail('issue.path')
        actions.push({ tick, duration, ease: ease(input, 'linear'), type, points })
        break
      }
      case 'spin':
      case 'rotate': {
        const axis = input.vector('arg.axis')
        if (!Math.hypot(...axis)) input.fail('issue.geometry', { token: type })
        const angle = input.number('arg.angle') * Math.PI / 180
        actions.push({ ...(type === 'spin' ? instant : timed()), type, axis, angle })
        break
      }
      case 'recolor': {
        const rgba = color(input)
        actions.push({ ...timed(), type, color: rgba })
        break
      }
      case 'fade_in':
      case 'fade_out':
      case 'fade_out_keep':
        actions.push({ ...timed(type === 'fade_in' ? 'ease_out' : 'ease_in'), type })
        break
      case 'pulse': {
        const peak = input.number(type, 0)
        const period = input.integer('arg.ticks', 1)
        const cycles = input.take('cycles') ? input.integer('cycles', -1) : -1
        if (cycles === 0 || cycles > 0 && tick + period * 2 * cycles > MAX_ACTION_TICK) input.fail('issue.timeLimit')
        actions.push({ ...instant, type, peak, period, cycles })
        break
      }
      case 'expression': {
        const local = input.take('local')
        const duration = input.integer('arg.ticks', 0, MAX_ACTION_TICK)
        if (tick + duration > MAX_ACTION_TICK) input.fail('issue.timeLimit')
        actions.push({ ...instant, type, local, duration, evaluate: readExpression(input), offset })
        break
      }
      case 'morph': {
        if (actions.some(action => action.type === 'expression')) input.fail('issue.morphExpression', {}, offset)
        const options = readMorph(input)
        actions.push({ ...instant, type, options, duration: options.ticks + options.stagger })
        break
      }
      case 'variable': {
        const mode = input.choice(['set', 'live', 'ease'] as const)
        const name = input.name()
        if (tick !== 0) input.fail('issue.variableTime', {}, offset)
        if (mode === 'set' && (actions.some(action => action.type !== 'variable' || action.mode !== 'set'))) {
          input.fail('issue.variableTime', {}, offset)
        }
        if (mode === 'set' && actions.some(action => action.type === 'variable' && action.name === name)) {
          input.fail('issue.duplicate', { label: name }, offset)
        }
        const value = mode === 'set' ? input.number('arg.scalar') : readFormula(input)
        actions.push({ ...(mode === 'ease' ? timed() : instant), type, name, mode, value, offset })
        break
      }
      case 'stop_continuous': actions.push({ ...instant, type }); break
      case 'destroy_after':
      case 'retire': {
        const duration = type === 'destroy_after' || input.take('grace') ? input.integer('arg.ticks', 0, MAX_ACTION_TICK) : 2
        if (tick + duration > MAX_ACTION_TICK) input.fail('issue.timeLimit')
        actions.push({ ...instant, type, duration })
        break
      }
      default: input.fail('issue.unsupportedAction', { token: type }, offset, 'unsupported')
    }
  }
  return actions
}
