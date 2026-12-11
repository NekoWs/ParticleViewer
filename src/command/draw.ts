import { color, drawingVariables, ease, readLook, type Look, type RGBA } from './appearance.ts'
import { BlockInput } from './block.ts'
import { colorFormula, compileFormula, formulaTokens, readFormula, type Formula } from './formula.ts'
import { decimal, CommandInput, CommandIssue, MAX_COMPOSE_SAMPLES, MAX_DRAW_MEMBERS, MAX_PROGRAM_CALL_DEPTH, MAX_PROGRAM_EXPANSION, MAX_PROGRAM_MEMBERS, MAX_PROGRAM_REPEAT, MAX_RECIPE_SEEDS, MAX_TICK, type Vec3 } from './input.ts'
import { readExpression, type ExpressionProgram } from './expression.ts'
import { readMorph, type MorphOptions } from './morph.ts'

export const shapes = ['dot', 'field', 'line', 'beam', 'helix', 'circle', 'disc', 'triangle', 'hexagram',
  'rect', 'sphere', 'cuboid', 'text', 'sin', 'expr', 'pointset', 'curve', 'path'] as const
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
  | (Timed & { type: 'morph'; options: MorphOptions; targetPoints?: Vec3[] })
  | (Timed & { type: 'variable'; name: string; mode: 'set' | 'live' | 'ease'; value: number | Formula; offset: number })
  | (Timed & { type: 'delay' })
  | (Timed & { type: 'repeat'; times: number; body: string; offset: number })
  | (Timed & { type: 'if'; condition: Formula; yes: Action[]; no: Action[]; offset: number })
  | (Timed & { type: 'call'; name: string; arguments: Record<string, string>; offset: number })
export interface DrawCommand {
  kind: 'draw'
  figures: Figure[]
  actions: Action[]
  pivot: Vec3
  name?: string
  dryrun: boolean
}

const planeFigures = new Set<Shape>(['circle', 'disc', 'triangle', 'hexagram', 'rect', 'sin', 'path'])
const curveVariables = new Set([...drawingVariables, 'sample'])
const curveTerminators = new Set(['look', 'life', 'stagger', 'enter', 'also', 'then', 'dryrun'])
const MAX_INITIAL_VARIABLES = 8192
const MAX_PROGRAM_VISITS = 262_144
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
  curve: [['count', 48, 'count']],
  path: [['radius', 1.5], ['from', 0, 'signed'], ['to', 1, 'signed'], ['count', 48, 'count']],
}

export function parseDraw(input: CommandInput, quick: boolean, warnings: Set<string>): DrawCommand {
  const shape = readShape(input)
  const name = input.take('as') ? input.name() : undefined
  const explicitPivot = input.take('group_pivot') ? input.position() : undefined
  const figures = readFigures(input, quick ? 'quick' : 'draw', warnings, shape)
  const pivot = explicitPivot ?? (figures[0].atAnchor ? [0, 0, 0] : figures[0].origin)
  const actions = readActions(input)
  return { kind: 'draw', figures, pivot, actions, name, dryrun: input.finish() }
}

type DrawMode = 'quick' | 'draw' | 'append'

export function readFigures(input: CommandInput, mode: DrawMode, warnings: Set<string>, shape = readShape(input)) {
  const figures = [readFigure(input, shape, mode, warnings)]
  while (input.take('also')) figures.push(readFigure(input, readShape(input), mode, warnings))
  return figures
}

function readShape(input: CommandInput) {
  return withDrawHints(input, () => input.choice(shapes))
}

function withDrawHints<T>(input: CommandInput, read: () => T) {
  const previous = input.hintContext
  input.hintContext = 'draw'
  try {
    return read()
  } finally {
    input.hintContext = previous
  }
}

export function readComposeFigure(input: CommandInput, shape: Shape, warnings: Set<string>): Figure {
  return readFigure(input, shape, 'compose', warnings)
}

function readFigure(input: CommandInput, shape: Shape, mode: DrawMode | 'compose', warnings: Set<string>): Figure {
  const local = mode === 'compose'
  const quick = local || mode === 'quick'
  const offset = input.last
  const segment = shape === 'line' || shape === 'beam'
  const required = (key: string) => {
    if (quick) return input.take(key)
    input.expect(key)
    return true
  }
  const pointset = shape === 'pointset' ? input.name('pointset') : undefined
  const placed = (key: string) => {
    if (!local || !segment) return required(key)
    input.expect(key)
    return true
  }
  const coordinates = () => local ? input.vector('arg.position') : input.position()
  const hasStart = segment ? placed('from') :
    local || mode === 'append' ? required('at') : withDrawHints(input, () => input.take('at'))
  const atAnchor = hasStart && !local && shape === 'field' && input.take('anchor')
  const position = hasStart && !atAnchor ? coordinates() : undefined
  const end: Vec3 = segment && placed('to') ? coordinates() : [-1.5, 1, 4]
  const data: Record<string, number> = {}
  const cubeSize = shape === 'cuboid' && input.take('size') ? input.number('size', Number.MIN_VALUE) : undefined
  for (const [key, fallback, type] of geometry[shape] ?? []) {
    if (cubeSize !== undefined && ['width', 'height', 'depth'].includes(key)) data[key] = cubeSize
    else if (local && key === 'count' || !required(key)) data[key] = fallback
    else if (type === 'count') {
      const limit = local ? MAX_COMPOSE_SAMPLES : key === 'count' ? MAX_DRAW_MEMBERS : MAX_PROGRAM_MEMBERS
      data[key] = input.integer(key, key === 'density' ? 2 : 1, limit)
    } else data[key] = input.number(key, type === 'signed' ? -Infinity : 0)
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
    data.count = !local && input.take('count') ? input.integer('count', 1, MAX_RECIPE_SEEDS) : 1024
    const directions = ['north', 'south', 'east', 'west']
    facing = input.take('facing') ? input.choice(local ? directions : ['source', ...directions]) : quick && !local ? 'source' : 'south'
    if (!local) warnings.add('warning.textFont')
  }
  let formula: Formula | undefined
  if (shape === 'expr') formula = readFormula(input, 'arg.formula', drawingVariables)
  else if (shape === 'curve') {
    formula = withDrawHints(input, () => input.source[input.skip()] === '"' ? readFormula(input, 'arg.formula', curveVariables) :
      new BlockInput(input).drawFormula(curveVariables, curveTerminators))
    const inspection = input.formulas.at(-1)!
    inspection.sampleCount = data.count
    inspection.curveContext = { bindings: [], members: data.count }
  }
  const plane = planeFigures.has(shape) && input.take('axis') ? input.choice(['xy', 'xz', 'yz']) : shape === 'sin' ? 'xy' : 'xz'
  const thickness = shape === 'beam' ? !local && input.take('thickness') ? input.number('thickness', Number.MIN_VALUE) : .1 : undefined
  const taper = !local && ['line', 'beam', 'helix'].includes(shape) && input.take('taper') ? input.flag() : shape === 'beam'
  const edges = shape === 'cuboid' && input.take('edges')
  if (edges && Math.min(data.width, data.height, data.depth) <= 0) input.fail('issue.geometry', { token: shape })
  const edgeGap = !local && edges && input.take('edge_gap') ? input.integer('edge_gap') : 0
  const hollow = !edges && ['rect', 'cuboid'].includes(shape) && input.take('hollow') ? input.flag() : false
  const velocity = !local && shape === 'field' && input.take('velocity') ? input.vector('velocity') : undefined
  const force = !local && shape === 'field' && input.take('force') ? input.vector('force') : undefined
  const forceTicks = force && input.take('force_ticks') ? input.integer('force_ticks', -1) : -1
  const look = !local && input.take('look') ? readLook(input, warnings, shape === 'beam' ? 'beam' : 'draw') : {}
  if (quick && !local) look.glow ??= true
  const life = !local && input.take('life') ? input.integer('life', -1) : quick ? 100 : -1
  const stagger = !local && input.take('stagger') ? input.integer('stagger', 0, MAX_TICK - 1) : 0
  if (stagger && ['field', 'dot'].includes(shape)) input.fail('issue.option', { label: 'stagger' })
  let entrance: Entrance | undefined
  if (!local && input.take('enter')) {
    entrance = { mode: input.choice(['fade', 'grow', 'fade_grow']), ticks: input.integer('arg.ticks', 1), ease: ease(input, 'ease_out_quad', false) }
  }
  const origin = position ?? (segment ? [1.5, 1, 4] : [0, 0, 0])
  return { shape, origin, end, data, look, life, offset, plane, stagger, entrance, formula, text, facing, pointset,
    hollow, edges, edgeGap, taper, thickness, velocity, force, forceTicks, atAnchor }
}

const programTerminators = new Set(['then', 'end', 'else', 'dryrun'])
export type ProgramTemplate = { parameters: Record<string, string>; body: string }

export function readActions(input: CommandInput, depth = 0, inheritedVariables: ReadonlyMap<string, Formula | undefined> = new Map()): Action[] {
  if (depth > 32) input.fail('issue.programLimit')
  const actions: Action[] = []
  let tick = 0
  const variables = new Map(inheritedVariables)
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
        actions.push({ ...instant, type, duration: input.integer('arg.ticks', 0, MAX_ACTION_TICK) })
        tick += actions.at(-1)!.duration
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
        const first = input.formulas.length
        const evaluate = readExpression(input, variables.keys())
        for (const inspection of input.formulas.slice(first)) {
          const bindings: [string, Formula][] = []
          const unavailable: string[] = []
          for (const [name, value] of variables) {
            if (value) bindings.push([name, value])
            else unavailable.push(name)
          }
          inspection.curveContext = { bindings, unavailable }
        }
        actions.push({ ...instant, type, local, duration, evaluate, offset })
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
        const value = mode === 'set' ? input.number('arg.scalar') :
          readFormula(input, 'arg.formula', undefined, new Set(['t', ...variables.keys()]))
        actions.push({ ...(mode === 'ease' ? timed() : instant), type, name, mode, value, offset })
        variables.set(name, typeof value === 'number' ? () => value : undefined)
        break
      }
      case 'repeat': {
        const times = input.integer('repeat', 1, MAX_PROGRAM_REPEAT)
        const from = input.skip()
        const before = input.substitutions
        input.substitutions = { ...before, r: '0' }
        try {
          if (!readActions(input, depth + 1, variables).length) input.want('then')
        } finally { input.substitutions = before }
        const body = input.source.slice(from, input.skip())
        input.expect('end')
        actions.push({ ...instant, type, times, body, offset })
        break
      }
      case 'if': {
        const condition = readCondition(input)
        const yes = readActions(input, depth + 1, variables)
        const no = input.take('else') ? readActions(input, depth + 1, variables) : []
        input.expect('end')
        actions.push({ ...instant, type, condition, yes, no, offset })
        break
      }
      case 'call': {
        const name = input.name('program')
        const args = Object.create(null) as Record<string, string>
        while (!input.done && !programTerminators.has(input.peek())) {
          const key = input.name()
          if (Object.hasOwn(args, key)) input.fail('issue.duplicate', { label: key })
          args[key] = input.value('arg.scalar')
        }
        actions.push({ ...instant, type, name, arguments: args, offset })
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

function readCondition(input: CommandInput) {
  const from = input.skip()
  if (input.source[from] === '"') return readFormula(input, 'arg.formula', undefined, new Set(['n']))
  const offsets: number[] = []
  let value = ''
  while (!input.done && !programTerminators.has(input.peek())) {
    const token = input.read('arg.formula', null)
    if (value) { offsets.push(token.from - 1); value += ' ' }
    for (let i = 0; i < token.value.length; i++) offsets.push(token.offsets[i] ?? token.from)
    value += token.value
  }
  if (!value) input.expectMore('arg.formula')
  offsets.push(input.skip())
  const tokens = formulaTokens(value)
  colorFormula(input, { value, offsets, from, to: offsets.at(-1)! }, tokens)
  return compileFormula(value, undefined, i => offsets[i] ?? from, tokens)
}

export function expandActions(actions: Action[], members: number, templates: ReadonlyMap<string, ProgramTemplate> = new Map()) {
  let tick = 0
  let visited = 0
  const output: Action[] = []
  const initialVariables = new Set<string>()
  walk(actions, Object.create(null) as Record<string, string>, 0)
  return output

  function readBody(body: string, parameters: Record<string, string>, offset: number) {
    const reader = new CommandInput(body, parameters)
    try {
      const actions = readActions(reader)
      reader.finish()
      return actions
    } catch (error) {
      if (error instanceof CommandIssue) throw new CommandIssue(error.key, offset, error.args, error.kind)
      throw error
    }
  }

  function walk(nodes: Action[], parameters: Record<string, string>, depth: number) {
    for (const action of nodes) {
      if (++visited > MAX_PROGRAM_VISITS) {
        throw new CommandIssue('issue.programWork', 'offset' in action ? action.offset : 0, { max: MAX_PROGRAM_VISITS })
      }
      switch (action.type) {
        case 'repeat':
          for (let i = 0; i < action.times; i++) {
            const values = { ...parameters, r: String(i) }
            walk(readBody(action.body, values, action.offset), values, depth + 1)
          }
          break
        case 'if': {
          const vars = Object.fromEntries(Object.entries(parameters).map(([key, value]) => [key, Number(value)]))
          const pass = action.condition({ ...vars, n: members })
          if (typeof pass !== 'boolean' && !Number.isFinite(pass)) throw new CommandIssue('issue.formulaResult', action.offset, { label: 'arg.boolean' })
          walk(pass ? action.yes : action.no, parameters, depth)
          break
        }
        case 'call': {
          const template = templates.get(action.name)
          if (!template) throw new CommandIssue('issue.localName', action.offset, { name: action.name })
          if (depth >= MAX_PROGRAM_CALL_DEPTH) throw new CommandIssue('issue.programLimit', action.offset)
          for (const name of Object.keys(action.arguments)) {
            if (!Object.hasOwn(template.parameters, name)) throw new CommandIssue('issue.localName', action.offset, { name })
          }
          const values = { ...parameters, ...template.parameters, ...action.arguments }
          walk(readBody(template.body, values, action.offset), values, depth + 1)
          break
        }
        default:
          if (output.length >= MAX_PROGRAM_EXPANSION) throw new CommandIssue('issue.programLimit', 'offset' in action ? action.offset : 0)
          if (tick + action.duration > MAX_ACTION_TICK) throw new CommandIssue('issue.timeLimit', 'offset' in action ? action.offset : 0)
          if (action.type === 'variable' && action.mode === 'set') {
            initialVariables.add(action.name)
            if (initialVariables.size > MAX_INITIAL_VARIABLES) throw new CommandIssue('issue.programLimit', action.offset)
          }
          output.push({ ...action, tick })
          if (action.type === 'delay') tick += action.duration
      }
    }
  }
}
