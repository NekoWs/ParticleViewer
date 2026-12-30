import { hasSceneMaterial, mergeLook, readLook, removeLookField, type Look } from './appearance.ts'
import type { Figure } from './draw.ts'
import { readAssignmentBlock, readFormula, reservedFormulaConstant, validFormulaIdentifier,
  validateParticleColor, type Formula, type FormulaInspection } from './formula.ts'
import { CommandInput, CommandIssue, MAX_EMISSION_RATE, MAX_RECIPE_SEEDS, MAX_TICK, type SourceRange, type Vec3 } from './input.ts'
import { readPointTarget, type PointTarget } from './morph.ts'
import { parsePhasedEmitter, type PhasedEmitter } from './emitter-block.ts'

export type Sample =
  | { kind: 'count'; count: number }
  | { kind: 'range'; count: number; from: number; step: number }
  | { kind: 'grid'; count: number; from: Vec3; step: number; cells: Vec3 }
  | { kind: 'text'; count: number; text: string; height: number }
  | { kind: 'curve'; count: number; formula: Formula; duration: number; live: boolean; gap?: number }
  | { kind: 'asset'; target: PointTarget; count: number; repeatEach?: number }
  | { kind: 'figure'; figure: Figure; count: number; samples: number }

export interface EmitterCommand {
  kind: 'emitter'; name: string; origin: Vec3; sample: Sample; look: Look; dryrun: boolean
  parent?: string
  compose?: true
  phased?: PhasedEmitter
  fields?: Map<string, SourceRange>
  life: number; rate: number; interval: number; maximum: number; from: number; until: number
  action?: 'start' | 'burst'; mode: string; follow: boolean; strand: number; edgePairs: boolean
  replacement?: EmitterReplacement; simulationRange?: number
  lets: Map<string, Formula>; variables: Map<string, number>; updates: Map<string, Formula>
  birth: Map<string, Formula>; motion: Map<string, Formula>; orbit?: Formula; filter?: Formula; kill?: Formula
  subemit?: { count: number; lifetime: number; speed: number; scale: number }
  groups: Set<string>; state: Map<string, number>; select?: Formula; change: Map<string, Formula>
}

type ParticleSelection = {
  op: 'apply' | 'remove_selected' | 'motion'; group: boolean; name: string
  rules?: Map<string, Formula>; where?: Formula; location?: SourceRange; fields?: Map<string, SourceRange>
}

type EmitterReplacement = ParticleSelection & { where: Formula }

export type SegmentImpulse = {
  op: 'impulse'; group: boolean; name: string; start: Vec3; end: Vec3
  outer: number; inner: number; speed: number; jitter: number; radial: number
}

export type ParticleOperation = ParticleSelection | SegmentImpulse

const sections = ['at', 'sample', 'let', 'update', 'spawn', 'move', 'both', 'filter', 'kill', 'orbit', 'look',
  'life', 'rate', 'interval', 'max', 'window', 'spacing', 'sim_range', 'follow', 'collide', 'subemit', 'with',
  'strand', 'start', 'burst', 'without'] as const
const outputs = /^(?:(?:pos|velocity|acceleration)(?:\.[xyz])?|color(?:\.[rgba])?|scale|glow|light)$/
const outputFields = ['pos', 'velocity', 'acceleration', 'color', 'scale', 'glow', 'light',
  ...['pos', 'velocity', 'acceleration'].flatMap(field => ['x', 'y', 'z'].map(axis => field + '.' + axis)),
  'color.r', 'color.g', 'color.b', 'color.a']
const particleInputs = ['i', 'n', 'u', 't', 'dt', 'age', 'life', 'progress', 'pos', 'initial', 'seed',
  'velocity', 'acceleration', 'color', 'scale', 'glow', 'light', 'sample', 'world', 'field', 'time', 'particle']
const selectorInputs = new Set([...particleInputs, 'nearestEntity', 'neighbor', 'event'])
export { MAX_EMISSION_RATE }
const aliases: Record<string, string> = {
  position: 'pos', x: 'pos.x', y: 'pos.y', z: 'pos.z', px: 'pos.x', py: 'pos.y', pz: 'pos.z',
  vx: 'velocity.x', vy: 'velocity.y', vz: 'velocity.z', ax: 'acceleration.x', ay: 'acceleration.y', az: 'acceleration.z',
  r: 'color.r', g: 'color.g', b: 'color.b', a: 'color.a',
}

function defaults(name: string): EmitterCommand {
  return {
    kind: 'emitter', name, origin: [0, 0, 0], sample: { kind: 'count', count: 1 }, look: {}, dryrun: false,
    life: 80, rate: 8, interval: 1, maximum: MAX_TICK, from: 0, until: Infinity, mode: 'standard',
    follow: false, strand: 0, edgePairs: false,
    lets: new Map(), variables: new Map(), updates: new Map(), birth: new Map(), motion: new Map(),
    groups: new Set(), state: new Map(), change: new Map(),
  }
}

export function annotateEmitterOverrides(input: CommandInput, name: string, parameters: Readonly<Record<string, string>>) {
  const overrides = input.fork(parameters)
  try {
    parseEmitter(overrides, new Set(), defaults(name), name)
  } catch (error) {
    // The scene resolves inherited state and validates the merged emitter.
    if (!(error instanceof CommandIssue)) throw error
  }
  input.spans.push(...overrides.spans)
  input.formulas.push(...overrides.formulas)
}

export function parseEmitter(input: CommandInput, warnings: Set<string>, base?: EmitterCommand, name = input.name()): EmitterCommand {
  if (!base) {
    // First probe with a fork: legacy at/sample commands keep their original behavior and source spans.
    const probe = input.fork(input.substitutions)
    if (probe.take('at') && probe.peek() !== 'emitter' && !probe.peek().startsWith('@')) {
      const origin = probe.position()
      if (probe.source[probe.skip()] === '{') {
        input.spans.push(...probe.spans)
        input.cursor = probe.cursor
        return parsePhasedEmitter(input, warnings, defaults(name), origin)
      }
      if (probe.done) input.suggest(['{'])
    }
  }
  const command: EmitterCommand = base ? { ...base, name, dryrun: false, action: undefined, replacement: undefined, look: mergeLook(base.look, {}),
    lets: new Map(base.lets), variables: new Map(base.variables), updates: new Map(base.updates),
    birth: new Map(base.birth), motion: new Map(base.motion), state: new Map(base.state),
    groups: new Set(base.groups), change: new Map(base.change) } : defaults(name)
  const fields = command.fields = new Map(base?.fields)
  const seen = new Set<string>()
  const once = (key: string) => {
    if (seen.has(key)) input.fail('issue.duplicate', { label: key })
    seen.add(key)
  }
  const repeatable = ['let', 'update', 'spawn', 'move', 'both', 'with', 'without']
  const curveScopes: { inspection: FormulaInspection; field: typeof sections[number]; earlierLets?: Map<string, Formula> }[] = []
  while (!input.done && input.peek() !== 'dryrun') {
    const field = input.choice(sections)
    if (!repeatable.includes(field)) once(field)
    const offset = input.last
    fields.set(field, input.range(field))
    const firstFormula = input.formulas.length
    switch (field) {
      case 'at': {
        if (input.peek().startsWith('@')) input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        if (input.take('emitter')) {
          command.parent = input.name('emitter')
          command.origin = [0, 0, 0]
        } else {
          command.parent = undefined
          command.origin = input.position()
        }
        if (input.take('offset')) {
          const offset = input.vector('offset')
          command.origin = command.origin.map((v, i) => v + offset[i]) as Vec3
        }
        break
      }
      case 'sample': command.sample = readSample(input, warnings); break
      case 'let': {
        const names = formulaNames()
        const add = (key: string, formula: Formula, at = formula.offset) => {
          validateEmitterName(input, 'let', key, at)
          once('declaration.' + key)
          const inspection = input.formulas.at(-1)!
          curveScopes.push({ inspection, field, earlierLets: new Map(command.lets) })
          command.lets.set(key, formula)
          names.add(key)
        }
        if (!readAssignmentBlock(input, 'arg.name', [], names, add)) {
          const key = input.name()
          const at = input.last
          add(key, readParticleFormula(names), at)
        }
        break
      }
      case 'update': {
        const names = new Set(['t', 'dt', 'time', ...command.variables.keys(), ...command.lets.keys()])
        const add = (key: string, formula: Formula) => {
          once('update ' + key)
          command.updates.set(key, formula)
        }
        if (!readAssignmentBlock(input, 'arg.name', command.variables.keys(), names, add)) {
          do {
            input.expect('set')
            add(input.name(), readParticleFormula(names))
          } while (input.peek() === 'set')
        }
        break
      }
      case 'spawn':
      case 'move':
      case 'both': {
        if (readAssignmentBlock(input, 'arg.output', [...outputFields, ...command.state.keys()], formulaNames(),
          (key, formula, from) => setOutput(field, key, formula, from))) break
        if (input.peek() !== 'set') setOutput(field, field === 'move' ? 'velocity' : 'pos', readParticleFormula())
        while (input.take('set')) {
          const from = input.skip()
          setOutput(field, input.value('arg.output'), readParticleFormula(), from)
        }
        break
      }
      case 'filter':
      case 'kill':
      case 'orbit': command[field] = readParticleFormula(); break
      case 'look': {
        const look = readLook(input, warnings, 'emitter', undefined, formulaNames(),
          (key, raw) => fields.set('look.' + key, input.range(raw)))
        if (look.colorFormula) validateParticleColor(look.colorFormula)
        if (look.color || look.colorFormula) {
          delete command.look.color
          delete command.look.colorFormula
        }
        command.look = mergeLook(command.look, look)
        break
      }
      case 'life':
        command.life = input.integer('life', -1, 1000000)
        if (command.life === 0) input.fail('issue.option', { label: field })
        break
      case 'rate': command.rate = input.take('all') ? -1 : input.integer(field, 1, MAX_EMISSION_RATE); break
      case 'max': command.maximum = input.take('all') ? -1 : input.integer(field, 1, MAX_TICK); break
      case 'interval': command.interval = input.integer(field, 1, 1000000); break
      case 'window':
        command.from = input.integer(field, 0, 1000000)
        if (input.take('until')) command.until = input.integer('until', command.from + 1, 1000000)
        else if (input.take('for')) command.until = command.from + input.integer('for', 1, 1000000 - command.from)
        break
      case 'spacing':
        if (input.number(field, 0, 4096) !== 0) input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        break
      case 'sim_range':
        command.simulationRange = input.number(field, 0, 1000000)
        if (input.take('preserve')) input.flag()
        warnings.add('warning.worldLook')
        break
      case 'follow': command.follow = input.choice(['true', 'false']) === 'true'; break
      case 'collide':
        if (input.choice(['none', 'solid', 'liquid', 'both', 'entity', 'all']) !== 'none') {
          input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        }
        break
      case 'subemit':
        if (input.take('off')) command.subemit = undefined
        else {
          input.expect('count')
          const count = input.integer('count', 1, 4096)
          const lifetime = input.take('life') ? input.integer('life', 1, 1000000) : 12
          const speed = input.take('speed') ? input.number('speed', 0, 64) : .12
          const scale = input.take('scale') ? input.number('scale', .001, 64) : .6
          command.subemit = { count, lifetime, speed, scale }
        }
        break
      case 'with': {
        const kind = input.choice(['variable', 'state', 'group', 'select', 'change', 'environment', 'probe', 'on'] as const)
        if (kind === 'variable' || kind === 'state') {
          const key = input.name()
          validateEmitterName(input, kind, key)
          once('declaration.' + key)
          if (kind === 'state') command.state.set(key, input.number(key))
          else command.variables.set(key, input.number(key))
        } else if (kind === 'group') {
          const group = input.name()
          once('group.' + group)
          command.groups.add(group)
        } else if (kind === 'select') {
          once(kind)
          command.select = readParticleFormula()
        } else if (kind === 'change') {
          const add = (key: string, formula: Formula, from: number) => {
            const field = outputName(key)
            fields.set('change.' + field, input.range(key, from))
            once('change.' + field)
            if (field === 'color') validateParticleColor(formula)
            command.change.set(field, formula)
          }
          if (!readAssignmentBlock(input, 'arg.output', [...outputFields, ...command.state.keys()], formulaNames(), add)) {
            const from = input.skip()
            add(input.value('arg.output'), readParticleFormula(), from)
          }
        } else input.fail('issue.worldCommand', { token: 'with ' + kind }, offset, 'unsupported')
        break
      }
      case 'strand':
        command.strand = input.take('all') ? -1 : input.integer(field, 0, MAX_EMISSION_RATE)
        command.edgePairs = input.take('edge_pairs')
        break
      case 'without': {
        if (!base) input.fail('issue.option', { label: field })
        const path = input.value('arg.name')
        const [section, ...parts] = path.split('.')
        const target = parts.join('.')
        if (path.endsWith('.')) input.fail('issue.option', { label: path })
        const phases = section === 'both' ? ['spawn', 'move'] : [section]
        for (const phase of phases) once('without ' + phase + (target ? '.' + target : ''))
        const fallback = defaults(name)
        const remove = (rules: Map<string, Formula>, key = target) => {
          if (key) rules.delete(key)
          else rules.clear()
        }
        if (path.startsWith('look.')) command.look = removeLookField(command.look, path.slice(5) as keyof Look)
        else if (path === 'at') { command.origin = fallback.origin; command.parent = undefined }
        else if (path === 'max') command.maximum = fallback.maximum
        else if (path === 'window') { command.from = 0; command.until = Infinity }
        else if (path === 'look') command.look = {}
        else if (path === 'sample') command.sample = fallback.sample
        else if (section === 'spawn' || section === 'move' || section === 'both') {
          const key = outputName(target)
          if (key && !outputs.test(key) && !command.state.has(key)) input.fail('issue.output', { token: key })
          if (section !== 'move') remove(command.birth, key)
          if (section !== 'spawn') remove(command.motion, key)
        }
        else if (path === 'group') command.groups.clear()
        else if (section === 'change') remove(command.change, outputName(target))
        else if (section === 'let') remove(command.lets)
        else if (section === 'update') remove(command.updates)
        else if (path === 'filter' || path === 'kill' || path === 'orbit' || path === 'subemit' || path === 'select') command[path] = undefined
        else if (path === 'rate' || path === 'interval' || path === 'life' || path === 'strand') command[path] = fallback[path]
        else if (path === 'follow') command.follow = false
        else input.fail('issue.option', { label: path })
        break
      }
      case 'start':
      case 'burst': {
        command.action = field
        const modes = ['standard', 'instanced', 'synced', ...(field === 'burst' ? ['gpu'] : [])]
        input.suggest(modes)
        const mode = readEmitterMode(input, modes)
        command.mode = mode ?? 'standard'
        if (field === 'start' && mode === 'instanced') command.replacement = readEmitterReplacement(input)
        command.dryrun = input.finish()
        break
      }
    }
    if (field !== 'sample' && field !== 'let') {
      for (let index = firstFormula; index < input.formulas.length; index++) {
        curveScopes.push({ inspection: input.formulas[index], field })
      }
    }
  }
  const particleScope = emitterCurveScope(command, true)
  const emitterScope = emitterCurveScope(command, false)
  for (const { inspection, field, earlierLets } of curveScopes) {
    const scope = field === 'orbit' || field === 'update' ? emitterScope : particleScope
    inspection.curveContext = { ...scope, bindings: [...scope.bindings, ...(earlierLets ?? command.lets)] }
  }
  if (!command.action) input.suggest(sections.filter(field => (!seen.has(field) || repeatable.includes(field)) && (field !== 'without' || base)))
  for (const key of command.updates.keys()) if (!command.variables.has(key)) input.fail('issue.variable', { token: key })
  for (const field of [...command.birth.keys(), ...command.motion.keys(), ...command.change.keys()]) {
    if (!outputs.test(field) && !command.state.has(field)) input.fail('issue.output', { token: field })
  }
  if (command.subemit && (command.strand || command.mode !== 'standard')) input.fail('issue.option', { label: 'subemit' })
  if (command.look.uv_grid && (command.look.model !== 'particledrawing:builtin/cube' || command.strand || command.subemit ||
    command.sample.kind === 'curve')) {
    input.fail('issue.option', { label: 'uv_grid' })
  }
  validateEmitterCapacity(command, input.last)
  validateUvGridMode(command, input.last)
  validateStrandLaunch(command, input.last)
  const { sample: { count } } = command
  const strand = command.strand < 0 ? count : command.strand
  if (command.sample.kind !== 'asset' && strand && (strand < 2 || count % strand || command.edgePairs && (strand < 4 || strand % 2))) {
    input.fail('issue.option', { label: 'strand' })
  }
  command.dryrun ||= input.finish()
  return command

  function formulaNames() {
    return new Set([...particleInputs, ...command.variables.keys(), ...command.state.keys(), ...command.lets.keys()])
  }

  function readParticleFormula(names = formulaNames()) {
    return readFormula(input, 'arg.formula', undefined, names)
  }

  function setOutput(phase: 'spawn' | 'move' | 'both', raw: string, formula: Formula, from?: number) {
    const field = outputName(raw)
    if (field === 'color') validateParticleColor(formula)
    const phases = phase === 'spawn' ? [command.birth] : phase === 'move' ? [command.motion] : [command.birth, command.motion]
    for (const set of phases) {
      const stage = set === command.birth ? 'spawn' : 'move'
      const key = stage + '.' + field
      if (from !== undefined) fields.set(key, input.range(raw, from))
      const overlaps = (a: string, b: string) => a !== 'color.a' && b !== 'color.a' &&
        (a.startsWith(b + '.') || b.startsWith(a + '.'))
      if (seen.has(key) || [...set.keys()].some(old => seen.has(stage + '.' + old) && overlaps(field, old))) {
        input.fail('issue.duplicate', { label: field })
      }
      seen.add(key)
      for (const old of set.keys()) if (overlaps(field, old)) set.delete(old)
      set.set(field, formula)
    }
  }
}

export function validateEmitterName(input: CommandInput, label: string, token: string, offset = input.last) {
  if (!validFormulaIdentifier(token)) input.fail('issue.formulaIdentifier', { token }, offset)
  if (reservedFormulaConstant(token) || token.startsWith('__pd') || label === 'state' && outputs.test(token)) {
    input.fail('issue.reservedFormulaName', { label, token }, offset)
  }
}

function emitterCurveScope(command: EmitterCommand, particle: boolean): NonNullable<FormulaInspection['curveContext']> {
  const bindings: [string, Formula][] = []
  const builtin = particle ? particleInputs : ['t', 'dt', 'time']
  const values = new Map([...command.variables, ...(particle ? command.state : [])])
  const unavailable = particle ? [] : particleInputs.filter(name => !builtin.includes(name) && !values.has(name))
  for (const [name, value] of values) {
    const state = particle && command.state.has(name)
    const mutable = state ? command.birth.has(name) || command.motion.has(name) || command.change.has(name) : command.updates.has(name)
    if (mutable) unavailable.push(name)
    else bindings.push([name, () => value])
  }
  const sample = command.sample
  const members = particle && (sample.kind === 'count' || sample.kind === 'range' || sample.kind === 'grid')
    ? sample.count : undefined
  return { bindings, unavailable, life: command.life, members }
}

function outputName(raw: string) {
  return Object.hasOwn(aliases, raw) ? aliases[raw] : raw.replace(/^position\./, 'pos.')
}

export function readParticleOperation(input: CommandInput, op: ParticleOperation['op']): ParticleOperation {
  const location = input.range(op)
  const group = input.take('group')
  const name = input.name(op === 'impulse' ? group ? 'emitterGroup' : 'emitter' : undefined)
  if (op === 'impulse') {
    input.expect('segment')
    const point = (): Vec3 => [
      input.number('segment x', -1e6, 1e6), input.number('segment y', -1e6, 1e6),
      input.number('segment z', -1e6, 1e6),
    ]
    const start = point()
    const end = point()
    input.expect('radius')
    const outer = input.number('radius', 0, 128)
    input.expect('inner')
    const inner = input.number('inner', 0, outer)
    if (inner === outer) input.fail('issue.option', { label: 'inner' })
    input.expect('speed')
    const speed = input.number('speed', 0, 128)
    const jitter = input.number('jitter', 0, 128)
    if (speed + jitter > 128) input.fail('issue.range', { label: 'jitter', min: 0, max: 128 - speed })
    input.expect('radial')
    const radial = input.number('radial', 0, 16)
    return { op, group, name, start, end, outer, inner, speed, jitter, radial }
  }
  let rules: Map<string, Formula> | undefined
  const fields = new Map<string, SourceRange>()
  const names = new Set(particleInputs)
  if (op === 'motion' && !input.take('reset')) {
    rules = new Map()
    const selected = rules
    const add = (key: string, formula: Formula, from: number) => {
      const field = outputName(key)
      fields.set(field, input.range(key, from))
      if (selected.has(field)) input.fail('issue.duplicate', { label: field })
      if (field === 'color') validateParticleColor(formula)
      selected.set(field, formula)
    }
    if (!input.take('none') && !readAssignmentBlock(input, 'arg.output', outputFields, names, add)) {
      do {
        input.expect('set')
        const from = input.skip()
        add(input.value('arg.output'), readFormula(input, 'arg.formula', undefined, names), from)
      } while (input.peek() === 'set')
    }
  }
  return { op, name, group, location, fields, rules, where: input.take('where') ? readFormula(input, 'arg.formula', undefined, names) : undefined }
}

export function validateUvGridMode(command: EmitterCommand, offset: number) {
  if (command.look.uv_grid && command.mode !== 'standard' && command.mode !== 'instanced') {
    throw new CommandIssue('issue.option', offset, { label: 'uv_grid' })
  }
}

export function validateStrandLaunch(command: EmitterCommand, offset: number,
  count = command.sample.kind === 'asset' ? undefined : command.sample.count) {
  if (!command.strand || !command.action) return
  const { look, birth, motion } = command
  const singleBatch = command.from === 0 && command.until === 1 && !command.simulationRange &&
    (count === undefined || (command.rate < 0 ? MAX_EMISSION_RATE : command.rate) >= count &&
      (command.maximum < 0 || command.maximum >= count))
  const instanced = command.mode === 'instanced' && !command.edgePairs && look.billboard !== false &&
    look.additive && look.glow && !look.light_only && !look.align_velocity && !look.trail && !look.model &&
    !hasSceneMaterial(look) && !look.soft && !look.light && !look.light_intensity &&
    !birth.has('glow') && !motion.has('glow') && !birth.has('light') && !motion.has('light')
  if ((!singleBatch && command.action !== 'burst') || (command.mode !== 'standard' && command.mode !== 'synced' && !instanced)) {
    throw new CommandIssue('issue.strandLaunch', offset)
  }
}

export function readEmitterMode<T extends string>(input: CommandInput, modes: readonly T[]): T | undefined {
  if (input.take('mode') || modes.includes(input.peek() as T)) return input.choice(modes)
}

export function readEmitterReplacement(input: CommandInput): EmitterReplacement | undefined {
  if (!input.take('replace')) return
  input.expect('group')
  const name = input.name('emitterGroup')
  input.expect('where')
  const where = readFormula(input, 'arg.formula', undefined, selectorInputs)
  return { op: 'remove_selected', name, group: true, where }
}

export function validateEmitterReplacement(selector: Formula, targets: readonly EmitterCommand[]) {
  for (const path of selector.inputs ?? []) {
    const root = path.split('.', 1)[0]
    if (selectorInputs.has(root)) continue
    for (const target of targets) {
      if (target.variables.has(root) || target.state.has(root) || target.lets.has(root) || target.phased?.state.has(root)) continue
      throw new CommandIssue('issue.replacementInput', selector.offset ?? 0, { token: path, name: target.name })
    }
  }
}

export function validateEmitterCapacity(command: EmitterCommand, offset: number,
  count = command.sample.kind === 'asset' || command.sample.kind === 'curve' && command.sample.gap !== undefined
    ? undefined : command.sample.count) {
  if (command.mode === 'gpu' && count !== undefined && count > MAX_RECIPE_SEEDS) {
    throw new CommandIssue('issue.particleLimit', offset)
  }
  if (command.mode !== 'synced') return
  const max = 256
  for (const [label, value] of [['rate', command.rate], ['max', command.maximum]] as const) {
    if ((value < 0 ? count ?? 0 : value) > max) throw new CommandIssue('issue.range', offset, { label, min: 1, max })
  }
}

function readSample(input: CommandInput, warnings: Set<string>): Sample {
  const start = input.skip()
  const kind = input.choice(['count', 'range', 'grid', 'text', 'curve', 'pointset', 'mesh', 'image'])
  const offset = input.last
  switch (kind) {
    case 'count': return { kind, count: input.integer('count', 1) }
    case 'range': {
      const from = input.number('arg.from')
      const to = input.number('arg.to', from)
      const step = input.number('step', Number.MIN_VALUE)
      const count = Math.floor((to - from) / step + 1e-9) + 1
      if (count > 2147483647) input.fail('issue.particleLimit')
      return { kind, count, from, step }
    }
    case 'grid': {
      input.expect('from')
      const from = input.vector('arg.from')
      input.expect('to')
      const to = input.vector('arg.to')
      input.expect('step')
      const step = input.number('step', Number.MIN_VALUE)
      const cells = to.map((value, i) => Math.floor((value - from[i]) / step + 1e-9) + 1) as Vec3
      const count = cells[0] * cells[1] * cells[2]
      if (cells.some(cell => cell <= 0) || count > 2147483647) input.fail('issue.geometry', { token: kind })
      return { kind, count, from, step, cells }
    }
    case 'text': {
      const text = input.value('arg.text')
      const count = input.take('count') ? input.integer('count', 1, MAX_RECIPE_SEEDS) : 1024
      const height = input.take('height') ? input.number('height', Number.MIN_VALUE) : 2
      warnings.add('warning.textFont')
      return { kind, count, text, height }
    }
    case 'curve': {
      const formula = readFormula(input, 'arg.formula', new Set(['u', 't', 'sample', 'time']))
      let count = 128
      let gap: number | undefined
      if (input.take('count')) count = input.integer('count', 1, MAX_RECIPE_SEEDS)
      else if (input.take('adaptive')) {
        input.expect('max_gap')
        gap = input.number('max_gap', Number.MIN_VALUE)
        count = input.take('limit') ? input.integer('limit', 2, MAX_RECIPE_SEEDS) : 1600
      }
      const live = input.take('live')
      const duration = input.take('duration') ? input.integer('duration', 1, 1000000) : 80
      return { kind, count, formula, duration, live, gap }
    }
    case 'pointset':
    case 'mesh':
    case 'image': {
      input.cursor = start
      input.spans.pop()
      const target = readPointTarget(input, false)
      const repeatEach = target.kind === 'pointset' && input.take('repeat_each') ? input.integer('repeat_each', 1, MAX_RECIPE_SEEDS) : undefined
      return { kind: 'asset', target, repeatEach, count: target.kind === 'mesh' ? target.count ?? 256 : 1 }
    }
  }
}
