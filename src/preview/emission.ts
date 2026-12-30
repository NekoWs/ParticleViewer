import { particleRoutes } from '../command/particle-routes.ts'
import { clamp01, curveAt, mix, type RGBA } from '../command/appearance.ts'
import { COMPOSE_SAMPLE_STRIDE, composeSampleCache, composeScratchSampleProgram, composeSamplesAreStatic, composeSelectedSamples,
  writeComposeSamples } from '../command/compose.ts'
import { MAX_EMISSION_RATE, validateEmitterCapacity, validateStrandLaunch, type EmitterCommand, type ParticleOperation, type Sample, type SegmentImpulse } from '../command/emitter.ts'
import { evaluateFormula, formulaColor, FormulaSlotLayout, formulaTime, setFormulaVariable, type Formula, type Variables } from '../command/formula.ts'
import { gridSeedPositions } from '../command/grid-seeds.ts'
import { sampleAdaptiveCurve } from '../command/curve-sampling.ts'
import { CommandIssue, MAX_COMPOSE_SAMPLES, MAX_PARTICLES, MAX_RECIPE_SEEDS, type Vec3 } from '../command/input.ts'
import { mulberry } from '../command/noise.ts'
import type { PointCloud, PointResolver } from '../command/morph.ts'
import { composeTextPoints } from './compose-text.ts'
import { independentGridEmission } from './grid-emission.ts'
import { add, multiply, progress, sampleFigure, subtract, textPoints } from './geometry.ts'
import { EMPTY_FRAME, MIN_PARTICLE_ALPHA, WHITE, type Frame, type Point, type Preview } from './model.ts'
import { finiteAppearance, FLOAT_MAX, ParticleOutput, validPosition } from './particle-output.ts'
import type { ForceQuery } from './fields.ts'
import type { Phase } from '../command/emitter-block.ts'

type Seed = { pos: Vec3; u: number; i: number; n: number; localIndex: number; cacheIndex?: number; asset?: NonNullable<PointCloud['metadata']>[number] }
type PositionWrites = readonly [boolean, boolean, boolean]
type Particle = {
  seed: Seed; born: number; serial: number; initial: Vec3; anchor: Vec3
  position: Vec3; velocity: Vec3; acceleration: Vec3; color: RGBA; scale: number; glow: number; light: number
  values: Record<string, number>; constants?: Variables
  motion?: { rules: Map<string, Formula>; variables: Variables; positionWrites: PositionWrites }
  history?: Vec3[]
}
type Child = { born: number; position: Vec3; velocity: Vec3; color: RGBA; scale: number }
type Detached = { particle: Particle; ended: number }
type State = { tick: number; cursor: number; variables: Variables; particles: Particle[]; children: Child[]; detached: Detached[] }
const zero: Vec3 = [0, 0, 0]
const vectorTargets = new Map<string, { target: 'position' | 'velocity' | 'acceleration'; axis?: number }>()
for (const [field, target] of [['pos', 'position'], ['velocity', 'velocity'], ['acceleration', 'acceleration']] as const) {
  vectorTargets.set(field, { target })
  for (const [axis, component] of ['x', 'y', 'z'].entries()) vectorTargets.set(field + '.' + component, { target, axis })
}
const colorAxes = new Map(['r', 'g', 'b', 'a'].map((component, axis) => ['color.' + component, axis]))
const MAX_SIMULATION_TICKS = 400
const MAX_EMITTED_PARTICLES = 65_536
const MAX_CACHED_GRID_SEEDS = 16_384
const CHECKPOINT_INTERVAL = 16
export const REWIND_PARTICLE_BUDGET = 6 * MAX_PARTICLES
type FormulaInputs = { roots?: ReadonlySet<string>; sampleUv: boolean; load: ReturnType<FormulaSlotLayout['loader']> }
type FormulaStage = 'default' | 'tick' | 'display'
const emitterSlots = new WeakMap<EmitterCommand, {
  layout: FormulaSlotLayout
  base: ReturnType<FormulaSlotLayout['frame']>
  phase: ReturnType<FormulaSlotLayout['frame']>
  stages: Record<FormulaStage, FormulaInputs>
}>()
const curvePrograms = new WeakMap<Formula, (u: number, time: number) => Vec3>()

function bindEmitterFormulas(command: EmitterCommand, operations: ParticleOperation[]) {
  // Compose binds its lexical scopes during lowering and uses the lets map as its cache key.
  if (command.compose) return { command, operations }
  const numeric = new Set([
    'time.ms', 'time.s', 'time.deltaTicks', 'sample.localIndex', 'sample.index', 'sample.ordinal', 'sample.u', 'sample.count',
    'sample.uv.u', 'sample.uv.v', 'sample.face', 'sample.area', 'particle.ageTicks', 'particle.lifeTicks',
    'particle.progress', 'particle.scale', 'particle.glow', 'particle.light',
  ])
  const phase = command.phased
  const shadowed = new Set([...command.lets.keys(), ...[phase?.init, phase?.tick, phase?.frame, phase?.paint]
    .flatMap(phase => phase ? [...phase.lets.keys()] : [])])
  for (const key of ['i', 'n', 'u', 't', 'dt', 'age', 'life', 'progress', 'scale', 'glow', 'light', 'sx', 'sy', 'sz',
    ...command.variables.keys(), ...command.state.keys(), ...phase?.state.keys() ?? []]) if (!shadowed.has(key)) numeric.add(key)
  const layout = new FormulaSlotLayout(numeric)
  const allFormulas = new Set<Formula>()
  const bind = (formula: Formula) => {
    const compiled = layout.bind(formula)
    allFormulas.add(compiled)
    return compiled
  }
  const optional = (formula: Formula | undefined) => formula && bind(formula)
  const bindMap = (map: Map<string, Formula>) => new Map([...map].map(([name, formula]) => [name, bind(formula)]))
  const bindPhase = ({ lets, writes }: Phase): Phase => ({ lets: bindMap(lets), writes: bindMap(writes) })
  const compiled: EmitterCommand = { ...command, orbit: optional(command.orbit), filter: optional(command.filter), kill: optional(command.kill),
    look: command.look.colorFormula ? { ...command.look, colorFormula: optional(command.look.colorFormula) } : command.look,
    birth: bindMap(command.birth), motion: bindMap(command.motion), updates: bindMap(command.updates), lets: bindMap(command.lets),
    phased: phase && { init: bindPhase(phase.init), state: bindMap(phase.state), tick: bindPhase(phase.tick),
      frame: bindPhase(phase.frame), paint: bindPhase(phase.paint) },
  }
  const compiledOperations = operations.map(operation => operation.op === 'impulse' ? operation :
    { ...operation, where: optional(operation.where), rules: operation.rules && bindMap(operation.rules) })
  const inputsFor = (formulas: Formula[]): FormulaInputs => {
    const knownInputs = formulas.every(formula => formula.inputs !== undefined)
    const inputs = formulas.flatMap(formula => formula.inputs ?? [])
    const roots = knownInputs ? new Set(inputs.map(name => name.split('.')[0])) : undefined
    const sampleUv = !knownInputs || inputs.some(name => name === 'sample' || name === 'sample.uv' || name.startsWith('sample.uv.'))
    return { roots, sampleUv, load: layout.loader(formulas) }
  }
  const defaultInputs = inputsFor([...allFormulas])
  const reads = (...phases: Phase[]) => inputsFor([...compiled.lets.values(), ...phases.flatMap(phase => [...phase.lets.values(), ...phase.writes.values()])])
  emitterSlots.set(compiled, { layout, base: layout.frame(), phase: layout.frame(), stages: {
    default: defaultInputs, tick: compiled.phased ? reads(compiled.phased.tick) : defaultInputs,
    display: compiled.phased ? reads(compiled.phased.paint, compiled.phased.frame) : defaultInputs,
  } })
  return { command: compiled, operations: compiledOperations }
}

export function emission(command: EmitterCommand, resolve?: PointResolver, fieldQuery?: ForceQuery,
  operations: ParticleOperation[] = [], rewindBudget = REWIND_PARTICLE_BUDGET): Preview {
  const preview = simulateEmitter(command, resolve, fieldQuery, operations, rewindBudget)
  const hints = particleRoutes(command, operations)
  if (hints.length) preview.routeHints = hints
  return preview
}

function simulateEmitter(command: EmitterCommand, resolve: PointResolver | undefined, fieldQuery: ForceQuery | undefined,
  operations: ParticleOperation[], rewindBudget: number): Preview {
  const empty = (warnings: string[] = []): Preview => ({
    anchor: command.origin, duration: 1, bounds: [command.origin], frame: () => EMPTY_FRAME, warnings,
  })
  if (command.dryrun || !command.action) {
    if (command.dryrun && command.compose) composeDrawSampleCount(command, resolve)
    return empty([command.dryrun ? 'warning.dryrun' : 'warning.emitterInactive'])
  }
  const { sample, look, subemit } = command
  const curve = sample.kind === 'curve' ? sample : undefined
  const curveAtTime = curve && curveEvaluator(curve.formula)
  let source: ReturnType<typeof makeSeedReader> | undefined
  const candidates = () => source ??= makeSeedReader(sample, resolve)
  const selected = composeSelectedSamples(command, index => candidates().get(index).pos)
  if (selected?.length === 0) return empty()
  const seeds = selected ? { count: selected.length, get: (i: number) => ({ ...candidates().get(selected[i]), cacheIndex: i }) }
    : candidates()
  validateEmitterCapacity(command, 0, seeds.count)
  validateStrandLaunch(command, 0, seeds.count)
  const rate = command.rate < 0 ? Math.min(seeds.count, MAX_EMISSION_RATE) : command.rate
  const maximum = command.maximum < 0 ? seeds.count : command.maximum
  const strand = command.strand < 0 ? seeds.count : command.strand
  const breakInvisibleStrand = strand && !command.edgePairs && !look.additive
  const trail = look.trail ?? 0
  // The whole candidate set has one birth tick even when most candidates fail the filter.
  const singlePass = command.action === 'burst' ? rate >= seeds.count
    : command.until === command.from + 1 && rate === seeds.count
  const fullInstances = singlePass && command.mode === 'instanced' && !curve && !trail && !subemit && maximum >= seeds.count
  const fullBatch = command.compose || command.phased && command.action === 'burst' || fullInstances
  const capacity = fullBatch ? seeds.count : trail || subemit ? MAX_PARTICLES : MAX_EMITTED_PARTICLES
  const limit = Math.min(maximum, capacity)
  const attempts = Math.min(curve ? seeds.count : rate, capacity)
  if (command.replacement && (curve || command.simulationRange || command.from !== 0 || command.until !== 1 ||
    Math.min(rate, maximum) !== seeds.count || Math.min(attempts, limit) < seeds.count)) {
    throw new CommandIssue('issue.option', 0, { label: 'replace' })
  }
  const hasMotionRules = command.motion.size > 0 || Boolean(command.kill) || command.lets.size > 0 || Boolean(command.phased?.tick.writes.size)
  const linger = trail ? (look.trail_linger ?? 0) : 0
  const childLife = subemit?.lifetime ?? 0
  const childLinger = childLife > 1 ? linger : 0
  if (subemit && (strand || command.mode !== 'standard')) throw new CommandIssue('issue.option', 0, { label: 'subemit' })
  if (strand && (trail || strand < 2 || seeds.count % strand || command.edgePairs && (strand < 4 || strand % 2))) {
    throw new CommandIssue('issue.option', 0, { label: 'strand' })
  }
  const window = Math.max(0, command.until - command.from)
  const lifeWindow = command.life < 0 ? window : Math.min(window, command.life)
  const activeFor = (ticks: number) => Math.ceil(ticks / command.interval) * rate
  const peak = curve ? seeds.count : command.action === 'burst' ? Math.min(seeds.count, activeFor(lifeWindow)) : activeFor(lifeWindow)
  const theoreticalBirths = Math.ceil(seeds.count / attempts) * command.interval
  const lastEmission = command.action === 'burst' && limit >= peak
    ? Math.min(command.until, command.from + theoreticalBirths) : command.until
  // Closing the emission window stops births. Existing particles can continue to move indefinitely.
  const end = curve ? curve.duration : command.life < 0 ? Infinity : lastEmission + command.life
  const finish = end + Math.max(childLife + childLinger, linger)
  const duration = Math.max(1, Math.min(finish, command.from + MAX_SIMULATION_TICKS))
  const simulationWarnings: string[] = []
  if (operations.length) simulationWarnings.push('warning.scriptEdits')
  if (!Number.isFinite(finish) || finish > duration || command.life < 0 && !curve) simulationWarnings.push('warning.emitterWindow')
  const maySkipBirths = !curve && window > 0 && (command.filter || command.kill) &&
    (command.action === 'burst' ? Math.min(seeds.count, rate) : rate) > attempts
  const capacityWarnings = Math.min(maximum, peak) > limit || maySkipBirths ? ['warning.emitterCapacity'] : []
  simulationWarnings.push(...capacityWarnings)
  if (command.updates.size && command.from > MAX_SIMULATION_TICKS) throw new CommandIssue('issue.emitterWindow', 0, {}, 'unsupported')
  if (!operations.length && !fieldQuery && attempts >= seeds.count && limit >= seeds.count) {
    const independent = independentGridEmission(command, duration, simulationWarnings)
    if (independent) return independent
  }
  const compiled = bindEmitterFormulas(command, operations)
  command = compiled.command
  operations = compiled.operations
  const before = (): State => ({
    tick: !curve && !command.updates.size ? command.from - 1 : -1, cursor: 0,
    variables: Object.fromEntries(command.variables), particles: [], children: [], detached: [],
  })
  const initial = before()
  let current = initial
  type Snapshot = { state: State; weight: number }
  const recent = new Map<number, Snapshot>()
  let recentWeight = 0
  const checkpoints = new Map<number, Snapshot>()
  let checkpointWeight = 0
  const checkpointBudget = Math.floor(rewindBudget * 10 / 6)
  const trailWeight = 1 + Math.ceil(trail / 4)
  const phased = command.phased
  const positionWrites = motionPositionWrites(phased ? undefined : command.motion)
  const phases = phased ? [phased.init, phased.tick, phased.frame, phased.paint] : []
  const usesRandom = [command.orbit, command.filter, command.kill, look.colorFormula, curve?.formula,
    ...command.birth.values(), ...command.motion.values(), ...command.updates.values(), ...command.lets.values(),
    ...phases.flatMap(phase => [...phase.lets.values(), ...phase.writes.values()]), ...phased?.state.values() ?? [],
    ...operations.flatMap(operation => operation.op === 'impulse' ? [] : [operation.where, ...(operation.rules?.values() ?? [])]),
  ].some(formula => formula?.usesRandom)
  // These lowered compose programs only read their sample index and time from the emitter.
  const sampleProgram = !operations.length && !phased && !command.filter && !command.kill && !look.colorFormula &&
    command.birth === command.motion ? composeScratchSampleProgram(command) : undefined
  const sampledColor = command.birth.has('color')
  const sampledAlpha = command.birth.has('color.a')
  const sampledScale = command.birth.has('scale')
  const canUseCache = Boolean(sampleProgram && !usesRandom)
  const staticSamples = sampleProgram && composeSamplesAreStatic(command) && !command.follow && !trail && !subemit
  if (canUseCache && sample.kind === 'count' && command.from === 0 && command.until >= 1 && command.life > 0 && Number.isFinite(finish) &&
    !command.orbit && !command.follow && !trail && !subemit && !command.replacement && !command.updates.size &&
    attempts >= seeds.count && limit >= seeds.count) {
    // Sample-only compose can reconstruct a frame without replaying particle state.
    return denseComposeEmission(command, selected, seeds.count, finish, strand, Boolean(staticSamples), capacityWarnings)
  }
  const glowLook = Boolean(look.glow) ? look : { ...look, glow: true }
  const plainLook = look.glow ? { ...look, glow: false } : look
  const childLook = look.glow === false ? look : { ...look, glow: false }
  const anchorAt = (state: State) => add(command.origin, command.orbit
    ? evaluateFormula(command.orbit, withLets(command, emitterClock(command, state.tick, state.variables)), 'vector', 'finite') : zero)

  function step(state: State): State {
    const tick = state.tick + 1
    // A static full burst can retain the previous local positions and appearance until expiry.
    if (staticSamples && command.from === 0 && !command.updates.size &&
      state.cursor === seeds.count && state.particles.length && tick < command.life) {
      return { ...state, tick }
    }
    const cached = canUseCache ? composeSampleCache(command, tick) : undefined
    const samples = cached?.length === seeds.count * COMPOSE_SAMPLE_STRIDE ? cached : undefined
    let variables = state.variables
    if (command.updates.size) {
      const updates = withLets(command, emitterClock(command, tick, variables))
      variables = { ...variables }
      for (const [key, formula] of command.updates) variables[key] = evaluateFormula(formula, updates, 'scalar', 'finite')
    }
    const children = state.children.filter(child => tick - child.born < childLife)
    const childTails = childLinger ? state.children.filter(child => tick - child.born >= childLife &&
      tick - child.born < childLife + childLinger).slice(-64) : []
    const next: State = { tick, cursor: state.cursor, variables, particles: [],
      children: [...childTails, ...children],
      detached: linger ? state.detached.filter(item => tick - item.ended < linger) : [] }
    const removed: Particle[] = []
    const anchor = anchorAt(next)
    for (const old of state.particles) {
      const age = tick - old.born
      if (curve ? tick >= curve.duration : command.life >= 0 && age >= command.life) {
        if (subemit || linger) removed.push(old)
        continue
      }
      if (staticSamples || !curve?.live && !hasMotionRules && !old.motion && !command.follow && !trail &&
        old.velocity === zero && old.acceleration === zero) {
        next.particles.push(old)
        continue
      }
      const particle = { ...old }
      if (curve?.live) {
        const u = old.seed.u
        particle.position = add(old.position, subtract(curveAtTime!(u, tick * 50), curveAtTime!(u, (tick - 1) * 50)))
      }
      if (command.phased?.tick.writes.size) {
        const vars = phaseValues(command, command.phased.tick, particleVars(command, next, particle, age, fieldQuery, 'tick'))
        particle.values = evaluateState(command.phased.tick.writes, vars, particle.values)
      }
      if (sampleProgram) {
        if (samples) applyCachedSample(particle, samples, sampledColor, sampledAlpha, sampledScale)
        else applySample(particle, sampleProgram(particle.seed.i, tick * 50))
      }
      else if (hasMotionRules && !command.phased) {
        const vars = particleVars(command, next, particle, age, fieldQuery)
        if (command.kill && evaluateFormula(command.kill, vars, 'boolean')) {
          if (subemit || linger) removed.push(old)
          continue
        }
        if (!particle.motion) applyWrites(particle, command.motion, vars)
      }
      if (particle.motion) {
        const override = { ...next, variables: particle.motion.variables }
        applyWrites(particle, particle.motion.rules, particleVars(command, override, particle, age, fieldQuery))
      }
      if (!sampleProgram) {
        const [writesX, writesY, writesZ] = particle.motion?.positionWrites ?? positionWrites
        const [x, y, z] = particle.position
        particle.velocity = add(particle.velocity, particle.acceleration)
        const [vx, vy, vz] = particle.velocity
        particle.position = [writesX ? x : x + vx, writesY ? y : y + vy, writesZ ? z : z + vz]
      }
      if (command.follow) particle.anchor = anchor
      if (trail) particle.history = [add(particle.anchor, particle.position), ...(old.history ?? []).slice(0, trail)]
      next.particles.push(particle)
    }
    const emits = curve ? tick === 0 : tick >= command.from && tick < command.until && (tick - command.from) % command.interval === 0
    for (let i = 0; emits && i < attempts && next.particles.length < limit; i++) {
      if ((command.action === 'burst' || curve) && next.cursor >= seeds.count) break
      const seed = seeds.get(next.cursor % seeds.count)
      const particle = birth(command, next, seed, anchor, next.cursor++, fieldQuery, sampleProgram, Boolean(samples))
      if (samples) {
        applyCachedSample(particle, samples, sampledColor, sampledAlpha, sampledScale)
        particle.initial = particle.position
      }
      if (sampleProgram) {
        // The generic birth predicate evaluates lets again even when it has no filter.
        if (usesRandom) sampleProgram(seed.i, tick * 50)
      } else if (command.filter || command.kill || command.lets.size) {
        const vars = particleVars(command, next, particle, 0, fieldQuery)
        if (command.filter && !evaluateFormula(command.filter, vars, 'boolean') || command.kill && evaluateFormula(command.kill, vars, 'boolean')) continue
      }
      if (trail) particle.history = [add(particle.anchor, particle.position)]
      next.particles.push(particle)
    }
    if (tick === 0) for (const operation of operations) {
      if (operation.op === 'impulse') {
        applySegmentImpulse(next.particles, operation)
        continue
      }
      const override = operation.op === 'motion' && operation.rules ? {
        rules: operation.rules, variables: next.variables, positionWrites: motionPositionWrites(operation.rules),
      } : undefined
      next.particles = next.particles.filter(particle => {
        const vars = particleVars(command, next, particle, 0, fieldQuery)
        if (operation.where && !evaluateFormula(operation.where, vars, 'boolean')) return true
        if (operation.op === 'remove_selected') return false
        if (operation.op === 'apply' && operation.rules) applyWrites(particle, operation.rules, vars)
        if (trail) particle.history = [add(particle.anchor, particle.position)]
        if (operation.op === 'motion') particle.motion = override
        return true
      })
    }
    if (linger) for (const particle of removed) {
      if (next.detached.length >= MAX_PARTICLES) break
      if ((particle.history?.length ?? 0) > 1) next.detached.push({ particle, ended: tick })
    }
    if (subemit) {
      let remaining = Math.min(4096, MAX_PARTICLES - next.particles.length - children.length)
      for (const parent of removed) {
        if (remaining <= 0) break
        const random = mulberry(31 * parent.serial + tick + 1)
        const position = add(parent.anchor, parent.position)
        const color: RGBA = [
          finiteAppearance(parent.color[0], 1), finiteAppearance(parent.color[1], 1), finiteAppearance(parent.color[2], 1), 1,
        ]
        const scale = finiteAppearance(parent.scale, FLOAT_MAX) * subemit.scale
        for (let i = 0; i < subemit.count && remaining > 0; i++, remaining--) {
          const y = random() * 2 - 1, angle = random() * Math.PI * 2
          const ring = Math.sqrt(1 - y * y)
          const velocity = multiply([ring * Math.cos(angle), y, ring * Math.sin(angle)], subemit.speed)
          next.children.push({ born: tick, position, color, velocity, scale })
        }
      }
    }
    return next
  }

  function keepCheckpoint(snapshot: Snapshot) {
    const index = (snapshot.state.tick - initial.tick - 1) / CHECKPOINT_INTERVAL
    if (!Number.isInteger(index) || checkpoints.has(snapshot.state.tick) || snapshot.weight > checkpointBudget) return
    checkpoints.set(snapshot.state.tick, snapshot)
    checkpointWeight += snapshot.weight
    while (checkpointWeight > checkpointBudget) {
      // Thin out finer intervals first to keep anchors across the whole visited timeline.
      let evict = snapshot
      let lowestPriority = Infinity
      for (const entry of checkpoints.values()) {
        const index = (entry.state.tick - initial.tick - 1) / CHECKPOINT_INTERVAL
        const priority = index === 0 ? Infinity : index & -index
        if (priority < lowestPriority || priority === lowestPriority && entry.state.tick > evict.state.tick) {
          evict = entry
          lowestPriority = priority
        }
      }
      checkpoints.delete(evict.state.tick)
      checkpointWeight -= evict.weight
    }
  }

  function at(tick: number, deadline = Infinity): State {
    if (tick <= initial.tick) return initial
    if (tick === current.tick) return current
    const cached = recent.get(tick)?.state ?? checkpoints.get(tick)?.state
    if (cached) return cached
    if (tick !== current.tick + 1) {
      let start = current.tick < tick ? current : initial
      for (let candidate = tick - 1; candidate > start.tick; candidate--) {
        const snapshot = recent.get(candidate) ?? checkpoints.get(candidate)
        if (snapshot) {
          start = snapshot.state
          break
        }
      }
      // A replay through random() may take a different path. Discard the old future before branching.
      if (usesRandom && tick < current.tick) {
        for (const [key, entry] of recent) if (key > start.tick) {
          recent.delete(key)
          recentWeight -= entry.weight
        }
        for (const [key, entry] of checkpoints) if (key > start.tick) {
          checkpoints.delete(key)
          checkpointWeight -= entry.weight
        }
      }
      current = start
    }
    while (current.tick < tick && (deadline === Infinity || performance.now() < deadline)) {
      current = step(current)
      // Retain adjacent ticks for scrubbing, with sparse checkpoints spanning longer jumps.
      const weight = 1 + (current.particles.length + current.detached.length) * trailWeight + current.children.length
      const snapshot = { state: current, weight }
      if (!recent.has(current.tick)) {
        recent.set(current.tick, snapshot)
        recentWeight += weight
        while (recent.size > 2 && (recentWeight > rewindBudget || recent.size > MAX_SIMULATION_TICKS + 1)) {
          const [oldest, entry] = recent.entries().next().value!
          recentWeight -= entry.weight
          recent.delete(oldest)
        }
      }
      keepCheckpoint(snapshot)
    }
    return current
  }

  const visibleAt = (tick: number) => curve ? tick < finish : tick >= command.from
  const interpolateAt = (tick: number, baseTick: number) => !phased && tick > baseTick && tick < duration - 1
  const first = before()
  first.tick = curve ? 0 : command.from
  const initialAnchor = anchorAt(first)
  const bounds = Array.from({ length: Math.min(48, seeds.count) }, (_, i) => {
    const seed = seeds.get(Math.floor(progress(i, Math.min(48, seeds.count)) * (seeds.count - 1)))
    const particle = display(command, first,
      birth(command, first, seed, initialAnchor, phased ? seed.i : i, fieldQuery, sampleProgram), first.tick, fieldQuery)
    const atBirth = add(particle.anchor, particle.position)
    const age = Math.min(40, command.life > 0 ? command.life : 40)
    return [atBirth, ...[age / 4, age / 2, age * .75, age].map(tick => add(atBirth,
      add(multiply(particle.velocity, tick), multiply(particle.acceleration, tick * (tick + 1) / 2))))]
  }).flat().filter(validPosition)
  let sampleState = first.tick === 0 ? at(0) : before()
  if (command.replacement && sampleState.particles.length !== seeds.count) {
    throw new CommandIssue('issue.option', 0, { label: 'replace' })
  }
  const sampleLimit = Math.min(peak, limit)
  if (trail && !subemit && sampleLimit <= 48 && sampleState.tick >= first.tick - 1) {
    const lastSample = Math.min(first.tick + 40, duration - 1)
    try {
      // Motion can first set velocity after birth, so the spawn bounds can miss the entire visible trail.
      while (sampleState.tick < lastSample) {
        sampleState = step(sampleState)
        if ((sampleState.tick - first.tick) % 4 !== 0 && sampleState.tick !== lastSample) continue
        for (const p of sampleState.particles) {
          const position = add(p.anchor, p.position)
          if (validPosition(position)) bounds.push(position)
        }
        for (const { particle, ended } of sampleState.detached) {
          const position = add(particle.anchor, particle.position)
          if (ended > sampleState.tick - 4 && validPosition(position)) bounds.push(position)
        }
      }
    } catch (error) {
      if (!(error instanceof CommandIssue)) throw error
    }
  }
  return {
    duration, anchor: command.origin, bounds, warnings: simulationWarnings, textures: look.texture ? [look.texture] : [],
    prepareFrame(tick, deadline) {
      if (!visibleAt(tick)) return true
      const base = Math.floor(tick)
      return at(base, deadline).tick >= base &&
        (!interpolateAt(tick, base) || at(base + 1, deadline).tick >= base + 1)
    },
    frame(tick) {
      if (!visibleAt(tick)) return EMPTY_FRAME
      const baseTick = Math.floor(tick)
      const a = at(baseTick)
      const next = interpolateAt(tick, baseTick) ? at(baseTick + 1) : a
      const fraction = tick - baseTick
      const points: Point[] = []
      const keyed = strand ? new Map<number, Point>() : undefined
      const frame: Frame = { points, segments: [], count: 0 }
      const output = new ParticleOutput(command.name)
      let advancedIndex = 0
      let curveAge = NaN
      let red = 1, green = 1, blue = 1, alpha = 1, size = 1
      for (const stored of a.particles) {
        const p = phased ? display(command, a, stored, tick, fieldQuery) : stored
        let b = p
        if (!phased && next !== a) {
          // Ticks remove expired particles and append new serials in birth order.
          while (advancedIndex < next.particles.length && next.particles[advancedIndex].serial < p.serial) advancedIndex++
          const advanced = next.particles[advancedIndex]
          if (advanced?.serial === p.serial) b = advanced
        }
        const age = tick - p.born
        if (curveAge !== age) {
          curveAge = age
          red = curveAt(look.red_curve, age)
          green = curveAt(look.green_curve, age)
          blue = curveAt(look.blue_curve, age)
          alpha = curveAt(look.alpha_curve, age)
          size = curveAt(look.size_curve, age)
        }
        const color = output.color(p.color, b === p ? undefined : b.color, fraction)
        color[0] = clamp01(color[0] * red)
        color[1] = clamp01(color[1] * green)
        color[2] = clamp01(color[2] * blue)
        color[3] = clamp01(color[3] * alpha)
        const position = add(p.anchor, p.position)
        const valid = output.position(position)
        let history = p.history
        if (valid && b !== p) {
          const next = add(b.anchor, b.position)
          if (validPosition(next)) {
            for (let axis = 0; axis < 3; axis++) position[axis] = mix(position[axis], next[axis], fraction)
            history = b.history ?? history
          }
        }
        const view: Point = {
          position, color,
          look: finiteAppearance(p.glow, 1) ? glowLook : plainLook,
          scale: output.scale(output.scale(p.scale, b === p ? undefined : b.scale, fraction) * size), velocity: p.velocity,
          age, life: curve ? curve.duration - p.born : command.life,
        }
        output.finish(view)
        if (!valid) continue
        frame.count++
        history = usableHistory(history)
        if (look.uv_grid) view.uvGridIndex = p.seed.i
        if (history && history.length > 1) (frame.trails ??= []).push({ point: view, history, partial: fraction || 1, opacity: 1 })
        if (keyed) {
          if (!breakInvisibleStrand || color[3] > MIN_PARTICLE_ALPHA) keyed.set(p.serial, view)
        } else points.push(view)
      }
      if (keyed) {
        for (const [index, from] of keyed) {
          const local = index % strand
          const step = command.edgePairs ? 2 : 1
          if (local + step >= strand || command.edgePairs && local % 2 !== 0) continue
          const to = keyed.get(index + step)
          if (!to) continue
          if (command.edgePairs) {
            const left = keyed.get(index + 1), right = keyed.get(index + 3)
            if (left && right) frame.segments.push({ from, to, edge: [left, right], range: [local / (strand - 2), (local + 2) / (strand - 2)] })
          } else frame.segments.push({ from, to,
            before: local > 0 ? keyed.get(index - 1)?.position : undefined,
            after: local < strand - 2 ? keyed.get(index + 2)?.position : undefined,
          })
        }
      }
      if (subemit) for (const child of a.children) {
        const age = tick - child.born
        const alive = age < childLife
        const visualAge = alive ? age : childLife - 1
        const position = add(child.position, multiply(child.velocity, visualAge))
        const point: Point = { position, color: output.color(child.color), velocity: child.velocity, scale: output.scale(child.scale),
          age: visualAge, life: childLife, look: childLook }
        output.finish(point)
        if (!output.position(position)) continue
        if (alive) {
          points.push(point)
          frame.count++
        }
        const historyLength = Math.min(trail, Math.ceil(visualAge))
        if (historyLength > 0) {
          const history = [position]
          for (let i = 1; i <= historyLength; i++) {
            const pastPosition = add(child.position, multiply(child.velocity, Math.ceil(visualAge) - i))
            if (!validPosition(pastPosition)) break
            history.push(pastPosition)
          }
          if (history.length > 1) (frame.trails ??= []).push({ point, history, partial: visualAge % 1 || 1,
            opacity: alive ? 1 : 1 - (age - childLife) / childLinger })
        }
      }
      for (const { particle, ended } of a.detached) {
        const age = ended - 1 - particle.born
        const color = output.color(particle.color).map((value, index) => clamp01(value * curveAt(
          [look.red_curve, look.green_curve, look.blue_curve, look.alpha_curve][index], age))) as RGBA
        const point: Point = { position: add(particle.anchor, particle.position), color, age, life: command.life,
          scale: output.scale(output.scale(particle.scale) * curveAt(look.size_curve, age)),
          look: { ...look, glow: Boolean(finiteAppearance(particle.glow, 1)) } }
        output.finish(point)
        const history = usableHistory(particle.history)
        if (!output.position(point.position) || !history || history.length < 2) continue
        const trails = frame.trails ??= []
        trails.push({ point, history, partial: 1, opacity: 1 - (tick - ended) / linger })
      }
      return output.attach(frame)
    },
  }
}

function denseComposeEmission(command: EmitterCommand, selection: Uint32Array | undefined, count: number, duration: number,
  strand: number, isStatic: boolean, warnings: string[]): Preview {
  const { origin, look, life } = command
  const sampledColor = command.birth.has('color')
  const sampledAlpha = command.birth.has('color.a')
  const sampledScale = command.birth.has('scale')
  const baseColor = look.color ?? WHITE
  const baseScale = look.scale ?? 1
  const sample = composeScratchSampleProgram(command)!
  const bounds: Vec3[] = []
  const boundCount = Math.min(count, 48)
  for (let i = 0; i < boundCount; i++) {
    const index = Math.floor(progress(i, boundCount) * (count - 1))
    const world = add(origin, sample(selection?.[index] ?? index, 0).pos as Vec3)
    if (validPosition(world)) bounds.push(world, world, world, world, world)
  }
  const cache = new Map<number, { values: Float64Array; reusable: boolean }>()
  let validatedThrough = -1
  function remember(tick: number) {
    if (isStatic) tick = 0
    const existing = cache.get(tick)
    if (existing) {
      cache.delete(tick)
      cache.set(tick, existing)
      return existing.values
    }
    let recycled: Float64Array | undefined
    if (cache.size >= 4) {
      const [oldest, entry] = cache.entries().next().value!
      cache.delete(oldest)
      if (entry.reusable) recycled = entry.values
    }
    const external = composeSampleCache(command, tick)
    const reuseExternal = external?.length === count * COMPOSE_SAMPLE_STRIDE
    const values = reuseExternal ? external : recycled ?? new Float64Array(count * COMPOSE_SAMPLE_STRIDE)
    if (!reuseExternal) writeComposeSamples(command, count, tick * 50, values, selection)
    cache.set(tick, { values, reusable: !reuseExternal })
    return values
  }
  function prepare(tick: number, deadline: number) {
    if (isStatic) tick = 0
    // Keep validation through the original preview window. Later seeks only sample the requested frames.
    const validationTick = Math.min(tick, MAX_SIMULATION_TICKS - 1)
    while (validatedThrough < validationTick) {
      if (deadline !== Infinity && performance.now() >= deadline) return false
      remember(validatedThrough + 1)
      validatedThrough++
    }
    if (!cache.has(tick)) {
      if (deadline !== Infinity && performance.now() >= deadline) return false
      remember(tick)
    }
    return true
  }
  // Preserve birth-time formula validation even though later frames can be sampled directly.
  prepare(0, Infinity)
  const positionAt = (samples: Float64Array, offset: number): Vec3 =>
    [origin[0] + samples[offset], origin[1] + samples[offset + 1], origin[2] + samples[offset + 2]]
  const colorAt = (samples: Float64Array, offset: number): RGBA =>
    [sampledColor ? storedColor(samples[offset + 3]) : baseColor[0],
      sampledColor ? storedColor(samples[offset + 4]) : baseColor[1],
      sampledColor ? storedColor(samples[offset + 5]) : baseColor[2],
      sampledAlpha ? storedColor(samples[offset + 6]) : baseColor[3]]
  const clipMix = (a: number, b: number, fraction: number) => mix(clamp01(a), clamp01(b), fraction)
  const badEmission = look.emission !== undefined && (!(look.emission >= 0) || look.emission > 8)
  const packable = look.additive && !strand && look.billboard !== false && !look.align_velocity && !look.uv_grid &&
    !look.spin && !look.stretch && !look.depth_fade && !look.distortion && !look.through_blocks &&
    !look.model && !badEmission &&
    !look.red_curve && !look.green_curve && !look.blue_curve &&
    !look.alpha_curve && !look.size_curve
  function packedFrame(from: Float64Array, to: Float64Array, tick: number, fraction: number): Frame | undefined {
    const values = new Float32Array(count * COMPOSE_SAMPLE_STRIDE)
    const exact = new Float64Array(values.length)
    for (let offset = 0; offset < values.length; offset += COMPOSE_SAMPLE_STRIDE) {
      let interpolatePosition = from !== to
      for (let axis = 0; axis < 3; axis++) {
        const i = offset + axis
        const world = origin[axis] + from[i]
        if (!(Math.abs(world) <= FLOAT_MAX)) return
        interpolatePosition &&= Math.abs(origin[axis] + to[i]) <= FLOAT_MAX
      }
      for (let axis = 0; axis < 3; axis++) {
        const i = offset + axis
        const world = origin[axis] + from[i]
        exact[i] = interpolatePosition ? mix(world, origin[axis] + to[i], fraction) : world
        values[i] = exact[i] - origin[axis]
        if (!Number.isFinite(values[i])) return
      }
      for (let channel = 3; channel < COMPOSE_SAMPLE_STRIDE; channel++) {
        const sampled = channel === 7 ? sampledScale : channel === 6 ? sampledAlpha : sampledColor
        const maximum = channel === 7 ? FLOAT_MAX : 1
        const fallback = channel === 7 ? baseScale : baseColor[channel - 3]
        const i = offset + channel
        const a = sampled ? from[i] : fallback
        const b = sampled ? to[i] : fallback
        if (!(Math.abs(a) <= FLOAT_MAX && Math.abs(b) <= FLOAT_MAX)) return
        const first = Math.max(0, Math.min(maximum, a))
        exact[i] = from === to ? first : mix(first, Math.max(0, Math.min(maximum, b)), fraction)
        values[i] = exact[i]
      }
    }
    let points: Point[] | undefined
    const frame: Frame = { count, segments: [], get points() {
      return points ??= Array.from({ length: count }, (_, i) => {
        const offset = i * COMPOSE_SAMPLE_STRIDE
        return {
          position: [exact[offset], exact[offset + 1], exact[offset + 2]],
          color: [exact[offset + 3], exact[offset + 4], exact[offset + 5], exact[offset + 6]],
          scale: exact[offset + 7], look, velocity: zero, age: tick, life,
        }
      })
    } }
    Object.defineProperties(frame, {
      densePoints: { value: [{ values, count, look, age: tick, life, origin }] },
      regularPoints: { value: [] },
    })
    return frame
  }
  const interpolate = (tick: number, whole: number) => tick > whole && whole + 1 < life
  return {
    duration, anchor: origin, bounds, warnings, textures: look.texture ? [look.texture] : [],
    prepareFrame(tick, deadline) {
      if (tick < 0) return true
      if (tick >= life) return prepare(life - 1, deadline)
      const whole = Math.floor(tick)
      return prepare(whole, deadline) && (!interpolate(tick, whole) || prepare(whole + 1, deadline))
    },
    frame(tick) {
      if (tick < 0) return EMPTY_FRAME
      if (tick >= life) {
        prepare(life - 1, Infinity)
        return EMPTY_FRAME
      }
      const whole = Math.floor(tick)
      const fraction = tick - whole
      prepare(whole, Infinity)
      const from = remember(whole)
      const nextTick = interpolate(tick, whole) ? whole + 1 : whole
      prepare(nextTick, Infinity)
      const to = remember(nextTick)
      if (packable) {
        const packed = packedFrame(from, to, tick, fraction)
        if (packed) return packed
      }
      const output = new ParticleOutput(command.name)
      const frame: Frame = { points: [], segments: [], count: 0 }
      const keyed = strand ? new Array<Point | undefined>(count) : undefined
      const red = curveAt(look.red_curve, tick), green = curveAt(look.green_curve, tick)
      const blue = curveAt(look.blue_curve, tick), alpha = curveAt(look.alpha_curve, tick)
      const size = curveAt(look.size_curve, tick)
      const range = from !== to
      const applyCurves = red !== 1 || green !== 1 || blue !== 1 || alpha !== 1
      const baseUnanimated = !sampledColor && !sampledAlpha &&
        baseColor.every(value => value >= 0 && value <= 1 && !Object.is(value, -0)) && !applyCurves
      for (let index = 0; index < count; index++) {
        const offset = index * COMPOSE_SAMPLE_STRIDE
        const position = positionAt(from, offset)
        let color: RGBA
        if (baseUnanimated) color = [...baseColor]
        else {
          const r = sampledColor ? from[offset + 3] : baseColor[0]
          const g = sampledColor ? from[offset + 4] : baseColor[1]
          const b = sampledColor ? from[offset + 5] : baseColor[2]
          const a = sampledAlpha ? from[offset + 6] : baseColor[3]
          const nr = sampledColor ? to[offset + 3] : r
          const ng = sampledColor ? to[offset + 4] : g
          const nb = sampledColor ? to[offset + 5] : b
          const na = sampledAlpha ? to[offset + 6] : a
          color = Math.max(Math.abs(r), Math.abs(g), Math.abs(b), Math.abs(a),
            Math.abs(nr), Math.abs(ng), Math.abs(nb), Math.abs(na)) <= FLOAT_MAX ?
            range ? [clipMix(r, nr, fraction), clipMix(g, ng, fraction), clipMix(b, nb, fraction), clipMix(a, na, fraction)] :
              [clamp01(r), clamp01(g), clamp01(b), clamp01(a)] :
            output.color(colorAt(from, offset), range ? colorAt(to, offset) : undefined, fraction)
          if (applyCurves) {
            color[0] = clamp01(color[0] * red)
            color[1] = clamp01(color[1] * green)
            color[2] = clamp01(color[2] * blue)
            color[3] = clamp01(color[3] * alpha)
          }
        }
        const valid = output.position(position)
        if (valid && range) {
          const x = origin[0] + to[offset], y = origin[1] + to[offset + 1], z = origin[2] + to[offset + 2]
          if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) <= FLOAT_MAX) {
            position[0] = mix(position[0], x, fraction)
            position[1] = mix(position[1], y, fraction)
            position[2] = mix(position[2], z, fraction)
          }
        }
        const scale = sampledScale ? from[offset + 7] : baseScale
        const nextScale = from === to ? undefined : sampledScale ? to[offset + 7] : baseScale
        const point: Point = { position, color, look, scale: output.scale(output.scale(scale, nextScale, fraction) * size),
          velocity: zero, age: tick, life }
        if (badEmission || applyCurves) output.finish(point)
        if (!valid) continue
        frame.count++
        if (look.uv_grid) point.uvGridIndex = selection?.[index] ?? index
        if (keyed) {
          if (command.edgePairs || look.additive || color[3] > MIN_PARTICLE_ALPHA) keyed[index] = point
        } else frame.points.push(point)
      }
      if (keyed) for (let index = 0; index < count; index++) {
        const from = keyed[index]
        if (!from) continue
        const local = index % strand
        const step = command.edgePairs ? 2 : 1
        if (local + step >= strand || command.edgePairs && local % 2 !== 0) continue
        const to = keyed[index + step]
        if (!to) continue
        if (command.edgePairs) {
          const left = keyed[index + 1], right = keyed[index + 3]
          if (left && right) frame.segments.push({ from, to, edge: [left, right], range: [local / (strand - 2), (local + 2) / (strand - 2)] })
        } else frame.segments.push({ from, to,
          before: local > 0 ? keyed[index - 1]?.position : undefined,
          after: local < strand - 2 ? keyed[index + 2]?.position : undefined })
      }
      return output.attach(frame)
    },
  }
}

function usableHistory(history?: Vec3[]) {
  const invalid = history?.findIndex(position => !validPosition(position)) ?? -1
  return invalid < 0 ? history : history?.slice(0, invalid)
}

function motionPositionWrites(rules?: ReadonlyMap<string, Formula>): PositionWrites {
  if (rules?.has('pos')) return [true, true, true]
  return [rules?.has('pos.x') ?? false, rules?.has('pos.y') ?? false, rules?.has('pos.z') ?? false]
}

function applySegmentImpulse(particles: Particle[], impulse: SegmentImpulse) {
  const { start, end, inner, outer, speed, jitter, radial } = impulse
  const [dx, dy, dz] = subtract(end, start)
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (length === 0) return
  const [hx, hy, hz] = multiply([dx, dy, dz], 1 / length)
  const radiusSquared = outer * outer
  for (const particle of particles) {
    const x = particle.position[0] - start[0]
    const y = particle.position[1] - start[1]
    const z = particle.position[2] - start[2]
    const projected = x * hx + y * hy + z * hz
    if (projected < 0 || projected >= length) continue
    const px = x - hx * projected
    const py = y - hy * projected
    const pz = z - hz * projected
    const distanceSquared = px * px + py * py + pz * pz
    if (distanceSquared >= radiusSquared) continue
    const t = clamp01((Math.sqrt(distanceSquared) - inner) / (outer - inner))
    const gain = 1 - t * t * (3 - 2 * t)
    const along = (speed + jitter * mulberry(particle.serial + 39)()) * gain
    const outward = radial * gain
    const velocity = add(particle.velocity, [hx * along + px * outward, hy * along + py * outward, hz * along + pz * outward])
    if (velocity.every(Number.isFinite)) particle.velocity = velocity
  }
}

// The validator and preview both use the same lazy mask, including raw figure positions.
export function composeDrawSampleCount(command: EmitterCommand, resolve?: PointResolver) {
  let candidates: ReturnType<typeof makeSeedReader> | undefined
  const selected = composeSelectedSamples(command, index => (candidates ??= makeSeedReader(command.sample, resolve)).get(index).pos)
  return selected?.length ?? command.sample.count
}

function makeSeedReader(sample: Sample, resolve?: PointResolver): { count: number; get(i: number): Seed } {
  if (sample.kind === 'grid') {
    const { count } = sample
    const position = gridSeedPositions(sample)
    const seed = (i: number): Seed => ({ i, n: count, u: progress(i, count), pos: position(i), localIndex: i })
    if (count > MAX_CACHED_GRID_SEEDS) return { count, get: seed }
    const cached: Seed[] = []
    return { count, get: i => cached[i] ??= seed(i) }
  }
  if (sample.kind === 'figure') {
    const { figure, count, samples } = sample
    const geometry = figure.shape === 'beam' ? { ...figure, shape: 'line' as const, data: { count: samples } }
      : 'count' in figure.data ? { ...figure, data: { ...figure.data, count: samples } } : figure
    const points = sampleFigure(geometry, zero, resolve, MAX_COMPOSE_SAMPLES, composeTextPoints)
    return {
      count,
      get(i) {
        const index = Math.round(progress(i % samples, samples) * (points.length - 1))
        return { i, n: count, u: progress(i, count), pos: points[index].pos, localIndex: i }
      },
    }
  }
  let count = sample.count
  const text = sample.kind === 'text' ? textPoints(sample.text, sample.height, count) : undefined
  if (text) count = text.length
  const local = sample.kind === 'asset' ? resolve?.(sample.target, count) : undefined
  const repeatEach = sample.kind === 'asset' ? sample.repeatEach ?? 1 : 1
  if (sample.kind === 'asset') {
    if (!local?.length) {
      throw new CommandIssue('issue.pointSource', 0, { token: 'name' in sample.target ? sample.target.name
        : 'asset' in sample.target ? sample.target.asset : sample.target.kind })
    }
    count = local.length * repeatEach
    if (count > MAX_RECIPE_SEEDS) throw new CommandIssue('issue.particleLimit', 0)
  }
  let params: number[] | undefined
  const curveAtTime = sample.kind === 'curve' ? curveEvaluator(sample.formula) : undefined
  if (sample.kind === 'curve' && sample.gap !== undefined) {
    params = sampleAdaptiveCurve(u => curveAtTime!(u, 0), sample.gap, count).parameters
    count = params.length
  }
  if (!count) throw new CommandIssue('issue.geometry', 0, { token: sample.kind })
  return {
    count,
    get(i) {
      let u = params?.[i] ?? progress(i, count)
      let pos: Vec3 = zero
      if (sample.kind === 'range') u = sample.from + i * sample.step
      else if (sample.kind === 'text') pos = text![i]
      else if (local) pos = local[Math.floor(i / repeatEach)]
      else if (sample.kind === 'curve') pos = curveAtTime!(u, 0)
      const asset = local?.metadata?.[Math.floor(i / repeatEach)]
      const localIndex = sample.kind === 'text' ||
        sample.kind === 'asset' && sample.target.kind !== 'mesh' && sample.target.kind !== 'image' ? -1 : i
      return { i, n: count, u: asset?.u ?? u, pos, asset, localIndex }
    },
  }
}

function birth(command: EmitterCommand, state: State, seed: Seed, anchor: Vec3, serial: number,
  fieldQuery: ForceQuery | undefined, sampleProgram: ReturnType<typeof composeScratchSampleProgram>, cached = false): Particle {
  const p: Particle = {
    seed, born: state.tick, serial, initial: seed.pos, anchor, position: seed.pos, velocity: zero,
    acceleration: zero, color: command.look.color ?? seed.asset?.color ?? WHITE, scale: command.look.scale ?? 1,
    glow: Number(command.look.glow ?? false), light: 0, values: Object.fromEntries(command.state),
  }
  if (command.phased) {
    const { init, state: initialState } = command.phased
    const vars = particleVars(command, state, p, 0, fieldQuery)
    const initVars = phaseValues(command, init, vars)
    p.constants = Object.fromEntries([...init.lets.keys()].map(key => [key, initVars[key]]))
    applyWrites(p, init.writes, initVars)
    p.values = Object.fromEntries([...initialState.keys()].map(key => [key, 0]))
    p.values = evaluateState(initialState, particleVars(command, state, p, 0, fieldQuery))
  }
  if (sampleProgram) {
    if (!cached) applySample(p, sampleProgram(seed.i, state.tick * 50))
  }
  else if (command.look.colorFormula || command.birth.size || command.lets.size) {
    const vars = particleVars(command, state, p, 0, fieldQuery)
    if (command.look.colorFormula) {
      const rgb = evaluateFormula(command.look.colorFormula, vars, 'rgba')
      if (rgb.some(n => Number.isFinite(n) && (n < 0 || n > 1))) {
        throw new CommandIssue('issue.formulaColor', command.look.colorFormula.offset ?? 0)
      }
      p.color = [rgb[0], rgb[1], rgb[2], rgb[3] ?? p.color[3]]
    }
    applyWrites(p, command.birth, vars)
  }
  p.initial = p.position
  return p
}

function phaseValues(command: EmitterCommand, phase: Phase, vars: Variables) {
  if (!phase.lets.size) return vars
  const scoped = { ...vars }
  const slots = emitterSlots.get(command)
  if (slots) slots.layout.copy(vars, scoped, slots.phase)
  for (const [key, formula] of phase.lets) setFormulaVariable(scoped, key, evaluateFormula(formula, scoped, 'value'))
  return scoped
}

function evaluateState(rules: Map<string, Formula>, vars: Variables, before: Record<string, number> = {}) {
  const state = { ...before }
  for (const [key, formula] of rules) state[key] = evaluateFormula(formula, vars, 'scalar')
  return state
}

function display(command: EmitterCommand, state: State, particle: Particle, tick: number, fieldQuery?: ForceQuery) {
  if (!command.phased) return particle
  const { paint, frame } = command.phased
  if (!paint.writes.size && !frame.writes.size && !command.lets.size) return particle
  const vars = particleVars(command, state, particle, state.tick - particle.born, fieldQuery, 'display', tick)
  const point = { ...particle }
  if (paint.writes.size) applyWrites(point, paint.writes, phaseValues(command, paint, vars))
  if (frame.writes.size) applyWrites(point, frame.writes, phaseValues(command, frame, vars))
  return point
}

function withLets(command: EmitterCommand, vars: Variables) {
  for (const [key, fn] of command.lets) setFormulaVariable(vars, key, fn(vars))
  return vars
}

function emitterClock(command: EmitterCommand, tick: number, variables: Variables): Variables {
  const t = tick * 50
  const scope: Variables = { t, dt: 1, time: formulaTime(t) }
  assignFormulaVariables(scope, variables)
  const slots = emitterSlots.get(command)
  if (slots) slots.layout.attach(scope, slots.base)
  return scope
}

function curveEvaluator(formula: Formula) {
  const cached = curvePrograms.get(formula)
  if (cached) return cached
  const layout = new FormulaSlotLayout(new Set(['u', 't', 'sample.u', 'time.ms', 'time.s', 'time.deltaTicks']))
  const evaluate = layout.bind(formula)
  const frame = layout.frame()
  const run = (u: number, t: number) =>
    evaluateFormula(evaluate, layout.attach({ u, t, sample: { u }, time: formulaTime(t) }, frame), 'vector', 'finite')
  curvePrograms.set(formula, run)
  return run
}

function assignFormulaVariables(scope: Variables, source: Variables | undefined) {
  if (!source) return
  for (const key in source) if (Object.hasOwn(source, key)) setFormulaVariable(scope, key, source[key])
}

const samplePosition: Formula = vars => vars.pos
const storedColor = (value: number) => Number.isFinite(value) ? clamp01(value) : value

function applySample(particle: Particle, values: Variables) {
  particle.position = [...evaluateFormula(samplePosition, values, 'vector')]
  if (values.scale !== undefined) particle.scale = values.scale as number
  const rgb = values.color as Vec3 | undefined
  const alpha = values.alpha as number | undefined
  if (rgb) {
    particle.color = [storedColor(rgb[0]), storedColor(rgb[1]), storedColor(rgb[2]), alpha === undefined ? particle.color[3] : storedColor(alpha)]
  } else if (alpha !== undefined) {
    const [r, g, b] = particle.color
    particle.color = [r, g, b, storedColor(alpha)]
  }
}

function applyCachedSample(particle: Particle, samples: Float64Array, color: boolean, opacity: boolean, size: boolean) {
  const offset = (particle.seed.cacheIndex ?? particle.seed.i) * COMPOSE_SAMPLE_STRIDE
  const x = samples[offset], y = samples[offset + 1], z = samples[offset + 2]
  const r = samples[offset + 3], g = samples[offset + 4], b = samples[offset + 5]
  const alpha = samples[offset + 6], scale = samples[offset + 7]
  particle.position = [x, y, z]
  if (size) particle.scale = scale
  if (color) {
    particle.color = [storedColor(r), storedColor(g), storedColor(b), opacity ? storedColor(alpha) : particle.color[3]]
  } else if (opacity) {
    const [red, green, blue] = particle.color
    particle.color = [red, green, blue, storedColor(alpha)]
  }
}

function particleVars(command: EmitterCommand, state: State, p: Particle, age: number, fieldQuery?: ForceQuery,
  stage: FormulaStage = 'default', exactTick = state.tick) {
  const { i, n, u, pos, asset } = p.seed
  const slots = emitterSlots.get(command)
  const inputs = slots?.stages[stage]
  const roots = inputs?.roots
  const ordinal = p.serial
  const t = exactTick * 50
  const progress = command.life > 0 ? age / command.life : 0
  // Keep the raw channels for diagnostics while exposing the values committed by the game to the next formula pass.
  const color = p.color.every(Number.isFinite) ? p.color : p.color.map(value => finiteAppearance(value, 1))
  const scale = finiteAppearance(p.scale, FLOAT_MAX)
  const glow = finiteAppearance(p.glow, 1)
  const light = finiteAppearance(p.light, 15)
  const scope: Variables = {
    i: command.phased ? ordinal : i, n, u, t, dt: 1, age, life: command.life, progress,
    pos: p.position, velocity: p.velocity, acceleration: p.acceleration, color, scale,
    glow, light, sx: pos[0], sy: pos[1], sz: pos[2],
  }
  if (!roots || roots.has('color')) formulaColor(color)
  if (!roots || roots.has('time')) scope.time = formulaTime(t)
  if (!roots || roots.has('particle')) scope.particle = {
    ageTicks: age, lifeTicks: command.life, progress, scale, glow, light,
  }
  if (!roots || roots.has('initial')) scope.initial = { pos: p.initial }
  if (!roots || roots.has('seed')) scope.seed = { pos }
  if (!roots || roots.has('world') || roots.has('field')) {
    const position = add(p.anchor, p.position)
    if (!roots || roots.has('world')) scope.world = { pos: position }
    if (!roots || roots.has('field')) scope.field = { acceleration: fieldQuery?.(position, state.tick) ?? zero }
  }
  if (!roots || roots.has('sample')) {
    const sample: Variables = { localIndex: i, index: command.phased ? ordinal : p.seed.localIndex, ordinal, u, count: n,
      normal: asset?.normal ?? zero, hasUv: Boolean(asset?.uv), face: asset?.face ?? -1, area: asset?.area ?? 0 }
    if (!inputs || inputs.sampleUv) sample.uv = { u: asset?.uv?.[0] ?? 0, v: asset?.uv?.[1] ?? 0 }
    scope.sample = sample
  }
  assignFormulaVariables(scope, state.variables)
  assignFormulaVariables(scope, p.constants)
  assignFormulaVariables(scope, p.values)
  if (slots && inputs) inputs.load(scope, slots.base)
  return withLets(command, scope)
}

function applyWrites(particle: Particle, rules: Map<string, Formula>, vars: Variables) {
  for (const [field, formula] of rules) {
    if (Object.hasOwn(particle.values, field)) {
      particle.values = { ...particle.values, [field]: evaluateFormula(formula, vars, 'scalar') }
      continue
    }
    if (field === 'scale' || field === 'glow' || field === 'light') {
      particle[field] = evaluateFormula(formula, vars, 'scalar')
    } else if (field === 'color') {
      const rgba = evaluateFormula(formula, vars, 'rgba')
      const alpha = rgba.length === 4 && !rules.has('color.a') ? storedColor(rgba[3]) : particle.color[3]
      particle.color = [storedColor(rgba[0]), storedColor(rgba[1]), storedColor(rgba[2]), alpha]
    } else {
      const vector = vectorTargets.get(field)
      const colorAxis = colorAxes.get(field)
      if (vector) {
        const { target, axis } = vector
        if (axis === undefined) {
          particle[target] = [...evaluateFormula(formula, vars, 'vector')]
          continue
        }
        const value: Vec3 = [...particle[target]]
        value[axis] = evaluateFormula(formula, vars, 'scalar')
        particle[target] = value
      } else if (colorAxis !== undefined) {
        const color: RGBA = [...particle.color]
        color[colorAxis] = storedColor(evaluateFormula(formula, vars, 'scalar'))
        particle.color = color
      } else throw new CommandIssue('issue.output', formula.offset ?? 0, { token: field })
    }
  }
}
