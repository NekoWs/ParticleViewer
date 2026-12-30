import { readActions, readFigures, type Action, type Figure, type ProgramTemplate } from './draw.ts'
import { readFormula, type Formula } from './formula.ts'
import { readMorph, readPointTarget, type MorphOptions, type PointTarget } from './morph.ts'
import { CommandInput, MAX_TEMPLATE_PARAMETERS, type Vec3 } from './input.ts'
import { readField, type FieldOp } from './fields.ts'
import { readRuntime, type Runtime } from './runtime.ts'
import { annotateEmitterOverrides, parseEmitter, readEmitterMode, readEmitterReplacement, readParticleOperation,
  type EmitterCommand, type ParticleOperation } from './emitter.ts'

export type Axis = 'x' | 'y' | 'z'
type Transform = { kind: 'translate'; vector: Vec3 } | { kind: 'scale'; scale: number }
  | { kind: 'rotate'; axis: Axis; angle: number } | { kind: 'mirror'; axis: Axis }
type PointSetOp =
  | { op: 'define'; name: string; target: PointTarget }
  | { op: 'copy'; source: string; name: string }
  | { op: 'transform'; source: string; name: string; transforms: Transform[] }
  | { op: 'combine'; source: string; other: string; name: string }
  | { op: 'filter'; source: string; formula: Formula; name: string }
  | { op: 'sort'; source: string; axis: Axis | 'index'; name: string }
  | { op: 'shuffle'; source: string; seed: bigint; name: string }
  | { op: 'query_segment'; source: string; start: Vec3; end: Vec3; radius: number; storage: string; path: string }
  | { op: 'list' }
  | { op: 'inspect'; name: string }
  | { op: 'delete'; name: string }
type GroupOp =
  | { op: 'list' | 'clear_all' }
  | { op: 'status' | 'morphStart' | 'morphReset' | 'morphInspect'; name: string }
  | { op: 'create' | 'reset'; name: string; pivot: Vec3 }
  | { op: 'append'; name: string; figures: Figure[] }
  | { op: 'program'; name: string; replace: boolean; actions: Action[] }
  | { op: 'morphConfigure'; name: string; morph: MorphOptions }
type ProgramOp = { op: 'list' } | { op: 'delete' | 'inspect'; name: string }
  | { op: 'define'; name: string; template: ProgramTemplate }
export type CameraShot = { position: Vec3; target: Vec3; fov: number; smooth: number }
type ActionMode = 'standard' | 'instanced' | 'synced' | 'gpu'
export type LocalCommand =
  | ({ kind: 'pointset' } & PointSetOp)
  | ({ kind: 'group' } & GroupOp)
  | ({ kind: 'program' } & ProgramOp)
  | { kind: 'control'; op: 'start' | 'burst' | 'stop' | 'clear' | 'delete'; mode?: ActionMode; target: 'emitter' | 'group' | 'template'; name: string; replacement?: EmitterCommand['replacement'] }
  | { kind: 'template'; op: 'define'; name: string; template: ProgramTemplate; emitter?: string; bodyOffset?: number }
  | { kind: 'template'; op: 'list' | 'inspect' | 'delete'; name?: string }
  | { kind: 'use'; template: string; name: string; args: Record<string, string>; overrides: string; overridesOffset?: number }
  | { kind: 'emitterControl'; op: 'list' | 'inspect' | 'edit'; name?: string; overrides?: string; overridesOffset?: number }
  | { kind: 'particleOperation'; operation: ParticleOperation }
  | { kind: 'camera'; shot?: CameraShot }
  | { kind: 'textureReload' | 'help' }
  | ({ kind: 'field' } & FieldOp)
  | { kind: 'runtime'; runtime: Runtime }

export type LocalOperation = LocalCommand & { offset: number; dryrun: boolean }

export const localVerbs = ['pointset', 'group', 'program', 'start', 'burst', 'stop', 'clear', 'delete', 'template', 'use', 'field'] as const
export type LocalVerb = typeof localVerbs[number]
const axes = ['x', 'y', 'z'] as const

export function parseLocal(input: CommandInput, verb: LocalVerb, warnings: Set<string>,
  templateParameters?: ReadonlyMap<string, ProgramTemplate['parameters']>): LocalOperation {
  const offset = input.last
  let command: LocalCommand
  switch (verb) {
    case 'pointset': command = { kind: verb, ...readPointSet(input, warnings) }; break
    case 'group': command = { kind: verb, ...readGroup(input, warnings) }; break
    case 'program': command = { kind: verb, ...readProgram(input) }; break
    case 'template': command = readTemplate(input, warnings); break
    case 'field': command = { kind: verb, ...readField(input) }; break
    case 'use': {
      const template = input.name('template')
      input.expect('as')
      const name = input.name()
      const args = readParams(input, 'arg')
      const overridesOffset = input.documentOffset + input.skip()
      const overrides = input.source.slice(input.cursor)
      if (overrides) annotateEmitterOverrides(input, name, { ...templateParameters?.get(template), ...args })
      input.cursor = input.source.length
      command = { kind: 'use', template, name, args, overrides, overridesOffset }
      break
    }
    default: {
      const target = verb === 'clear' || verb === 'delete'
        ? input.choice(verb === 'clear' ? ['emitter', 'group'] as const : ['emitter', 'group', 'template'] as const)
        : 'emitter'
      const name = verb === 'start' || verb === 'burst' ? input.name('emitter') : pattern(input)
      const modes: ActionMode[] = ['standard', 'instanced', 'synced']
      if (verb === 'burst') modes.push('gpu')
      if (verb === 'start' || verb === 'burst') input.suggest(modes)
      const mode = verb === 'start' || verb === 'burst' ? readEmitterMode(input, modes) : undefined
      const replacement = verb === 'start' && mode === 'instanced' ? readEmitterReplacement(input) : undefined
      command = { kind: 'control', op: verb, target, name, mode, replacement }
    }
  }
  return { ...command, offset, dryrun: input.finish(command.kind !== 'pointset' || command.op !== 'query_segment') }
}

export function parseEmitterControl(input: CommandInput): LocalOperation {
  const op = input.choice(emitterControls)
  const offset = input.last
  if (op === 'apply' || op === 'remove_selected' || op === 'motion' || op === 'impulse') {
    const operation = readParticleOperation(input, op)
    return { kind: 'particleOperation', operation, offset, dryrun: input.finish(op !== 'impulse') }
  }
  const name = op === 'list' ? undefined : input.name('emitter')
  const overridesOffset = op === 'edit' ? input.documentOffset + input.skip() : undefined
  const overrides = op === 'edit' ? input.source.slice(input.cursor) : undefined
  if (op === 'edit' && name) annotateEmitterOverrides(input, name, {})
  if (op === 'edit') input.cursor = input.source.length
  return { kind: 'emitterControl', op, offset, name, overrides, overridesOffset, dryrun: input.finish() }
}

export const emitterControls = ['list', 'inspect', 'edit', 'apply', 'remove_selected', 'motion', 'impulse'] as const

export function parseCamera(input: CommandInput): LocalOperation {
  const op = input.choice(['pos', 'look', 'stop'])
  const offset = input.last
  if (op === 'stop') return { kind: 'camera', offset, dryrun: input.finish() }
  const position = input.position()
  let target: Vec3
  if (op === 'look') target = input.position()
  else {
    const yaw = input.number('yaw', -180, 180) * Math.PI / 180
    const pitch = input.number('pitch', -90, 90) * Math.PI / 180
    target = [position[0] - Math.sin(yaw) * Math.cos(pitch), position[1] - Math.sin(pitch), position[2] + Math.cos(yaw) * Math.cos(pitch)]
  }
  if (target.every((value, axis) => value === position[axis])) input.fail('issue.geometry', { token: 'camera' }, offset)
  const fov = input.done ? 70 : input.number('fov', 1, 179)
  const smooth = input.done ? 12 : input.number('smooth', 0, 60)
  return { kind: 'camera', offset, dryrun: input.finish(), shot: { position, target, fov, smooth } }
}

export function parseRuntime(input: CommandInput): LocalOperation {
  const offset = input.skip()
  const runtime = readRuntime(input)
  return { kind: 'runtime', runtime, offset, dryrun: input.finish() }
}

function readPointSet(input: CommandInput, warnings: Set<string>): PointSetOp {
  const op = input.choice(['define', 'copy', 'transform', 'combine', 'filter', 'sort', 'shuffle', 'query_segment', 'list', 'inspect', 'delete'] as const)
  if (op === 'list') return { op }
  if (op === 'delete') return { op, name: pattern(input) }
  const source = input.name(op === 'define' ? undefined : 'pointset')
  const into = () => {
    if (!input.take('into')) input.expect('as')
    return input.name()
  }
  switch (op) {
    case 'define': {
      const target = readPointTarget(input, false)
      if (target.kind === 'text') warnings.add('warning.textFont')
      return { op, name: source, target }
    }
    case 'inspect': return { op, name: source }
    case 'copy': return { op, source, name: into() }
    case 'transform': {
      const transforms: Transform[] = []
      while (!input.done && !['into', 'as'].includes(input.peek())) {
        const kind = input.choice(['translate', 'rotate', 'scale', 'mirror'] as const)
        if (kind === 'translate') transforms.push({ kind, vector: input.vector('translate') })
        else if (kind === 'scale') transforms.push({ kind, scale: input.number('scale') })
        else if (kind === 'mirror') transforms.push({ kind, axis: input.choice(axes) })
        else transforms.push({ kind, axis: input.choice(axes), angle: input.number('arg.angle') * Math.PI / 180 })
      }
      if (!transforms.length) input.want('translate | rotate | scale | mirror')
      return { op, source, transforms, name: into() }
    }
    case 'combine':
      input.choice(['merge', 'sequence'])
      return { op, source, other: input.name('pointset'), name: into() }
    case 'filter': return { op, source, formula: readFormula(input, 'arg.formula', new Set(['x', 'y', 'z', 'i', 'n', 'u'])), name: into() }
    case 'sort': return { op, source, axis: input.choice([...axes, 'index'] as const), name: into() }
    case 'query_segment': {
      const start = input.vector('arg.position')
      const end = input.vector('arg.position')
      input.expect('radius')
      const radius = input.number('radius', 0)
      input.expect('into')
      input.expect('storage')
      const storageId = input.value('arg.storage')
      if (!/^(?:[a-z0-9_.-]*:)?[a-z0-9/._-]+$/.test(storageId)) input.fail('issue.expected', { label: 'arg.storage' })
      const storage = storageId.includes(':') ? storageId.replace(/^:/, 'minecraft:') : 'minecraft:' + storageId
      const path = input.value('arg.path')
      if (!/^[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*$/.test(path)) input.fail('issue.expected', { label: 'arg.path' })
      return { op, source, start, end, radius, storage, path }
    }
    case 'shuffle': {
      const raw = input.take('seed') ? input.value('seed', 'number') : '0'
      if (!/^[+-]?\d{1,19}$/.test(raw)) input.fail('issue.number', { label: 'seed' })
      const seed = BigInt(raw)
      if (seed < -9223372036854775808n || seed > 9223372036854775807n) input.fail('issue.number', { label: 'seed' })
      return { op, source, seed, name: into() }
    }
  }
}

function readGroup(input: CommandInput, warnings: Set<string>): GroupOp {
  if (input.take('list')) return { op: 'list' }
  if (input.take('clear_all')) return { op: 'clear_all' }
  const name = input.name('group')
  const op = input.choice(['status', 'create', 'reset', 'append', 'program', 'morph'] as const)
  switch (op) {
    case 'status': return { name, op }
    case 'create':
    case 'reset': input.expect('at'); return { name, op, pivot: input.position() }
    case 'append': return { name, op, figures: readFigures(input, 'append', warnings) }
    case 'program': {
      const replace = input.take('replace')
      if (!replace) input.take('append')
      const actions = readActions(input)
      if (!actions.length) input.want('then')
      return { name, op, replace, actions }
    }
    case 'morph': {
      const operation = input.choice(['configure', 'start', 'inspect', 'reset'] as const)
      if (operation === 'configure') {
        const morph = readMorph(input)
        if (morph.target.kind === 'text') warnings.add('warning.textFont')
        return { name, op: 'morphConfigure', morph }
      }
      return { name, op: operation === 'start' ? 'morphStart' : operation === 'reset' ? 'morphReset' : 'morphInspect' }
    }
  }
}

function readProgram(input: CommandInput): ProgramOp {
  const op = input.choice(['define', 'list', 'inspect', 'delete'] as const)
  if (op === 'list') return { op }
  if (op === 'delete') return { op, name: pattern(input) }
  const name = input.name(op === 'inspect' ? 'program' : undefined)
  if (op === 'inspect') return { op, name }
  const parameters = Object.create(null) as Record<string, string>
  if (input.take('with')) {
    do {
      const key = input.name()
      if (Object.hasOwn(parameters, key)) input.fail('issue.duplicate', { label: key })
      if (Object.keys(parameters).length >= MAX_TEMPLATE_PARAMETERS) input.fail('issue.programLimit')
      parameters[key] = input.value('arg.scalar')
    } while (!input.done && input.peek() !== 'then')
  }
  const from = input.skip()
  const before = input.substitutions
  input.substitutions = parameters
  let body: string
  try {
    if (!readActions(input).length) input.want('then')
    body = input.source.slice(from, input.skip())
  } finally { input.substitutions = before }
  return { op, name, template: { parameters, body } }
}

function readTemplate(input: CommandInput, warnings: Set<string>): LocalCommand {
  if (input.take('list')) return { kind: 'template', op: 'list' }
  if (input.take('inspect')) return { kind: 'template', op: 'inspect', name: input.name('template') }
  if (input.take('delete')) return { kind: 'template', op: 'delete', name: pattern(input) }
  const name = input.name()
  if (input.take('from')) {
    input.expect('emitter')
    return { kind: 'template', op: 'define', name, emitter: input.name('emitter'), template: { parameters: {}, body: '' } }
  }
  const parameters = readParams(input, 'param')
  const from = input.skip()
  const body = input.source.slice(from).replace(/(?:^|\s+)dryrun\s*$/, '')
  const end = from + body.length
  const declaration = input.fork(parameters, end)
  try {
    parseEmitter(declaration, warnings, undefined, name)
  } finally {
    input.spans.push(...declaration.spans)
    input.formulas.push(...declaration.formulas)
  }
  input.cursor = end
  return { kind: 'template', op: 'define', name, template: { parameters, body }, bodyOffset: input.documentOffset + from }
}

function readParams(input: CommandInput, keyword: string) {
  const parameters = Object.create(null) as Record<string, string>
  while (input.take(keyword)) {
    const key = input.name()
    if (Object.hasOwn(parameters, key)) input.fail('issue.duplicate', { label: key })
    if (Object.keys(parameters).length >= MAX_TEMPLATE_PARAMETERS) input.fail('issue.programLimit')
    parameters[key] = input.value('arg.scalar')
  }
  return parameters
}

function pattern(input: CommandInput) {
  const value = input.value('arg.name')
  if (!/^[A-Za-z0-9_.:*?-]{1,64}$/.test(value)) input.fail('issue.name')
  return value
}
