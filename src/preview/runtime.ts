import type { EmitterCommand } from '../command/emitter.ts'
import { CommandIssue, MAX_PARTICLES, type MessageArgs, type Vec3 } from '../command/input.ts'
import type { PointCloud, PointResolver } from '../command/morph.ts'
import { validNumber, type Definition, type Instantiate, type Runtime } from '../command/runtime.ts'

const origin: Vec3 = [0, 0, 0]
type Source = { command: EmitterCommand; resolve?: PointResolver }
type Member = { key: string; position: Vec3 }
type Instance = { members: Member[]; sources: Source[]; tags: Set<string>; stopped: boolean }
type Environment = { emitter: (name: string) => EmitterCommand; points: (name: string) => PointCloud;
  notify: (key: string, args?: MessageArgs) => void }

export class LocalRuntime {
  private definitions = new Map<string, Definition>()
  private instances = new Map<string, Instance>()
  private environment: Environment

  constructor(environment: Environment) { this.environment = environment }

  apply(operation: Exclude<Runtime, { op: 'coverage' }>, dryrun: boolean) {
    const { op } = operation
    if (op === 'definitions') { this.names([...this.definitions.keys()]); return }
    if (op === 'list') {
      const names = [...this.instances].filter(([, instance]) => !operation.tag || instance.tags.has(operation.tag)).map(([name]) => name)
      this.names(names.slice(0, operation.limit))
      return
    }
    const { name } = operation
    if (op === 'save') {
      const draft = operation.definition
      this.environment.emitter(draft.emitter)
      const pending = [...draft.depends], checked = new Set<string>()
      while (pending.length) {
        const id = pending.pop()!
        if (id === name) throw new CommandIssue('issue.option', 0, { label: id })
        if (checked.has(id)) continue
        checked.add(id)
        pending.push(...lookup(this.definitions, id).depends)
      }
      if (!dryrun) this.definitions.set(name, draft)
    } else if (op === 'inspectDefinition' || op === 'deleteDefinition') {
      lookup(this.definitions, name)
      if (op === 'deleteDefinition') {
        if ([...this.definitions.values()].some(definition => definition.depends.includes(name))) {
          throw new CommandIssue('issue.option', 0, { label: name })
        }
        if (!dryrun) this.definitions.delete(name)
      }
    } else if (op === 'instantiate') {
      if (this.instances.has(name)) throw new CommandIssue('issue.localExists', 0, { name })
      const instance = this.instantiate(operation)
      if (!dryrun) this.instances.set(name, instance)
      this.environment.notify('notice.runtimeInstance', { name, count: instance.members.length })
      return
    } else {
      const instance = lookup(this.instances, name)
      if (op === 'members') {
        const pattern = operation.pattern && matcher(operation.pattern)
        this.names(instance.members.map(member => member.key).filter(key => !pattern || pattern.test(key)))
        return
      }
      if (op === 'inspect') { this.environment.notify('notice.runtimeInstance', { name, count: instance.members.length }); return }
      if (op === 'rename') {
        if (this.instances.has(operation.as)) throw new CommandIssue('issue.localExists', 0, { name: operation.as })
        if (!dryrun) { this.instances.delete(name); this.instances.set(operation.as, instance) }
      } else if (op === 'stop' && !dryrun) instance.stopped = true
      else if (op === 'remove' && !dryrun) this.instances.delete(name)
    }
    this.environment.notify('notice.named', { name })
  }

  *sources() {
    for (const instance of this.instances.values()) for (const source of instance.sources) {
      yield instance.stopped ? { ...source, command: { ...source.command, until: Math.min(source.command.until, 1) } } : source
    }
  }

  private names(names: string[]) {
    this.environment.notify(names.length ? 'notice.list' : 'notice.emptyList', { names: names.join(', ') })
  }

  private instantiate(spec: Instantiate): Instance {
    const definition = lookup(this.definitions, spec.definition)
    const recipe = this.environment.emitter(definition.emitter)
    const variables = new Map(recipe.variables)
    for (const [name, params] of definition.params) {
      const value = spec.parameters.get(name) ?? params.value
      if (value === undefined && params.required || value !== undefined && !validNumber(params, value)) {
        throw new CommandIssue('issue.option', 0, { label: name })
      }
      if (value !== undefined) variables.set(name, value)
    }
    for (const [name, value] of spec.parameters) {
      if (definition.params.size && !definition.params.has(name)) throw new CommandIssue('issue.option', 0, { label: name })
      variables.set(name, value)
    }
    const sources: Source[] = []
    const members = spec.pointset ? this.environment.points(spec.pointset).map((position, i) => ({ position, key: memberKey(spec.memberKey, position, i) }))
      : [{ position: origin, key: 'owner' }]
    if (!members.length || new Set(members.map(member => member.key)).size !== members.length) {
      throw new CommandIssue('issue.option', 0, { label: 'members' })
    }
    const base: EmitterCommand = { ...recipe, origin, parent: undefined, action: 'start', mode: spec.mode, variables }
    if (spec.bind === 'merged') {
      const seeds: PointCloud = members.map(() => origin)
      seeds.metadata = members.map(() => ({ u: 0 }))
      const target = { kind: 'pointset', name: spec.name } as const
      sources.push({ command: { ...base, origin: spec.anchor ?? origin, sample: { kind: 'asset', target, count: seeds.length } },
        resolve: () => seeds })
    } else if (spec.bind === 'per_member') {
      const bound = members.slice(0, Math.min(1024, spec.limit))
      if (bound.length) {
        const budget = Math.floor(MAX_PARTICLES / bound.length)
        for (const { position } of bound) {
          const maximum = Math.min(base.maximum < 0 ? budget : base.maximum, budget)
          const rate = Math.min(base.rate < 0 ? maximum : base.rate, maximum)
          sources.push({ command: { ...base, origin: position, maximum, rate,
            sample: spec.sample === 'point' ? { kind: 'count', count: 1 } : base.sample } })
        }
      }
    }
    return { members, sources, tags: spec.tags, stopped: false }
  }
}

function lookup<T>(map: Map<string, T>, name: string) {
  const value = map.get(name)
  if (!value) throw new CommandIssue('issue.localName', 0, { name })
  return value
}

function memberKey(pattern: string, position: Vec3, index: number) {
  const [x, y, z] = position.map(value => Math.round(value * 1000) / 1000)
  const values: Record<string, string | number> = { x, y, z, i: index, index, uuid: index, name: '', type: '' }
  const key = pattern.replace(/\{(\w+)\}/g, (match, name: string) => Object.hasOwn(values, name) ? String(values[name]) : match)
  return /^[a-zA-Z0-9_.:,/@+-]{1,128}$/.test(key) ? key : [x, y, z].join(',')
}

function matcher(pattern: string) {
  return new RegExp('^' + pattern.split(/([*?])/).map(part => part === '*' ? '.*' : part === '?' ? '.' : part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('') + '$')
}
