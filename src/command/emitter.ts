import { readLook, type Look } from './appearance.ts'
import { readFormula, type Formula } from './formula.ts'
import { MAX_PARTICLES, type CommandInput, type Vec3 } from './input.ts'

export type Sample =
  | { kind: 'count'; count: number }
  | { kind: 'range'; count: number; from: number; step: number }
  | { kind: 'grid'; count: number; from: Vec3; step: number; cells: Vec3 }
  | { kind: 'text'; count: number; text: string; height: number }
  | { kind: 'curve'; count: number; formula: Formula; duration: number; live: boolean; gap?: number }

export interface EmitterCommand {
  kind: 'emitter'; name: string; origin: Vec3; sample: Sample; look: Look; dryrun: boolean
  life: number; rate: number; interval: number; maximum: number; from: number; until: number
  action?: 'start' | 'burst'; mode: string; follow: boolean; strand: number; edgePairs: boolean
  lets: Map<string, Formula>; variables: Map<string, number>; updates: Map<string, Formula>
  birth: Map<string, Formula>; motion: Map<string, Formula>; orbit?: Formula; filter?: Formula; kill?: Formula
}

const sections = ['at', 'sample', 'let', 'update', 'spawn', 'move', 'both', 'filter', 'kill', 'orbit', 'look',
  'life', 'rate', 'interval', 'max', 'window', 'spacing', 'sim_range', 'follow', 'collide', 'subemit', 'with',
  'strand', 'start', 'burst'] as const
const outputs = /^(?:(?:pos|velocity|acceleration)(?:\.[xyz])?|color(?:\.[rgba])?|scale|glow|light)$/
const aliases: Record<string, string> = {
  position: 'pos', x: 'pos.x', y: 'pos.y', z: 'pos.z', px: 'pos.x', py: 'pos.y', pz: 'pos.z',
  vx: 'velocity.x', vy: 'velocity.y', vz: 'velocity.z', ax: 'acceleration.x', ay: 'acceleration.y', az: 'acceleration.z',
  r: 'color.r', g: 'color.g', b: 'color.b', a: 'color.a',
}

export function parseEmitter(input: CommandInput, warnings: Set<string>): EmitterCommand {
  const name = input.name()
  const command: EmitterCommand = {
    kind: 'emitter', name, origin: [0, 0, 0], sample: { kind: 'count', count: 1 }, look: {}, dryrun: false,
    life: 80, rate: 8, interval: 1, maximum: 4096, from: 0, until: Infinity, mode: 'standard',
    follow: false, strand: 0, edgePairs: false,
    lets: new Map(), variables: new Map(), updates: new Map(), birth: new Map(), motion: new Map(),
  }
  const seen = new Set<string>()
  const once = (key: string) => {
    if (seen.has(key)) input.fail('issue.duplicate', { label: key })
    seen.add(key)
  }
  while (!input.done && input.peek() !== 'dryrun') {
    const field = input.choice(sections)
    if (!['let', 'update', 'spawn', 'move', 'both', 'with'].includes(field)) once(field)
    const offset = input.last
    switch (field) {
      case 'at': {
        if (input.peek() === 'emitter' || input.peek().startsWith('@')) input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        command.origin = input.position()
        if (input.take('offset')) {
          const offset = input.vector('offset')
          command.origin = command.origin.map((v, i) => v + offset[i]) as Vec3
        }
        break
      }
      case 'sample': command.sample = readSample(input, warnings); break
      case 'let': {
        const key = input.name()
        once(key)
        command.lets.set(key, readFormula(input))
        break
      }
      case 'update': {
        do {
          input.expect('set')
          const key = input.name()
          once('update ' + key)
          command.updates.set(key, readFormula(input))
        } while (input.peek() === 'set')
        break
      }
      case 'spawn':
      case 'move':
      case 'both':
        if (input.peek() !== 'set') setOutput(field, field === 'move' ? 'velocity' : 'pos')
        while (input.take('set')) setOutput(field, input.value('arg.output'))
        break
      case 'filter':
      case 'kill':
      case 'orbit': command[field] = readFormula(input); break
      case 'look': command.look = readLook(input, warnings, 'emitter'); break
      case 'life':
        command.life = input.integer('life', -1, 1000000)
        if (command.life === 0) input.fail('issue.option', { label: field })
        break
      case 'rate': command.rate = input.take('all') ? -1 : input.integer(field, 1, 65536); break
      case 'max': command.maximum = input.take('all') ? -1 : input.integer(field, 1, 1000000); break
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
        input.number(field, 0, 1000000)
        if (input.take('preserve')) input.flag()
        warnings.add('warning.worldLook')
        break
      case 'follow': command.follow = input.choice(['true', 'false'], 'value') === 'true'; break
      case 'collide':
        if (input.choice(['none', 'solid', 'liquid', 'both', 'entity', 'all']) !== 'none') {
          input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        }
        break
      case 'subemit':
        if (!input.take('off')) input.fail('issue.worldCommand', { token: field }, offset, 'unsupported')
        break
      case 'with':
        if (input.take('variable')) {
          const key = input.name()
          once(key)
          command.variables.set(key, input.number(key))
        } else input.fail('issue.worldCommand', { token: 'with ' + input.peek() }, offset, 'unsupported')
        break
      case 'strand':
        command.strand = input.take('all') ? -1 : input.integer(field, 0, MAX_PARTICLES)
        command.edgePairs = input.take('edge_pairs')
        break
      case 'start':
      case 'burst': {
        command.action = field
        const modes = ['standard', 'instanced', 'synced', ...(field === 'burst' ? ['gpu'] : [])]
        if (modes.includes(input.peek())) command.mode = input.choice(modes)
        command.dryrun = input.finish()
        break
      }
    }
  }
  for (const key of command.updates.keys()) if (!command.variables.has(key)) input.fail('issue.variable', { token: key })
  const { sample: { count } } = command
  command.rate = command.rate === -1 ? count : command.rate
  command.maximum = command.maximum === -1 ? count : command.maximum
  command.strand = command.strand === -1 ? count : command.strand
  if (command.strand && (command.strand < 2 || count % command.strand || command.edgePairs && (command.strand < 4 || command.strand % 2))) {
    input.fail('issue.option', { label: 'strand' })
  }
  command.dryrun ||= input.finish()
  return command

  function setOutput(phase: 'spawn' | 'move' | 'both', raw: string) {
    const field = Object.hasOwn(aliases, raw) ? aliases[raw] : raw.replace(/^position\./, 'pos.')
    if (!outputs.test(field)) input.fail('issue.output', { token: raw })
    const formula = readFormula(input)
    const phases = phase === 'spawn' ? [command.birth] : phase === 'move' ? [command.motion] : [command.birth, command.motion]
    for (const set of phases) {
      if ([...set.keys()].some(key => key === field || key.startsWith(field + '.') || field.startsWith(key + '.'))) {
        input.fail('issue.duplicate', { label: field })
      }
      set.set(field, formula)
    }
  }
}

function readSample(input: CommandInput, warnings: Set<string>): Sample {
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
      const count = input.take('count') ? input.integer('count', 1, MAX_PARTICLES) : 1024
      const height = input.take('height') ? input.number('height', Number.MIN_VALUE) : 2
      warnings.add('warning.textFont')
      return { kind, count, text, height }
    }
    case 'curve': {
      const formula = readFormula(input, 'arg.formula', new Set(['u', 't']))
      let count = 128
      let gap: number | undefined
      if (input.take('count')) count = input.integer('count', 1, MAX_PARTICLES)
      else if (input.take('adaptive')) {
        input.expect('max_gap')
        gap = input.number('max_gap', Number.MIN_VALUE)
        count = input.take('limit') ? input.integer('limit', 2, MAX_PARTICLES) : 1600
      }
      const live = input.take('live')
      const duration = input.take('duration') ? input.integer('duration', 1, 1000000) : 80
      return { kind, count, formula, duration, live, gap }
    }
    default: return input.fail('issue.worldCommand', { token: kind }, offset, 'unsupported')
  }
}
