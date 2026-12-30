import { blockLookWords, glowModes } from './appearance.ts'
import { BlockInput, setOnce } from './block.ts'
import { validateEmitterName, type EmitterCommand } from './emitter.ts'
import type { Formula, FormulaInspection } from './formula.ts'
import { MAX_EMISSION_RATE, MAX_TICK, type CommandInput, type SourceRange, type Vec3 } from './input.ts'

export type Phase = {
  lets: Map<string, Formula>
  writes: Map<string, Formula>
}

export type PhasedEmitter = {
  init: Phase
  state: Map<string, Formula>
  tick: Phase
  frame: Phase
  paint: Phase
}

const phases = ['emit', 'life', 'init', 'state', 'tick', 'frame', 'look'] as const
const visual = ['pos', 'pos.x', 'pos.y', 'pos.z', 'color', 'color.r', 'color.g', 'color.b', 'color.a', 'scale']
const inputs = ['i', 'n', 'u', 't', 'dt', 'age', 'life', 'progress', 'pos', 'initial', 'seed',
  'velocity', 'acceleration', 'color', 'scale', 'glow', 'light', 'sample', 'world', 'field', 'time', 'particle', 'rand01']

export function parsePhasedEmitter(input: CommandInput, warnings: Set<string>, command: EmitterCommand, origin: Vec3): EmitterCommand {
  input.hintContext = 'phased'
  const block = new BlockInput(input)
  const fields = command.fields = new Map<string, SourceRange>()
  const makePhase = (): Phase => ({ lets: new Map(), writes: new Map() })
  const phased: PhasedEmitter = {
    init: makePhase(), state: new Map(), tick: makePhase(), frame: makePhase(), paint: makePhase(),
  }
  Object.assign(command, { phased, origin, mode: 'instanced' })
  block.symbol('{')
  const { init, state } = declaredNames(input.source.slice(input.cursor))
  const stateInputs = new Set([...inputs, ...init])
  const activeInputs = new Set([...stateInputs, ...state])
  const firstFormula = input.formulas.length
  const seen = new Set<string>()
  for (;;) {
    block.breaks()
    if (block.accept('}')) break
    const key = block.choice(phases)
    fields.set(key, input.range(key))
    setOnce(input, seen, key)
    switch (key) {
      case 'emit': {
        const kind = block.choice(['burst', 'stream'])
        if (kind === 'burst') {
          block.expect('count')
          const count = block.integer('count', 1, MAX_EMISSION_RATE)
          Object.assign(command, { sample: { kind: 'count', count }, rate: count, maximum: count, action: kind })
        } else {
          block.expect('rate')
          command.rate = block.integer('rate', 1, MAX_EMISSION_RATE)
          block.expect('max')
          command.maximum = block.integer('max', 1, MAX_TICK)
          command.action = 'start'
        }
        break
      }
      case 'life':
        command.life = block.integer('life', 1, 1_000_000)
        block.expect('ticks')
        break
      case 'init':
        readPhase(phased.init, new Set(inputs), visual, false)
        break
      case 'state':
        readPhase({ lets: new Map(), writes: phased.state }, new Set(activeInputs), [], true)
        break
      case 'tick':
        readPhase(phased.tick, new Set(activeInputs), state, false)
        break
      case 'frame':
        readPhase(phased.frame, new Set(activeInputs), visual, false)
        break
      case 'look':
        readPaint()
        break
    }
    block.endStatement()
  }
  if (!command.action) input.fail('issue.expected', { label: 'emit' })
  annotateCurves(input.formulas.slice(firstFormula), phased, command.life)
  // A frame assignment wins over the matching look default; RGB does not replace alpha.
  for (const output of phased.frame.writes.keys()) phased.paint.writes.delete(output)
  command.dryrun = input.finish()
  return command

  function readPhase(phase: Phase, names: Set<string>, outputs: string[], declarations: boolean) {
    block.symbol('{')
    const seen = new Set<string>()
    for (;;) {
      block.breaks()
      if (block.accept('}')) return
      input.suggest(declarations ? [] : ['let', ...outputs], 'value', undefined, input.skip())
      if (!declarations && block.at('let')) {
        addLet(phase, names)
      } else {
        const key = block.word('arg.output', 'variable')
        if (phase === phased.init || phase === phased.frame) {
          fields.set((phase === phased.init ? 'spawn.' : 'frame.') + key, input.range(key))
        }
        if (declarations) {
          declarationName('state', key)
          if (init.includes(key)) input.fail('issue.duplicate', { label: key })
        } else if (!outputs.includes(key)) input.fail('issue.output', { token: key })
        if (!declarations && outputs === visual && [...seen].some(output => output === key ||
          (key !== 'color.a' && output !== 'color.a' && (key.startsWith(output + '.') || output.startsWith(key + '.'))))) {
          input.fail('issue.duplicate', { label: key })
        }
        setOnce(input, seen, key)
        block.symbol('=')
        phase.writes.set(key, block.formula(names, key))
      }
      block.endStatement()
    }
  }

  function addLet(phase: Phase, names: Set<string>) {
    block.expect('let')
    const key = block.word('let', 'variable')
    declarationName('let', key)
    if (phase.lets.has(key) || phase === phased.init && state.includes(key)) input.fail('issue.duplicate', { label: key })
    block.symbol('=')
    phase.lets.set(key, block.formula(names, key))
    names.add(key)
  }

  function declarationName(label: 'let' | 'state', key: string) {
    validateEmitterName(input, label, key)
    if (key === 'let') input.fail('issue.reservedFormulaName', { label, token: key })
  }

  function readPaint() {
    const names = new Set(activeInputs)
    const seen = new Set<string>()
    block.symbol('{')
    for (;;) {
      block.breaks()
      if (block.accept('}')) return
      const key = block.choice(blockLookWords)
      fields.set('look.' + key, input.range(key))
      if (key === 'let') {
        input.cursor = input.last
        addLet(phased.paint, names)
      } else {
        setOnce(input, seen, key)
        if (key === 'color' || key === 'alpha' || key === 'scale') {
          block.symbol('=')
          phased.paint.writes.set(key === 'alpha' ? 'color.a' : key, block.formula(names, key))
        } else if (key === 'glow') {
          const mode = block.choice(glowModes)
          command.look.glow = mode !== 'none'
          command.look.additive = mode === 'additive'
        } else {
          if ((key === 'texture' && command.look.style) || (key === 'style' && command.look.texture)) {
            input.fail('issue.duplicate', { label: 'texture/style' })
          }
          Object.assign(command.look, block.lookOption(key, warnings))
        }
      }
      block.endStatement()
    }
  }
}

function annotateCurves(inspections: FormulaInspection[], phased: PhasedEmitter, life: number) {
  const byFormula = new Map(inspections.map(inspection => [inspection.evaluate, inspection]))
  const stable: [string, Formula][] = []
  const unavailable: string[] = []
  const birthInputs = new Set(['i', 'n', 'u', 'sample', 'life'])

  function keepBirthValue(name: string, formula: Formula, init: boolean) {
    if (formula.usesRandom || formula.inputs?.some(input => !birthInputs.has(input.split('.')[0]))) {
      unavailable.push(name)
    } else {
      stable.push([name, formula])
      if (init) birthInputs.add(name)
    }
  }

  function attach(formula: Formula, bindings: readonly (readonly [string, Formula])[], unavailable: readonly string[] = []) {
    const inspection = byFormula.get(formula)
    if (inspection) inspection.curveContext = { bindings, unavailable, life }
  }

  function phaseCurves(phase: Phase, base: readonly (readonly [string, Formula])[], unavailable: readonly string[] = []) {
    const bindings = [...base]
    for (const [name, formula] of phase.lets) {
      attach(formula, bindings.slice(), unavailable)
      bindings.push([name, formula])
    }
    for (const formula of phase.writes.values()) attach(formula, bindings, unavailable)
  }

  phaseCurves(phased.init, [])
  for (const [name, formula] of phased.init.lets) keepBirthValue(name, formula, true)

  // Every initializer reads the same zero-filled state before any initials are installed.
  const stateBindings: [string, Formula][] = [...phased.state.keys()].map(name => [name, () => 0])
  for (const formula of phased.state.values()) attach(formula, [...stable, ...stateBindings], [...unavailable])
  for (const [name, formula] of phased.state) {
    if (phased.tick.writes.has(name)) unavailable.push(name)
    else keepBirthValue(name, formula, false)
  }

  for (const phase of [phased.tick, phased.frame, phased.paint]) phaseCurves(phase, stable, unavailable)
}

// Predeclare only init constants and state names so the phase sections can appear in either order.
// Expressions and assignments still parse, highlight, and validate through the usual grammar.
function declaredNames(source: string) {
  const init: string[] = [], state: string[] = []
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[{}\[\]()]|\b(init|state)\s*(?=\{)|\blet[ \t]+([A-Za-z_]\w*)[ \t]*=|\b([A-Za-z_]\w*)[ \t]*=(?!=)/g
  let depth = 0, section = ''
  for (const match of source.matchAll(tokens)) {
    if (!depth && match[0] === '}') break
    if (!depth && match[1]) section = match[1]
    if (match[0].length === 1 && '{[('.includes(match[0])) depth++
    if (match[0].length === 1 && '}])'.includes(match[0]) && --depth === 0) section = ''
    if (depth === 1 && section === 'init' && match[2]) init.push(match[2])
    if (depth === 1 && section === 'state' && match[3]) state.push(match[3])
  }
  return { init, state }
}
