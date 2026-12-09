import { resourceId } from '../assets/texture-reference.ts'
import { readCoverage, type Coverage } from './coverage.ts'
import { MAX_POINTSET_POINTS, type CommandInput, type Vec3 } from './input.ts'

export type NumberParam = { value?: number; min?: number; max?: number; required: boolean }
export type Definition = { emitter: string; params: Map<string, NumberParam>; depends: string[] }
export type Instantiate = {
  op: 'instantiate'; definition: string; name: string; pointset?: string; memberKey: string; anchor?: Vec3
  bind: 'none' | 'per_member' | 'merged'; mode: 'standard' | 'instanced' | 'synced'; sample: 'recipe' | 'point'
  parameters: Map<string, number>; tags: Set<string>; limit: number
}
export type Runtime =
  | { op: 'coverage'; request: Coverage }
  | { op: 'definitions' }
  | { op: 'save'; name: string; definition: Definition }
  | { op: 'inspectDefinition' | 'deleteDefinition'; name: string }
  | Instantiate
  | { op: 'list'; tag?: string; limit: number }
  | { op: 'inspect' | 'stop' | 'remove'; name: string }
  | { op: 'rename'; name: string; as: string }
  | { op: 'members'; name: string; pattern?: string }

export function readRuntime(input: CommandInput): Runtime {
  if (input.take('sample')) return { op: 'coverage', request: readCoverage(input) }
  if (input.take('definition')) return definition(input)
  if (input.take('instantiate')) return instance(input)
  if (input.take('instance')) return instanceControl(input)
  return input.fail('issue.worldCommand', { token: 'runtime ' + input.peek() }, input.cursor, 'unsupported')
}

function id(input: CommandInput) {
  const value = input.value('arg.name')
  const qualified = resourceId(value.includes(':') ? value : 'particledrawing:' + value)
  if (!qualified) return input.fail('issue.name')
  return qualified
}

function definition(input: CommandInput): Runtime {
  const op = input.choice(['list', 'inspect', 'delete', 'save', 'reload'] as const)
  if (op === 'list') return { op: 'definitions' }
  if (op === 'reload') return input.fail('issue.worldCommand', { token: 'runtime definition reload' }, input.last, 'unsupported')
  const name = id(input)
  if (op === 'inspect') return { op: 'inspectDefinition', name }
  if (op === 'delete') return { op: 'deleteDefinition', name }
  const params = new Map<string, NumberParam>()
  const depends: string[] = []
  while (!input.done) {
    if (input.take('depends')) depends.push(id(input))
    else if (input.take('param')) {
      const name = input.name()
      if (params.has(name)) input.fail('issue.duplicate', { label: name })
      input.expect('number')
      const spec: NumberParam = { required: false }
      while (!input.done) {
        if (input.take('default')) spec.value = input.number(name)
        else if (input.take('min')) spec.min = input.number(name)
        else if (input.take('max')) spec.max = input.number(name)
        else if (input.take('required')) spec.required = true
        else break
      }
      if ((spec.min ?? -Infinity) > (spec.max ?? Infinity) || spec.value !== undefined && !validNumber(spec, spec.value)) {
        input.fail('issue.option', { label: name })
      }
      params.set(name, spec)
    } else break
  }
  input.expect('from')
  input.expect('emitter')
  return { op: 'save', name, definition: { emitter: input.name('emitter'), params, depends } }
}

function instance(input: CommandInput): Instantiate {
  const definition = id(input)
  input.expect('as')
  const name = input.name()
  const result: Instantiate = { op: 'instantiate', definition, name, memberKey: '{index}', bind: 'none', mode: 'standard',
    sample: 'recipe', parameters: new Map(), tags: new Set(), limit: 1024 }
  while (!input.done && input.peek() !== 'dryrun') {
    const key = input.choice(['at', 'bind', 'mode', 'sample', 'param', 'from', 'tag', 'bind_limit', 'owner', 'visibility', 'unit', 'policy', 'priority', 'lod'] as const)
    const world = () => input.fail('issue.worldCommand', { token: 'runtime instantiate ' + key }, input.last, 'unsupported')
    if (key === 'at') result.anchor = input.position()
    else if (key === 'bind') result.bind = input.choice(['none', 'per_member', 'merged'] as const)
    else if (key === 'mode') result.mode = input.choice(['standard', 'instanced', 'synced'] as const)
    else if (key === 'sample') {
      const sample = input.choice(['recipe', 'point', 'surface'] as const)
      if (sample === 'surface') return world()
      result.sample = sample
    } else if (key === 'from') {
      if (!input.take('pointset')) return world()
      result.pointset = input.name('pointset')
      if (input.take('key')) result.memberKey = input.value('key')
    } else if (key === 'param') {
      const name = input.name()
      result.parameters.set(name, input.number(name))
    } else if (key === 'tag') result.tags.add(input.name())
    else if (key === 'bind_limit') result.limit = input.integer('bind_limit', 1, MAX_POINTSET_POINTS)
    else if (key === 'priority') input.integer('priority', -1024, 1024)
    else if (key === 'policy') input.choice(['retain', 'stop', 'remove', 'restart'] as const)
    else if (key === 'visibility') input.choice(['all', 'dimension'] as const)
    else if (key === 'unit') input.expect('element')
    else return world()
  }
  if (result.bind === 'merged' && result.sample === 'recipe') input.fail('issue.option', { label: 'bind merged' })
  return result
}

function instanceControl(input: CommandInput): Runtime {
  const op = input.choice(['list', 'inspect', 'rename', 'stop', 'remove', 'members'] as const)
  if (op === 'list') {
    const tag = input.take('tag') ? input.name() : undefined
    const limit = input.take('limit') ? input.integer('limit', 1, MAX_POINTSET_POINTS) : 20
    return { op, tag, limit }
  }
  const name = input.name()
  if (op === 'rename') return { op, name, as: input.name() }
  if (op === 'members') return { op, name, pattern: input.done ? undefined : input.value('arg.name') }
  return { op, name }
}

export function validNumber(spec: NumberParam, value: number) {
  return value >= (spec.min ?? -Infinity) && value <= (spec.max ?? Infinity)
}
