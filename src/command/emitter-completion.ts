import type { ProgramTemplate } from './draw.ts'
import { parseEmitter, type EmitterCommand, type ParticleOperation } from './emitter.ts'
import type { FormulaInspection } from './formula.ts'
import { CommandInput, CommandIssue } from './input.ts'
import { parseSingle, splitCommands, type Command } from './parse.ts'

type Context = NonNullable<FormulaInspection['completion']>
type Template = { template: ProgramTemplate; base?: EmitterCommand }
type EmitterUse = Extract<Command, { kind: 'use' }>

const dialogTargets = /^\s*\/?pdraw\s+particle\s+(?:use\b|emitter\s+(?:edit|apply|motion|remove_selected)\b)/
const declarations = /^\s*\/?pdraw\s+particle\s+(?:emitter|compose|template|use|delete)\b/
const cache = new WeakMap<FormulaInspection, { source: string; context?: Context }>()

export function inheritedEmitterCompletion(source: string, target: FormulaInspection, context?: Context): Context | undefined {
  const cached = cache.get(target)
  if (cached?.source === source) return cached.context
  const resolved = resolve(source, target, context)
  cache.set(target, { source, context: resolved })
  return resolved
}

function resolve(source: string, target: FormulaInspection, context?: Context) {
  const chunks = splitCommands(source)
  const index = chunks.findLastIndex(chunk => chunk.start <= target.from)
  const chunk = chunks[index]
  if (!chunk || !dialogTargets.test(chunk.source)) return context
  const command = parseSingle(chunk.source).command
  if (!command) return context
  const emitters = new Map<string, EmitterCommand>()
  const templates = new Map<string, Template>()
  for (const previous of chunks.slice(0, index)) {
    if (!declarations.test(previous.source)) continue
    const { command: entry } = parseSingle(previous.source)
    if (!entry || entry.dryrun) continue
    if (entry.kind === 'emitter') emitters.set(entry.name, entry)
    else if (entry.kind === 'compose') {
      for (const emitter of entry.emitters) if (!emitter.dryrun) emitters.set(emitter.name, emitter)
    } else if (entry.kind === 'template' && entry.op === 'define') {
      const base = entry.emitter ? emitters.get(entry.emitter) : undefined
      if (!entry.emitter || base) templates.set(entry.name, { template: entry.template, base })
    } else if (entry.kind === 'template' && entry.op === 'delete') {
      remove(templates, entry.name)
    } else if (entry.kind === 'control' && entry.op === 'delete') {
      if (entry.target === 'template') remove(templates, entry.name)
      if (entry.target === 'emitter') remove(emitters, entry.name)
    } else if (entry.kind === 'use') {
      const use = resolveUse(entry, templates)
      if (use?.base) install(entry.name, new CommandInput(entry.overrides, use.parameters), use.base)
    } else if (entry.kind === 'emitterControl' && entry.op === 'edit' && entry.name) {
      const base = emitters.get(entry.name)
      if (base) install(entry.name, new CommandInput(entry.overrides ?? ''), base)
    }
  }
  if (command.kind === 'particleOperation') return operationContext(command.operation, emitters, context)

  const use = command.kind === 'use' ? resolveUse(command, templates) : undefined
  const base = command.kind === 'use' ? use?.base :
    command.kind === 'emitterControl' && command.name ? emitters.get(command.name) : undefined
  if (!base || !(command.kind === 'use' || command.kind === 'emitterControl') || !command.overrides) return context
  const input = new CommandInput(command.overrides, use?.parameters)
  readEmitter(input, base.name, base)
  const offset = target.from - chunk.start - (chunk.source.length - command.overrides.length)
  const resolved = input.formulas.find(formula => formula.from === offset)?.completion
  return resolved ? withPhasedInputs(resolved, [base], phasedNames(base)) : context

  function install(name: string, input: CommandInput, base: EmitterCommand) {
    const emitter = readEmitter(input, name, base)
    if (emitter && !emitter.dryrun) emitters.set(name, emitter)
  }
}

function readEmitter(input: CommandInput, name: string, base?: EmitterCommand) {
  try {
    return parseEmitter(input, new Set(), base, name)
  } catch (error) {
    if (!(error instanceof CommandIssue)) throw error
    return undefined
  }
}

function resolveUse(command: EmitterUse, templates: ReadonlyMap<string, Template>) {
  const entry = templates.get(command.template)
  if (!entry || Object.keys(command.args).some(name => !Object.hasOwn(entry.template.parameters, name))) return
  const parameters = { ...entry.template.parameters, ...command.args }
  const base = entry.base ?? readEmitter(new CommandInput(entry.template.body, parameters), command.name)
  return { parameters, base }
}

function remove(entries: Map<string, unknown>, name?: string) {
  if (!name) return
  if (!/[?*]/.test(name)) {
    entries.delete(name)
    return
  }
  const pattern = new RegExp('^' + name.replaceAll('.', '\\.').replaceAll('*', '.*').replaceAll('?', '.') + '$')
  for (const key of entries.keys()) if (pattern.test(key)) entries.delete(key)
}

function operationContext(operation: ParticleOperation, emitters: ReadonlyMap<string, EmitterCommand>, context?: Context) {
  if (!context) return
  const emitter = emitters.get(operation.name)
  const matching = operation.group ? [...emitters.values()].filter(entry => entry.groups.has(operation.name)) : emitter ? [emitter] : []
  if (!matching.length) return context
  const scopes = matching.map(entry => new Set([...entry.variables.keys(), ...entry.lets.keys(), ...entry.state.keys(), ...phasedNames(entry)]))
  const shared = [...scopes[0]].filter(name => scopes.every(scope => scope.has(name)))
  return withPhasedInputs(context, matching, shared)
}

function phasedNames(entry: EmitterCommand) {
  return entry.phased ? [...entry.phased.init.lets.keys(), ...entry.phased.state.keys()] : []
}

function withPhasedInputs(context: Context, emitters: EmitterCommand[], names: readonly string[]): Context {
  const particleScope = context.names.includes('sample')
  const phased = particleScope && emitters.every(entry => entry.phased)
  return { ...context, names: [...context.names, ...(particleScope ? names : []), ...(phased ? ['time'] : [])],
    hintContext: phased ? 'phased' : context.hintContext }
}
