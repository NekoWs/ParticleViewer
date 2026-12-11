import { blockLookWords, glowModes, hasSceneMaterial, type Look } from './appearance.ts'
import { BlockInput, setOnce } from './block.ts'
import { sampleAdaptiveCurve } from './curve-sampling.ts'
import { readComposeFigure, shapes, type Figure } from './draw.ts'
import { parseEmitter, type EmitterCommand } from './emitter.ts'
import { compileNumericFormulaSteps, evaluateFormula, formulaReturnsBoolean, formulaReturnsNumber, FormulaSlotLayout, formulaScopeSnapshot,
  formulaVectorWidth, reservedFormulaConstant, resetFormulaLocals, setFormulaVariable, validFormulaIdentifier, type Formula, type FormulaInspection,
  type NumericFormulaStep, type Value, type Variables } from './formula.ts'
import { gridSeedPositions } from './grid-seeds.ts'
import { CommandInput, CommandIssue, MAX_COMPOSE_SAMPLES, MAX_RECIPE_SEEDS, type Vec3 } from './input.ts'

type Plane = 'xz' | 'xy' | 'yz'
type Axis = 'x' | 'y' | 'z'
type OffsetAxis = Axis | 'radial' | 'normal' | 'tangent'
type ColorField = 'color' | 'alpha' | 'scale'
type Binding = { name: string; formula: Formula }
type Circle = { kind: 'circle'; plane: Plane; radius: Formula }
type Grid = { kind: 'grid'; from: Vec3; step: number; cells: Vec3; count: number }
type Shape = Circle | Grid | { kind: 'curve'; position: Formula } | { kind: 'radial'; start: Formula; end: Formula }
  | { kind: 'path'; guide: Circle; start: Formula; end?: Formula } | { kind: 'figure'; figure: Figure }
type Copy = { count: number; name: string; guide?: Circle; phase?: Formula }
type Rotation = { axis: Axis; angle: Formula }
type Paint = { look: Look; lets: Binding[]; fields: Partial<Record<ColorField, Formula>> }
type Draw = { shape: Shape; offsets: [OffsetAxis, Formula][]; samples: number; ribbon: boolean; at: number
  paint?: Paint; where?: Formula; maxGap?: number; parameters?: number[]; inspections: FormulaInspection[] }
type Scope = { lets: Binding[]; copy?: Copy; rotations: Rotation[]; guide?: Circle; paint?: Paint; children: (Scope | Draw)[] }
type Frame = { radial: Vec3; normal: Vec3; tangent: Vec3 }
export type ComposeCommand = { kind: 'compose'; name: string; dryrun: boolean; emitters: EmitterCommand[] }

const MAX_DEPTH = 12
const offsetComponents: Record<OffsetAxis, number> = { x: 0, y: 1, z: 2, radial: 0, normal: 1, tangent: 2 }
const rootNames = ['i', 'n', 'u', 't', 'dt', 'time', 'sample', 'age', 'life', 'progress', 'pos', 'initial', 'seed',
  'velocity', 'acceleration', 'color', 'scale', 'glow', 'light', 'world', 'field', 'particle']
const fixedAliases = new Set(['sample', 'time', 'path'])
const particleInputs = new Set(rootNames.filter(name => name !== 'i' && name !== 't' && name !== 'time' && name !== 'sample'))
const copyMembers = ['index', 'count', 'u'] as const
type SampleProgram = (index: number, time: number) => Variables
const sampleOnlyPrograms = new WeakMap<Map<string, Formula>, SampleProgram>()
const scratchSamplePrograms = new WeakMap<Map<string, Formula>, SampleProgram>()
type PackedSampleProgram = (index: number, time: number, output: Float64Array | Float32Array, offset: number) => void
const packedSamplePrograms = new WeakMap<Map<string, Formula>, PackedSampleProgram>()
const staticSamplePrograms = new WeakSet<Map<string, Formula>>()
const sampleSelections = new WeakMap<Map<string, Formula>, (position?: (index: number) => Vec3) => Uint32Array>()

export function composeSelectedSamples(command: EmitterCommand, position?: (index: number) => Vec3) {
  return sampleSelections.get(command.lets)?.(position)
}
const sampleCaches = new WeakMap<Map<string, Formula>, (tick: number) => Float64Array | undefined>()
// Each worker sample contains position, RGB, alpha and scale. The draw's writes identify the present channels.
export const COMPOSE_SAMPLE_STRIDE = 8

export function composeSampleProgram(command: EmitterCommand) {
  return sampleOnlyPrograms.get(command.lets)
}

/** The returned sample is borrowed until the next call. */
export function composeScratchSampleProgram(command: EmitterCommand) {
  return scratchSamplePrograms.get(command.lets)
}

export function composePackedSampleProgram(command: EmitterCommand) {
  return packedSamplePrograms.get(command.lets)
}

export function writeComposeSamples(command: EmitterCommand, count: number, time: number, output: Float64Array,
  selection?: Uint32Array) {
  const evaluate = composeScratchSampleProgram(command)!
  const packed = composePackedSampleProgram(command)
  for (let i = 0; i < count; i++) {
    const index = selection?.[i] ?? i
    const offset = i * COMPOSE_SAMPLE_STRIDE
    if (packed) {
      try {
        packed(index, time, output, offset)
        continue
      } catch { /* Preserve the original formula error and its location. */ }
    }
    const sample = evaluate(index, time)
    const position = sample.pos as Vec3
    const color = sample.color as Vec3 | undefined
    output.set(position, offset)
    if (color) output.set(color, offset + 3)
    output[offset + 6] = (sample.alpha as number | undefined) ?? NaN
    output[offset + 7] = (sample.scale as number | undefined) ?? NaN
  }
}

export function composeSamplesAreStatic(command: EmitterCommand) {
  return staticSamplePrograms.has(command.lets)
}

export function useComposeSampleCache(command: EmitterCommand, cache: (tick: number) => Float64Array | undefined) {
  sampleCaches.set(command.lets, cache)
}

export function composeSampleCache(command: EmitterCommand, tick: number) {
  return sampleCaches.get(command.lets)?.(tick)
}
const scopeWords = ['let', 'repeat', 'transform', 'path', 'along', 'draw', 'look']
const composeLookWords = [...blockLookWords, 'additive'] as const
const curveTerminators = new Set(['offset', 'where', 'render'])
const numericNames = /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i

export function parseCompose(input: CommandInput, warnings: Set<string>): ComposeCommand {
  input.hintContext = 'compose'
  const source = input.source
  const name = input.name()
  input.expect('at')
  const origin = input.position()
  const tokens = new BlockInput(input)
  const matches = tokens.at.bind(tokens)
  const token = tokens.word.bind(tokens)
  const choose = tokens.choice.bind(tokens)
  const take = tokens.expect.bind(tokens)
  const accept = tokens.accept.bind(tokens)
  const symbol = tokens.symbol.bind(tokens)
  const integer = tokens.integer.bind(tokens)
  const breaks = tokens.breaks.bind(tokens)
  const endStatement = tokens.endStatement.bind(tokens)
  const untilBreak = tokens.formula.bind(tokens)
  const parens = tokens.parens.bind(tokens)
  const once = (seen: Set<string>, key: string, at: number) => setOnce(input, seen, key, at)
  let life = 80
  const root = block(new Set(rootNames), 0)
  attachCurveContexts(root, input.formulas, life)
  const dryrun = input.finish()
  const emitters: EmitterCommand[] = []
  let total = 0
  let adaptive = false
  collect(root, [], 1)
  if (adaptive) attachCurveContexts(root, input.formulas, life)
  if (!emitters.length) input.fail('issue.expected', { label: 'draw' })
  return { kind: 'compose', name, dryrun, emitters }

  function block(names: Set<string>, depth: number, copy?: Copy, inheritedGuide?: Circle, attached = false): Scope {
    if (depth > MAX_DEPTH) input.fail('issue.range', { label: 'compose depth', min: 0, max: MAX_DEPTH }, input.cursor)
    symbol('{')
    const allNames = new Set([...names, ...localBindings()])
    const item: Scope = { lets: [], children: [], rotations: [], copy }
    const used = new Set<string>()
    let guide = inheritedGuide
    for (;;) {
      breaks()
      if (accept('}')) return item
      const word = choose(depth === 0 ? [...scopeWords, 'life', 'burst'] : scopeWords)
      const at = input.last
      switch (word) {
        case 'let': item.lets.push(binding(names, used)); break
        case 'repeat':
        case 'along': {
          let path: Circle | undefined
          if (word === 'along') {
            take('path')
            take('count')
            path = guide ?? input.fail('issue.expected', { label: 'path circle' }, at)
          }
          const count = integer('count', 1, MAX_COMPOSE_SAMPLES)
          take('as')
          const id = bindName()
          const withAlias = new Set([...allNames, id])
          const firstFormula = input.formulas.length
          try {
            const phase = path && matches('phase') ? (take('phase'), parens(withAlias)) : undefined
            item.children.push(block(withAlias, depth + 1, { count, name: id, guide: path, phase }, guide, attached || Boolean(path)))
          } finally {
            for (const { completion } of input.formulas.slice(firstFormula)) {
              if (completion?.names.includes(id)) (completion.repeatAliases ??= []).push(id)
            }
          }
          break
        }
        case 'transform':
          once(used, word, at)
          do {
            const axis = choose(['rotate_x', 'rotate_y', 'rotate_z']).at(-1) as Axis
            item.rotations.push({ axis, angle: parens(allNames) })
            if (!accept(',')) break
            take('then')
          } while (true)
          break
        case 'path':
          once(used, word, at)
          take('circle')
          item.guide = guide = circle(allNames)
          break
        case 'draw': {
          const firstFormula = input.formulas.length
          const primitive = choose([...shapes, 'grid'])
          if (primitive === 'line') input.suggest(['radial', 'from'])
          let shape: Shape
          if (primitive === 'circle') shape = circle(allNames)
          else if (primitive === 'grid') shape = grid(at)
          else if (primitive === 'curve' || primitive === 'expr') {
            shape = { kind: 'curve', position: tokens.drawFormula(allNames, curveTerminators) }
          }
          else if (primitive === 'path') {
            const circle = guide ?? input.fail('issue.expected', { label: 'path circle' }, at)
            const kind = choose(['at', 'from'])
            const start = parens(allNames)
            let end: Formula | undefined
            if (kind === 'from') {
              take('to')
              end = parens(allNames)
            }
            shape = { kind: 'path', guide: circle, start, end }
          } else if (primitive === 'line' && matches('radial')) {
            take('radial')
            if (!attached) input.fail('issue.expected', { label: 'along path' }, at)
            take('from')
            const start = scalar(allNames)
            take('to')
            shape = { kind: 'radial', start, end: scalar(allNames) }
          } else shape = { kind: 'figure', figure: readComposeFigure(input, primitive, warnings) }
          const drawnNames = shape.kind === 'path' ? new Set([...allNames, 'path']) : allNames
          const offsets: Draw['offsets'] = []
          input.suggest(['offset'])
          while (matches('offset')) {
            take('offset')
            const field = choose(['local.x', 'local.y', 'local.z', 'local.radial', 'local.normal', 'local.tangent'])
            const axis = field.slice(6) as OffsetAxis
            if (axis.length > 1 && shape.kind !== 'circle' && shape.kind !== 'path' && !attached) {
              input.fail('issue.expected', { label: 'circle or along path' })
            }
            offsets.push([axis, parens(drawnNames)])
            input.suggest(['offset'])
          }
          if (shape.kind === 'figure' && matches('count')) input.fail('issue.composeFigureCount', {}, input.skip())
          input.suggest(['where'])
          const where = matches('where') ? (take('where'), parens(drawnNames, 'where')) : undefined
          take('render')
          const ribbon = choose(where || shape.kind === 'grid' ? ['points'] : ['ribbon', 'points']) === 'ribbon'
          let samples: number
          let maxGap: number | undefined
          if (shape.kind === 'grid') {
            if (matches('samples')) input.fail('issue.composeGridSamples', {}, input.skip())
            samples = shape.count
          } else {
            const sampling = choose(shape.kind === 'curve' ? ['samples', 'max_gap'] : ['samples'])
            if (sampling === 'max_gap') {
              maxGap = number('max_gap')
              if (maxGap <= 0) input.fail('issue.composeGap')
              samples = 0
            } else samples = integer('samples', ribbon ? 2 : 1, MAX_COMPOSE_SAMPLES)
          }
          if (matches('seam')) {
            take('seam'); take('duplicate')
            if (shape.kind !== 'circle') input.fail('issue.option', { label: 'seam duplicate' })
          }
          if (shape.kind === 'path' && !shape.end && (ribbon || samples !== 1)) {
            input.fail('issue.option', { label: 'draw path at requires render points samples 1' }, at)
          }
          const drawPaint = matches('{') ? drawBody(drawnNames) : undefined
          const inspections = input.formulas.slice(firstFormula)
          for (const formula of inspections) if (samples) formula.sampleCount = samples
          item.children.push({ shape, offsets, samples, ribbon, at, paint: drawPaint, where, maxGap, inspections })
          break
        }
        case 'look':
          once(used, word, at)
          item.paint = paint(new Set(allNames))
          break
        case 'life':
          once(used, word, at)
          life = integer('life', 1, 1_000_000)
          break
        case 'burst':
          once(used, word, at)
          take('instanced')
          break
      }
      endStatement()
    }
    function grid(at: number): Grid {
      take('from')
      const from = input.vector('arg.from')
      take('to')
      const to = input.vector('arg.to')
      take('step')
      const step = input.number('step', Number.MIN_VALUE)
      if (to.some((end, axis) => end < from[axis])) input.fail('issue.geometry', { token: 'grid' }, at)
      const cells = to.map((end, axis) => Math.floor((end - from[axis]) / step + 1e-9) + 1) as Vec3
      const count = cells[0] * cells[1] * cells[2]
      if (count > MAX_COMPOSE_SAMPLES) input.fail('issue.range', { label: 'samples', min: 1, max: MAX_COMPOSE_SAMPLES }, at)
      return { kind: 'grid', from, step, cells, count }
    }

    function circle(scope: Set<string>): Circle {
      const plane = matches('plane') ? (take('plane'), choose(['xz', 'xy', 'yz'])) : 'xz'
      take('radius')
      return { kind: 'circle', plane, radius: parens(scope) }
    }
  }

  function drawBody(names: Set<string>): Paint | undefined {
    symbol('{')
    let result: Paint | undefined
    for (;;) {
      breaks()
      if (accept('}')) return result
      take('look')
      if (result) input.fail('issue.duplicate', { label: 'look' })
      result = paint(new Set(names))
      endStatement()
    }
  }

  function paint(names: Set<string>): Paint {
    const p: Paint = { look: {}, lets: [], fields: {} }
    const used = new Set<string>()
    symbol('{')
    const allNames = new Set([...names, ...localBindings()])
    for (;;) {
      breaks()
      if (accept('}')) return p
      const key = choose(composeLookWords)
      const at = input.last
      if (key === 'let') p.lets.push(binding(names, used))
      else {
        once(used, key, at)
        if (key === 'color' || key === 'alpha' || key === 'scale') {
          symbol('=')
          p.fields[key] = untilBreak(allNames, key)
        } else if (key === 'glow') {
          const mode = choose(glowModes, 'issue.composeGlowMode')
          p.look.glow = mode !== 'none'
          if (!used.has('additive')) p.look.additive = mode === 'additive'
        } else if (key === 'additive') {
          p.look.additive = choose(['true', 'false'] as const) === 'true'
        } else {
          if (key === 'texture' && p.look.style || key === 'style' && p.look.texture) {
            input.fail('issue.duplicate', { label: 'texture/style' }, at)
          }
          Object.assign(p.look, tokens.lookOption(key, warnings))
        }
      }
      endStatement()
    }
  }

  // Geometry/look declarations see all same-scope lets; lets themselves only see earlier lets.
  function localBindings() {
    const declared: string[] = []
    const pattern = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[()\[\]{}]|\blet[ \t]+([A-Za-z_]\w*)[ \t]*=/g
    let depth = 0
    for (const match of source.slice(input.cursor).matchAll(pattern)) {
      const token = match[0]
      if (!depth && token === '}') break
      if (!depth && match[1]) declared.push(match[1])
      else if (token.length === 1 && '([{'.includes(token)) depth++
      else if (token.length === 1 && ')]}'.includes(token)) depth--
    }
    return declared
  }

  function binding(names: Set<string>, used: Set<string>): Binding {
    const variable = bindName(false)
    once(used, 'let ' + variable, input.last)
    symbol('=')
    const formula = untilBreak(names, variable)
    names.add(variable)
    return { name: variable, formula }
  }

  function bindName(alias = true) {
    const id = token(alias ? 'scope' : 'variable', 'variable')
    if (!validFormulaIdentifier(id)) input.fail('issue.formulaIdentifier', { token: id })
    if (reservedFormulaConstant(id) || id.startsWith('__pd') || alias && fixedAliases.has(id))
      input.fail('issue.reservedFormulaName', { label: alias ? 'repeat/along' : 'let', token: id })
    return id
  }

  function scalar(names: Set<string>) {
    if (source[input.skip()] === '(') return parens(names)
    const n = number('arg.number')
    return () => n
  }

  function number(label: string) {
    const raw = token(label, 'number')
    const value = Number(raw)
    if (!numericNames.test(raw) || !Number.isFinite(value)) input.fail('issue.number', { label })
    return value
  }

  function collect(item: Scope, outer: Scope[], count: number) {
    const product = count * (item.copy?.count ?? 1)
    if (product > MAX_COMPOSE_SAMPLES) input.fail('issue.range', { label: 'copies', min: 1, max: MAX_COMPOSE_SAMPLES })
    const chain = [...outer, item]
    for (const child of item.children) {
      if (!('shape' in child)) collect(child, chain, product)
      else {
        if (child.maxGap !== undefined && child.shape.kind === 'curve') {
          adaptive = true
          child.parameters = adaptiveParameters(child.shape.position, chain, child.maxGap, product, total)
          child.samples = child.parameters.length
          for (const formula of child.inspections) formula.sampleCount = child.samples
        }
        total += product * child.samples
        if (total > MAX_COMPOSE_SAMPLES) input.fail('issue.range', { label: 'samples', min: 1, max: MAX_COMPOSE_SAMPLES }, child.at)
        const emitterName = emitters.length ? name + '.' + (emitters.length + 1) : name
        emitters.push(lower(child, chain, emitterName, origin, product * child.samples, life, dryrun, warnings))
      }
    }
  }
}

function adaptiveParameters(position: Formula, chain: Scope[], gap: number, copies: number, used: number) {
  const bindings = chain.flatMap(scope => scope.lets)
  const definitions = new Map<string, number[]>()
  for (const [index, { name }] of bindings.entries()) {
    const locations = definitions.get(name)
    if (locations) locations.push(index)
    else definitions.set(name, [index])
  }
  const aliases = new Set(chain.flatMap(scope => scope.copy ? [scope.copy.name] : []))
  const needed = new Set<number>()
  const budget = Math.min(MAX_RECIPE_SEEDS, MAX_COMPOSE_SAMPLES - used)
  const limit = Math.floor(budget / copies)
  const fail = (token: string): never => {
    throw new CommandIssue('issue.composeAdaptiveInput', position.offset ?? 0, { token })
  }
  if (limit < 2) throw new CommandIssue('issue.composeAdaptiveLimit', position.offset ?? 0, { limit: budget })
  const pending = [{ formula: position, before: bindings.length }]
  while (pending.length) {
    const { formula, before } = pending.pop()!
    if (formula.usesRandom) fail('random()/rand()')
    for (const input of formula.inputs ?? []) {
      if (['sample.u', 'time.ms', 'time.s', 'time.deltaTicks'].includes(input)) continue
      const [root, member] = input.split('.')
      if (member && aliases.has(root) && copyMembers.some(key => key === member)) fail(input)
      const local = definitions.get(root)?.findLast(index => index < before)
      if (local !== undefined) {
        if (!needed.has(local)) {
          needed.add(local)
          pending.push({ formula: bindings[local].formula, before: local })
        }
      } else if (input !== 't') fail(input)
    }
  }
  const lets = bindings.filter((_, i) => needed.has(i))
  const time = { ms: 0, s: 0, deltaTicks: 1 }
  const numeric = new Set(['sample.u', 'time.ms', 'time.s', 'time.deltaTicks', 't'])
  for (const { name } of lets) numeric.delete(name)
  const slots = new FormulaSlotLayout(numeric)
  const evaluate = slots.bind(position)
  const locals = lets.map(({ name, formula }) => [name, slots.bind(formula)] as const)
  const frame = slots.frame()
  const sampled = sampleAdaptiveCurve(u => {
    const scope = slots.attach({ sample: { u }, time, t: 0 }, frame)
    for (const [name, formula] of locals) setFormulaVariable(scope, name, evaluateFormula(formula, scope, 'value'))
    const point = evaluateFormula(evaluate, scope, 'vector', 'finite')
    if (!point.every(value => Number.isFinite(Math.fround(value)))) {
      throw new CommandIssue('issue.formulaResult', position.offset ?? 0, { label: 'arg.vector' })
    }
    return point
  }, gap, limit)
  if (sampled.limited) {
    throw new CommandIssue('issue.composeAdaptiveLimit', position.offset ?? 0, { limit: budget })
  }
  return sampled.parameters.sort((a, b) => a - b)
}

function attachCurveContexts(root: Scope, inspections: FormulaInspection[], life: number) {
  type Context = NonNullable<FormulaInspection['curveContext']>
  const byFormula = new Map(inspections.map(inspection => [inspection.evaluate, inspection]))

  function attach(formula: Formula | undefined, context: Context) {
    const inspection = formula && byFormula.get(formula)
    if (inspection) inspection.curveContext = context
  }

  function withBindings(context: Context, bindings: Binding[]): Context {
    if (!bindings.length) return context
    const visible = [...context.bindings]
    for (const { name, formula } of bindings) {
      // A shadowing let still sees the previous value while evaluating its initializer.
      const count = visible.length
      attach(formula, { ...context, get bindings() { return visible.slice(0, count) } })
      visible.push([name, formula])
    }
    return { ...context, bindings: visible }
  }

  function visitPaint(paint: Paint | undefined, context: Context) {
    if (!paint) return
    const look = withBindings(context, paint.lets)
    for (const formula of Object.values(paint.fields)) attach(formula, look)
  }

  function visitScope(scope: Scope, outer: Context) {
    const { copy } = scope
    const entry = copy ? { ...outer, copies: new Map(outer.copies).set(copy.name, {
      count: copy.count, cyclic: Boolean(copy.guide),
    }) } : outer
    attach(copy?.phase, entry)
    const context = withBindings(entry, scope.lets)
    attach(scope.guide?.radius, context)
    for (const { angle } of scope.rotations) attach(angle, context)
    visitPaint(scope.paint, context)
    for (const child of scope.children) {
      if ('shape' in child) visitDraw(child, context)
      else visitScope(child, context)
    }
  }

  function visitDraw(draw: Draw, context: Context) {
    let members = draw.samples
    for (const copy of context.copies?.values() ?? []) members *= copy.count
    context = { ...context, members }
    const { shape } = draw
    if (shape.kind === 'circle') attach(shape.radius, context)
    else if (shape.kind === 'curve') attach(shape.position, context)
    else if (shape.kind === 'path' || shape.kind === 'radial') {
      attach(shape.start, context)
      attach(shape.end, context)
    }
    const drawn = shape.kind === 'path' ? { ...context, path: {
      start: shape.start, end: shape.end, afterBindings: context.bindings.length,
    } } : context
    for (const [, formula] of draw.offsets) attach(formula, drawn)
    // Keep let/repeat context for diagnostics and editor completion.
    attach(draw.where, drawn)
    visitPaint(draw.paint, drawn)
  }

  visitScope(root, { bindings: [], life })
}

function lower(draw: Draw, chain: Scope[], name: string, origin: Vec3, count: number, life: number,
  dryrun: boolean, warnings: Set<string>): EmitterCommand {
  const base = parseEmitter(new CommandInput(''), warnings, undefined, name)
  const paintScopes = draw.paint ? [...chain, { paint: draw.paint, lets: [] }] : chain
  const inheritedLook: Look = {}
  for (const { paint } of paintScopes) if (paint) {
    if (paint.look.style) delete inheritedLook.texture
    if (paint.look.texture) delete inheritedLook.style
    Object.assign(inheritedLook, paint.look)
  }
  if (draw.ribbon) {
    inheritedLook.additive ??= true
    inheritedLook.glow ??= true
  }
  const paintFields = new Map<ColorField, { scope: typeof paintScopes[number]; formula: Formula }>()
  for (const scope of paintScopes) for (const field of ['color', 'alpha', 'scale'] as const) {
    const formula = scope.paint?.fields[field]
    if (formula) paintFields.set(field, { scope, formula })
  }
  const colorsByScope = new Map<typeof paintScopes[number], [ColorField, Formula][]>()
  for (const [field, { scope, formula }] of paintFields) {
    if (!colorsByScope.has(scope)) colorsByScope.set(scope, [])
    colorsByScope.get(scope)!.push([field, formula])
  }
  const guides = chain.filter(scope => scope.guide).map(scope => scope.guide!)
  const guideIndexes = new Map(guides.map((guide, index) => [guide, index]))
  const selection = draw.where && selectionPrerequisites(draw.where, draw.shape, chain)
  const predicateInputs = new Set(draw.where?.inputs?.flatMap(input => [input, input.split('.')[0]]))
  const shape = draw.shape
  const gridPosition = shape.kind === 'grid' ? gridSeedPositions(shape) : undefined
  const sourceFormulas: Formula[] = []
  const locals = new Set<string>()
  let sampleOnly = shape.kind !== 'figure'

  function addFormula(formula: Formula | undefined, visible = locals) {
    if (!formula) return
    sourceFormulas.push(formula)
    // A qualified read can still address a built-in member after a bare let shadows its root.
    if (sampleOnly && formula.inputs?.some(input => {
      const [root, member] = input.split('.')
      // The world input provides world.pos. Its direct vector components only
      // come from a lexical binding.
      return particleInputs.has(root) && !visible.has(input) &&
        !(root === 'world' && visible.has(root) && (member === 'x' || member === 'y' || member === 'z'))
    })) {
      sampleOnly = false
    }
  }

  function addBindings(bindings: Binding[], visible: Set<string>) {
    for (const { name, formula } of bindings) {
      addFormula(formula, visible)
      visible.add(name)
    }
  }

  function addPaint(scope: typeof paintScopes[number]) {
    if (!scope.paint) return
    const visible = new Set(locals)
    addBindings(scope.paint.lets, visible)
    for (const [, formula] of colorsByScope.get(scope) ?? []) addFormula(formula, visible)
  }

  for (const scope of chain) {
    if (scope.copy) {
      for (const member of copyMembers) locals.add(scope.copy.name + '.' + member)
      addFormula(scope.copy.phase)
    }
    addBindings(scope.lets, locals)
    addFormula(scope.guide?.radius)
    for (const { angle } of scope.rotations) addFormula(angle)
    addPaint(scope)
  }
  if (shape.kind === 'circle') addFormula(shape.radius)
  else if (shape.kind === 'curve') addFormula(shape.position)
  else if (shape.kind === 'path' || shape.kind === 'radial') {
    addFormula(shape.start)
    addFormula(shape.end)
  }
  for (const [, formula] of draw.offsets) addFormula(formula)
  if (draw.paint) addPaint(paintScopes[paintScopes.length - 1])

  const numeric = new Set(['sample.index', 'sample.ordinal', 'sample.count', 'sample.u', 'sample.pos.x', 'sample.pos.y',
    'sample.pos.z', 'time.ms', 'time.s', 'time.deltaTicks', 'path.u'])
  for (const { copy } of chain) if (copy) for (const key of copyMembers) numeric.add(copy.name + '.' + key)
  const definitions = new Map<string, Formula[]>()
  for (const { name, formula } of [...chain.flatMap(scope => scope.lets), ...paintScopes.flatMap(scope => scope.paint?.lets ?? [])]) {
    const writers = definitions.get(name)
    if (writers) writers.push(formula)
    else definitions.set(name, [formula])
  }
  for (const input of ['i', 't']) if (!definitions.has(input)) numeric.add(input)
  // A number slot needs numeric writers and must not replace an input read before shadowing.
  for (const [name, writers] of definitions) {
    if ((!rootNames.includes(name) || sampleOnly && particleInputs.has(name)) &&
      writers.every(formula => formulaReturnsNumber(formula, numeric))) numeric.add(name)
  }
  // Reusing a scope is safe only if each record field is overwritten before the next read.
  const reuseScratch = sampleOnly && shape.kind !== 'path'
  const shadowedRoots = [...definitions.keys()].filter(name => rootNames.includes(name) && name !== 't')
  const slots = new FormulaSlotLayout(numeric)
  for (const formula of sourceFormulas) slots.bind(formula)
  const where = draw.where
  const offsets = draw.offsets.map(([axis, formula]) => ({
    component: offsetComponents[axis], direction: axis === 'x' || axis === 'y' || axis === 'z' ? undefined : axis,
    evaluate: slots.bind(formula),
  }))
  const shapePosition = shape.kind === 'curve' ? slots.bind(shape.position) : undefined
  const scratchPosition = shape.kind === 'curve' && reuseScratch
    ? slots.bindVectorOutput(shape.position, [0, 0, 0])
    : undefined
  const shapeRadius = shape.kind === 'circle' ? slots.bind(shape.radius) : undefined
  const shapeStart = 'start' in shape ? slots.bind(shape.start) : undefined
  const shapeEnd = 'end' in shape && shape.end ? slots.bind(shape.end) : undefined
  const writeTime = slots.writer('time', { fromInput: true, keepRecord: definitions.has('time') })
  const writeSample = slots.writer('sample', { fromInput: true, keepRecord: definitions.has('sample') })
  const writeCandidate = slots.writer('sample', { fromInput: true, keepRecord: true })
  const writePath = slots.writer('path', { kind: 'builtin', fromInput: true })
  const writeIndex = slots.writer('i')
  const writeMillis = slots.writer('t')
  const frameSlots = slots.frame()
  const scopePrograms = chain.map(scope => ({
    copyWriters: scope.copy && copyMembers.map(key => {
      const path = scope.copy!.name + '.' + key
      return [key, slots.writer(path, { fromInput: true, keepRecord: predicateInputs.has(path) })] as const
    }),
    phase: scope.copy?.phase && slots.bind(scope.copy.phase),
    radius: scope.guide && slots.bind(scope.guide.radius),
    rotations: scope.rotations.map(({ axis, angle }) => ({ axis, angle: slots.bind(angle) })),
  }))
  const dimensions = chain.map(scope => scope.copy?.count ?? 1)
  const strides = dimensions.map((_, i) => dimensions.slice(i + 1).reduce((a, b) => a * b, draw.samples))
  const dependence = new Map<string, number>([['sample', 1], ['time', 2], ['t', 2]])
  for (const key of ['sample.index', 'sample.ordinal', 'sample.count', 'sample.u']) dependence.set(key, 1)
  for (const key of ['time.ms', 'time.s', 'time.deltaTicks']) dependence.set(key, 2)
  const domains = [{ count: draw.samples, stride: 1 }, { count: 1, stride: 1 },
    ...dimensions.map((count, index) => ({ count, stride: strides[index] }))]
  let staticCacheBudget = 32_768
  const bindings = chain.map((scope, index) => {
    if (scope.copy) for (const key of copyMembers) {
      dependence.set(scope.copy.name + '.' + key, 1 << (index + 2))
    }
    return scope.lets.map(({ name, formula }) => {
      let mask = 0
      if (formula.inputs && !formula.usesRandom) {
        for (const input of formula.inputs) mask |= dependence.get(input) ?? dependence.get(input.split('.')[0]) ?? -1
      } else mask = -1
      dependence.set(name, mask)
      const used = domains.filter((_, i) => i !== 1 && (mask & (1 << i)) !== 0)
      const size = used.reduce((product, domain) => product * domain.count, 1)
      const timed = (mask & 2) !== 0
      const cacheable = mask >= 0 && (timed ? size < count && size <= 1024 : size <= staticCacheBudget)
      if (cacheable && !timed) staticCacheBudget -= size
      const compiled = slots.bind(formula)
      return { write: slots.writer(name, { kind: 'local', keepRecord: predicateInputs.has(name) }), definition: formula, evaluate: cacheable
        ? cacheBinding(compiled, used, timed)
        : (_flat: number, _time: number, values: Variables) => compiled(values) }
    })
  })
  const paintFor = (scope: typeof paintScopes[number]) => {
    const fields = colorsByScope.get(scope)
    if (!fields) return
    const paint = scope.paint!
    const inputs = [...new Set([...paint.lets.map(binding => binding.formula), ...fields.map(([, formula]) => formula)]
      .flatMap(formula => formula.inputs?.flatMap(input => {
        const parts = input.split('.')
        return parts.map((_, i) => parts.slice(0, i + 1).join('.'))
      }) ?? []))]
    return { lets: paint.lets.map(({ name, formula }) => ({ write: slots.writer(name, { kind: 'local' }), formula: slots.bind(formula) })),
      fields: fields.map(([field, formula]) => [field, slots.bind(formula),
        field === 'color' && reuseScratch ? slots.bindVectorOutput(formula, [0, 0, 0]) : undefined] as const),
      inputs, frame: slots.frame() }
  }
  const scopePaints = chain.map(paintFor)
  const drawPaint = draw.paint ? paintFor(paintScopes.at(-1)!) : undefined
  const lastScope = chain.length - 1
  // The terminal paint already has the right lexical scope once the geometry has been evaluated.
  const directPaint = drawPaint ?? scopePaints[lastScope]
  if (!drawPaint) scopePaints[lastScope] = undefined
  const sampleValues = new Map<number, { index: number; ordinal: number; count: number; u: number }>()
  const circleFrames = new Map<number, Frame>()
  const copies = chain.map(scope => scope.copy ? new Map<number, { index: number; count: number; u: number }>() : undefined)
  let timeValue = { ms: NaN, s: NaN, deltaTicks: 1 }
  const resultKey = '$composeResult'
  const motion = new Map<string, Formula>([['pos', vars => (vars[resultKey] as Variables).pos]])
  for (const [field] of paintFields) {
    motion.set(field === 'alpha' ? 'color.a' : field, vars => (vars[resultKey] as Variables)[field])
  }
  const compute: Formula = vars => evaluate(slots.attach({ ...vars }, frameSlots), Number(vars.i), Number(vars.t))
  const sampleProgram: SampleProgram = (flat, time) => evaluate(sampleScope(flat, time), flat, time)
  const scratchResults: Variables = {}
  const scratchScope: Variables = {}
  const scratchProgram: SampleProgram = reuseScratch
    ? (flat, time) => {
      if (shadowedRoots.length) resetFormulaLocals(scratchScope, shadowedRoots)
      return evaluateSample(sampleScope(flat, time, scratchScope), flat, time, false, undefined, scratchResults) as Variables
    }
    : sampleProgram
  function sampleScope(index: number | undefined, time: number, scratch?: Variables) {
    const values = slots.attach(scratch ?? {}, frameSlots, false)
    if (index !== undefined) writeIndex(values, index)
    writeMillis(values, time)
    return values
  }
  function evaluate(values: Variables, flat: number, time: number): Variables {
    return evaluateSample(values, flat, time, false) as Variables
  }

  function evaluateSample(values: Variables, flat: number, time: number, selecting: boolean, candidate?: Vec3,
    results: Variables = {}): Variables | boolean {
    const index = flat % draw.samples
    let sample: { index: number; ordinal: number; count: number; u: number; pos?: Vec3 } | undefined
    if (!selecting) sample = sampleValues.get(index)
    if (!sample) {
      sample = { index, ordinal: index, count: draw.samples, u: draw.parameters?.[index] ?? index / Math.max(1, draw.samples - 1) }
      if (!selecting) sampleValues.set(index, sample)
    }
    const { u } = sample
    if (time !== timeValue.ms) timeValue = { ms: time, s: time / 1000, deltaTicks: 1 }
    const seed = values.seed as { pos: Vec3 } | undefined
    writeTime(values, timeValue)
    if (selecting) writeCandidate(values, sample)
    else writeSample(values, sample)
    const guideRadii = guides.length ? new Array<number>(guides.length) : undefined
    let paints: { program: NonNullable<ReturnType<typeof paintFor>>; values: Variables }[] | undefined
    let placements: ({ frame: Frame; radius: number } | undefined)[] | undefined
    let rotations: ([Axis, number][])[] | undefined
    for (let scopeIndex = 0; scopeIndex < chain.length; scopeIndex++) {
      const scope = chain[scopeIndex]
      const program = scopePrograms[scopeIndex]
      const copy = scope.copy
      if (copy) {
        const ordinal = Math.floor(flat / strides[scopeIndex]) % copy.count
        const copyValues = copies[scopeIndex]!
        let copyValue = copyValues.get(ordinal)
        if (!copyValue) {
          copyValue = { index: ordinal, count: copy.count, u: ordinal / (copy.guide ? copy.count : Math.max(1, copy.count - 1)) }
          copyValues.set(ordinal, copyValue)
        }
        for (const [key, write] of program.copyWriters!) write(values, copyValue[key])
        if (!selecting && copy.guide) {
          const radius = guideRadii![guideIndexes.get(copy.guide)!]
          const phase = program.phase ? evaluateFormula(program.phase, values, 'scalar') : 0
          placements ??= []
          placements[scopeIndex] = { frame: basis(copy.guide.plane, copyValue.u + phase), radius }
        }
      }
      for (const binding of bindings[scopeIndex]) {
        if (!selecting || selection && selection.bindings.has(binding.definition)) {
          binding.write(values, binding.evaluate(flat, time, values))
        }
      }
      if (scope.guide && (!selecting || selection && selection.guides.has(scope.guide))) {
        guideRadii![guideIndexes.get(scope.guide)!] = evaluateFormula(program.radius!, values, 'scalar')
      }
      if (!selecting && program.rotations.length) {
        rotations ??= []
        rotations[scopeIndex] = program.rotations.map(({ axis, angle }) => [axis, evaluateFormula(angle, values, 'scalar')])
      }
      const paint = selecting ? undefined : scopePaints[scopeIndex]
      if (paint) {
        const scoped = slots.copy(values, formulaScopeSnapshot(values, paint.inputs), paint.frame)
        paints ??= []
        paints.push({ program: paint, values: scoped })
      }
    }
    if (selecting && selection && !selection.position && !selection.path) {
      return evaluateWhere(where!, values)
    }
    let p: Vec3
    let frame: Frame | undefined
    if (shape.kind === 'circle') {
      frame = selecting ? undefined : circleFrames.get(index)
      if (!frame) {
        frame = basis(shape.plane, u)
        if (!selecting) circleFrames.set(index, frame)
      }
    }
    if (shape.kind === 'path') {
      const start = evaluateFormula(shapeStart!, values, 'scalar')
      const end = shapeEnd ? evaluateFormula(shapeEnd, values, 'scalar') : start
      const turns = start + (end - start) * u
      const radius = guideRadii![guideIndexes.get(shape.guide)!]
      writePath(values, { u: turns })
      if (selecting && selection && !selection.position) return evaluateWhere(where!, values)
      frame = basis(shape.guide.plane, turns)
      p = scaled(frame.radial, radius)
    } else if (shape.kind === 'circle') p = scaled(frame!.radial, evaluateFormula(shapeRadius!, values, 'scalar'))
    else if (shape.kind === 'curve') {
      p = results === scratchResults && scratchPosition ? evaluateFormula(scratchPosition, values, 'vector')
        : [...evaluateFormula(shapePosition!, values, 'vector')]
    }
    else if (shape.kind === 'figure') p = selecting ? candidate! : [...seed!.pos]
    else if (shape.kind === 'grid') p = gridPosition!(index)
    else {
      const start = evaluateFormula(shapeStart!, values, 'scalar')
      const end = evaluateFormula(shapeEnd!, values, 'scalar')
      p = [start + (end - start) * u, 0, 0]
    }
    if (selecting) {
      sample.pos = p
      return evaluateWhere(where!, values)
    }
    for (const { component, direction, evaluate } of offsets) {
      const delta = evaluateFormula(evaluate, values, 'scalar')
      if (direction && frame) p = sum(p, scaled(frame[direction], delta))
      else p[component] += delta
    }
    if (rotations || placements) for (let scopeIndex = chain.length - 1; scopeIndex >= 0; scopeIndex--) {
      const scopedRotations = rotations?.[scopeIndex]
      if (scopedRotations) for (const [axis, angle] of scopedRotations) p = rotate(p, axis, angle)
      const placement = placements?.[scopeIndex]
      if (placement) {
        const { frame: f, radius } = placement
        p = sum(sum(scaled(f.radial, radius + p[0]), scaled(f.normal, p[1])), scaled(f.tangent, p[2]))
      }
    }
    if (paints) for (const { program, values: paintValues } of paints) {
      for (const binding of program.lets) binding.write(paintValues, binding.formula(paintValues))
      for (const [field, formula, borrowed] of program.fields) results[field] =
        field === 'color' ? evaluateFormula(results === scratchResults && borrowed || formula, paintValues, 'vector')
          : evaluateFormula(formula, paintValues, 'scalar')
    }
    if (directPaint) {
      for (const binding of directPaint.lets) binding.write(values, binding.formula(values))
      for (const [field, formula, borrowed] of directPaint.fields) results[field] =
        field === 'color' ? evaluateFormula(results === scratchResults && borrowed || formula, values, 'vector')
          : evaluateFormula(formula, values, 'scalar')
    }
    results.pos = p
    return results
  }
  compute.offset = draw.at
  if (sourceFormulas.some(formula => formula.usesRandom)) compute.usesRandom = true
  const sample = draw.shape.kind === 'figure'
    ? { kind: 'figure' as const, count, samples: draw.samples, figure: draw.shape.figure }
    : { kind: 'count' as const, count }
  const lets = new Map([[resultKey, compute]])
  if (selection) {
    let selected: Uint32Array | undefined
    sampleSelections.set(lets, position => {
      const variesWithResolver = selection.position && draw.shape.kind === 'figure' && draw.shape.figure.shape === 'pointset'
      if (!variesWithResolver && selected) return selected
      const accepted: number[] = []
      const needsSeed = selection.position && draw.shape.kind === 'figure'
      for (let i = 0; i < count; i++) {
        if (evaluateSample(sampleScope(undefined, 0), i, 0, true, needsSeed ? position!(i) : undefined)) accepted.push(i)
      }
      const indexes = Uint32Array.from(accepted)
      if (!variesWithResolver) selected = indexes
      return indexes
    })
  }
  if (sampleOnly) {
    sampleOnlyPrograms.set(lets, sampleProgram)
    scratchSamplePrograms.set(lets, scratchProgram)
    const packed = compilePackedCurve(draw, chain, strides, colorsByScope)
    if (packed) packedSamplePrograms.set(lets, packed)
    if (sourceFormulas.every(formula => !formula.usesRandom && formula.inputs?.every(name =>
      name !== 't' && name !== 'time' && !name.startsWith('time.')))) staticSamplePrograms.add(lets)
  }
  const standard = hasSceneMaterial(inheritedLook) || (draw.ribbon && !(inheritedLook.glow && inheritedLook.additive))
  return { ...base, origin, look: inheritedLook, dryrun, compose: true, action: 'burst',
    mode: standard ? 'standard' : 'instanced', life,
    sample, rate: count, maximum: count, strand: draw.ribbon ? draw.samples : 0,
    lets, birth: motion, motion }
}

function compilePackedCurve(draw: Draw, chain: Scope[], strides: number[],
  colorsByScope: ReadonlyMap<{ paint?: Paint; lets: Binding[] }, [ColorField, Formula][]>) {
  if (draw.shape.kind !== 'curve' || draw.offsets.length ||
    chain.some(scope => scope.guide || scope.copy?.guide || scope.rotations.length) ||
    chain.slice(0, draw.paint ? undefined : -1).some(scope => colorsByScope.has(scope))) return
  const fields = draw.paint ? [...colorsByScope.values()].at(-1) : colorsByScope.get(chain.at(-1)!)
  const paint = draw.paint ?? chain.at(-1)?.paint
  const occupiedRoots = new Set(['sample', 'time', ...chain.flatMap(scope => scope.copy ? [scope.copy.name] : [])])
  const inputs = new Map<string, number>()
  const vectors = new Map<string, number[]>()
  const booleans = new Set<string>()
  const dependence: number[] = []
  const locals: string[] = []
  const setup: string[] = [`const index = flat % ${draw.samples};`]
  const dimensions = [{ mask: 1, count: draw.samples, index: 'index', stride: 1 }]
  const domains = new Map<number, { count: number; index: string; flat: (index: number) => number }>()
  const domainFor = (mask: number) => {
    if (mask < 0 || mask & 4 || (mask & 3) === 3) return
    const key = mask & ~2
    const existing = domains.get(key)
    if (existing) return existing
    let count = 1
    const axes = dimensions.filter(axis => key & axis.mask).map(axis => {
      const stride = count
      count *= axis.count
      return { axis, stride }
    })
    if ((mask & 2) && count > 1024) return
    const domain = {
      count,
      index: axes.map(({ axis, stride }) => `(${axis.index}) * ${stride}`).join(' + ') || '0',
      flat: (index: number) => axes.reduce((flat, { axis, stride }) =>
        flat + Math.floor(index / stride) % axis.count * axis.stride, 0),
    }
    domains.set(key, domain)
    return domain
  }
  const allocate = (name: string, mask: number) => {
    const slot = locals.length
    const local = `v${slot}`
    locals.push(local)
    dependence.push(mask)
    inputs.set(name, slot)
    return local
  }
  const input = (name: string, expression: string, mask = 0) => {
    setup.push(`${allocate(name, mask)} = ${expression};`)
  }
  input('sample.index', 'index', 1)
  inputs.set('sample.ordinal', inputs.get('sample.index')!)
  input('sample.count', String(draw.samples))
  input('sample.u', draw.parameters ? 'parameters[index]' : `index / ${Math.max(1, draw.samples - 1)}`, 1)
  input('i', 'flat', 4)
  input('time.ms', 'time', 2)
  inputs.set('t', inputs.get('time.ms')!)
  input('time.s', 'time / 1000', 2)
  input('time.deltaTicks', '1')

  const steps: NumericFormulaStep[] = []
  const hoisted = new Map<number, { steps: NumericFormulaStep[]; writes: string[] }>()
  const cachedReads: { target: string; index: string; mask: number; boolean: boolean }[] = []
  let cachedWidth = 0
  const scope = () => ({ inputs: new Map(inputs), vectors: new Map(vectors), booleans: new Set(booleans) })
  const bind = ({ name, formula }: Binding) => {
    if (occupiedRoots.has(name) || !formula.inputs || formula.usesRandom) return false
    const before = scope()
    const numeric = new Set([...inputs.keys()].filter(name => !booleans.has(name)))
    const boolean = formulaReturnsBoolean(formula, booleans, numeric)
    const vector = !boolean && !formulaReturnsNumber(formula, numeric)
    const mask = formula.inputs.reduce((mask, name) =>
      mask | (dependence[before.inputs.get(name) ?? before.vectors.get(name)?.[0] ?? -1] ?? -1), 0)
    const members = [['x', 'r'], ['y', 'g'], ['z', 'b'], ['w', 'a']]
    for (const names of members) for (const member of names) inputs.delete(name + '.' + member)
    inputs.delete(name)
    vectors.delete(name)
    booleans.delete(name)
    if (boolean) booleans.add(name)
    let targets: string[]
    if (vector) {
      const slots: number[] = []
      targets = members.slice(0, formulaVectorWidth(formula) ?? 3).map(([axis, color]) => {
        const slot = locals.length
        slots.push(slot)
        const target = allocate(name + '.' + axis, mask)
        inputs.set(name + '.' + color, slot)
        return target
      })
      vectors.set(name, slots)
    } else targets = [allocate(name, mask)]
    const step: NumericFormulaStep = { formula, ...before, targets, output: vector ? 'vector' : undefined }
    const domain = domainFor(mask)
    if (domain && cachedWidth + domain.count * targets.length <= 131_072) {
      let group = hoisted.get(mask)
      if (!group) hoisted.set(mask, group = { steps: [], writes: [] })
      group.steps.push(step)
      for (const target of targets) {
        const start = cachedWidth
        cachedWidth += domain.count
        group.writes.push(`output[${start} + offset] = ${target};`)
        cachedReads.push({ target, index: `${start} + ${domain.index}`, mask, boolean })
      }
    } else {
      steps.push(step)
      for (const target of targets) dependence[Number(target.slice(1))] = -1
    }
    return true
  }
  for (const [index, scope] of chain.entries()) {
    if (scope.copy) {
      const { name, count } = scope.copy
      const mask = 1 << (index + 3)
      const expression = `Math.floor(flat / ${strides[index]}) % ${count}`
      dimensions.push({ mask, count, index: expression, stride: strides[index] })
      input(name + '.index', expression, mask)
      input(name + '.count', String(count))
      input(name + '.u', `v${inputs.get(name + '.index')} / ${Math.max(1, count - 1)}`, mask)
    }
    if (!scope.lets.every(bind)) return
  }
  const targets = (start: number, width: number) => Array.from({ length: width }, (_, i) => `output[offset + ${start + i}]`)
  steps.push({ formula: draw.shape.position, ...scope(), targets: targets(0, 3), output: 'vector' })
  if (fields?.length) {
    if (!paint!.lets.every(bind)) return
    for (const [field, formula] of fields) {
      const channel = field === 'color' ? 3 : field === 'alpha' ? 6 : 7
      steps.push({ formula, ...scope(), targets: targets(channel, field === 'color' ? 3 : 1),
        output: field === 'color' ? 'vector' : 'scalar' })
    }
  }
  const declaration = `let ${locals.join(', ')};`
  const withCache = (except?: number) => [declaration, ...setup, ...cachedReads.flatMap(({ target, index, mask, boolean }) =>
    mask === except ? [] : [`${target} = cached[${index}]${boolean ? ' !== 0' : ''};`])].join('\n')
  const kernel = compileNumericFormulaSteps(steps, withCache(), '', draw.parameters)
  if (!kernel) return
  if (!cachedWidth) return kernel
  const groups = [...hoisted].sort(([a], [b]) => a - b).map(([mask, group]) => ({
    compute: compileNumericFormulaSteps(group.steps, withCache(mask), group.writes.join('\n'), draw.parameters),
    domain: domains.get(mask & ~2)!, timed: Boolean(mask & 2),
  }))
  if (groups.some(group => !group.compute)) return
  let values: Float64Array | undefined
  let initialized = false
  let lastTime = NaN
  return (flat: number, time: number, output: Float64Array | Float32Array, offset: number) => {
    if (time !== lastTime) {
      values ??= new Float64Array(cachedWidth)
      for (const { compute, domain, timed } of groups) if (!initialized || timed) {
        for (let index = 0; index < domain.count; index++) compute!(domain.flat(index), time, values, index, values)
      }
      initialized = true
      lastTime = time
    }
    kernel(flat, time, output, offset, values)
  }
}

function evaluateWhere(where: Formula, values: Variables): boolean {
  const result = evaluateFormula(where, values, 'value')
  if (typeof result === 'boolean') return result
  if (typeof result === 'number' && Number.isFinite(result)) return result !== 0
  throw new CommandIssue('issue.formulaResult', where.offset ?? 0, { label: 'arg.boolean' })
}

function selectionPrerequisites(where: Formula, shape: Shape, chain: Scope[]) {
  const positionMembers = new Set(['sample.pos', 'sample.pos.x', 'sample.pos.y', 'sample.pos.z'])
  const sampleMembers = new Set(['sample.index', 'sample.ordinal', 'sample.u', 'sample.count'])
  const clockMembers = new Set(['t', 'time.ms', 'time.s', 'time.deltaTicks'])
  const bindings = new Set<Formula>()
  const guides = new Set<Circle>()
  type Entry = { formula: Formula; scope: Environment }
  type Environment = { revision: number; aliases: ReadonlySet<string> }
  const definitions = new Map<string, Entry[]>()
  let scope: Environment = { revision: 0, aliases: new Set() }
  const guideScopes = new Map<Circle, Environment>()
  for (const { copy, lets, guide } of chain) {
    if (copy) scope = { ...scope, aliases: new Set([...scope.aliases, copy.name]) }
    for (const { name, formula } of lets) {
      if (!definitions.has(name)) definitions.set(name, [])
      definitions.get(name)!.push({ formula, scope })
      scope = { ...scope, revision: scope.revision + 1 }
    }
    if (guide) guideScopes.set(guide, scope)
  }
  const visited = new Map<Formula, Set<'predicate' | 'geometry' | 'path'>>()
  let position = false
  let path = false
  const fail = (token: string): never => {
    throw new CommandIssue('issue.composeWhereStatic', where.offset ?? 0, { token })
  }
  function check(formula: Formula, env: Environment, stage: 'predicate' | 'geometry' | 'path') {
    const stages = visited.get(formula) ?? new Set()
    if (stages.has(stage)) return
    stages.add(stage)
    visited.set(formula, stages)
    if (formula.usesRandom) fail('random()/rand()')
    for (const input of formula.inputs ?? []) {
      if (sampleMembers.has(input)) continue
      if (positionMembers.has(input) && formula === where) {
        position = true
        continue
      }
      if (input === 'path.u' && formula === where && shape.kind === 'path') {
        path = true
        continue
      }
      const [root, member, remaining] = input.split('.')
      if (!remaining && env.aliases.has(root) && ['index', 'count', 'u'].includes(member)) continue
      if (stage === 'geometry' && clockMembers.has(input) && input !== 't') continue
      const local = definitions.get(clockMembers.has(input) ? input : root)
        ?.findLast(entry => entry.scope.revision < env.revision)
      if (local) {
        bindings.add(local.formula)
        check(local.formula, local.scope, stage)
        continue
      }
      if (stage === 'geometry' && clockMembers.has(input)) continue
      fail(input)
    }
  }
  check(where, scope, 'predicate')
  if (shape.kind === 'path' && (path || position)) {
    const phase = path ? 'path' : 'geometry'
    check(shape.start, scope, phase)
    if (shape.end) check(shape.end, scope, phase)
    if (position) {
      guides.add(shape.guide)
      check(shape.guide.radius, guideScopes.get(shape.guide)!, 'geometry')
    }
  }
  if (position) {
    if (shape.kind === 'curve') check(shape.position, scope, 'geometry')
    else if (shape.kind === 'circle') check(shape.radius, scope, 'geometry')
    else if (shape.kind === 'radial') {
      check(shape.start, scope, 'geometry')
      check(shape.end, scope, 'geometry')
    }
  }
  return { position, path, bindings, guides }
}

function cacheBinding(formula: Formula, domains: { count: number; stride: number }[], timed: boolean) {
  let time = NaN
  if (!domains.length) {
    let value: Value | undefined
    return (_flat: number, tickTime: number, values: Variables) => {
      if (timed && tickTime !== time) {
        time = tickTime
        value = undefined
      }
      return value ?? (value = formula(values))
    }
  }
  const cache: (Value | undefined)[] = []
  return (flat: number, tickTime: number, values: Variables) => {
    if (timed && tickTime !== time) {
      time = tickTime
      cache.fill(undefined)
    }
    let slot = 0
    for (const { count, stride } of domains) slot = slot * count + Math.floor(flat / stride) % count
    return cache[slot] ?? (cache[slot] = formula(values))
  }
}

function basis(plane: Plane, u: number): Frame {
  const c = Math.cos(2 * Math.PI * u), s = Math.sin(2 * Math.PI * u)
  switch (plane) {
    case 'xy': return { radial: [c, s, 0], normal: [0, 0, 1], tangent: [-s, c, 0] }
    case 'yz': return { radial: [0, c, s], normal: [1, 0, 0], tangent: [0, -s, c] }
    case 'xz': return { radial: [c, 0, s], normal: [0, 1, 0], tangent: [-s, 0, c] }
  }
}

function sum(a: Vec3, b: Vec3): Vec3 { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
function scaled(a: Vec3, n: number): Vec3 { return [a[0] * n, a[1] * n, a[2] * n] }

function rotate([x, y, z]: Vec3, axis: Axis, angle: number): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle)
  switch (axis) {
    case 'x': return [x, y * c - z * s, y * s + z * c]
    case 'y': return [x * c + z * s, y, z * c - x * s]
    case 'z': return [x * c - y * s, x * s + y * c, z]
  }
}
