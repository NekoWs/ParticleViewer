import { clamp01, mix, type RGBA } from '../command/appearance.ts'
import type { EmitterCommand } from '../command/emitter.ts'
import { compileNumericSlots, evaluateFormula, formulaReturnsNumber, type Formula } from '../command/formula.ts'
import { gridSeedPositions } from '../command/grid-seeds.ts'
import type { Vec3 } from '../command/input.ts'
import { add, progress } from './geometry.ts'
import { EMPTY_FRAME, WHITE, type Point, type Preview } from './model.ts'

const axes = ['x', 'y', 'z'] as const
const zeroVelocity: Vec3 = [0, 0, 0]
type NumericProgram = NonNullable<ReturnType<typeof compileNumericSlots>>
type SeedInput = (position: Vec3, index: number) => number
type TickInput = (age: number) => number

/** A full, deterministic burst that only writes one position or velocity component. */
export function independentGridEmission(command: EmitterCommand, duration: number, warnings: string[]): Preview | undefined {
  const { sample, look, origin, life } = command
  if (sample.kind !== 'grid' || command.action !== 'burst' || command.mode !== 'instanced' || command.from !== 0 || life < 1 ||
    command.phased || command.parent || command.replacement || command.orbit || command.follow || command.kill || command.strand ||
    command.subemit || command.updates.size || command.variables.size || command.state.size || look.colorFormula || look.trail ||
    look.red_curve || look.green_curve || look.blue_curve || look.alpha_curve || look.size_curve ||
    command.motion.size !== 1) return

  const [field, output] = command.motion.entries().next().value!
  const integratesVelocity = field.startsWith('velocity.')
  const axis = axes.findIndex(axis => field === `${integratesVelocity ? 'velocity' : 'pos'}.${axis}`)
  if (axis < 0 || (integratesVelocity ? command.birth.size !== 0 : command.birth.size !== 1 || command.birth.get(field) !== output)) return

  let width = 0
  const inputs = new Map<string, number>()
  const numeric = new Set<string>()
  const temporal = new Set<number>()
  const seeds: { slot: number; value: SeedInput }[] = []
  const clocks: { slot: number; value: TickInput }[] = []
  const register = (names: string[]) => {
    const slot = width++
    for (const name of names) {
      inputs.set(name, slot)
      numeric.add(name)
    }
    return slot
  }
  const seedInput = (names: string[], value: SeedInput) => {
    const slot = register(names)
    seeds.push({ slot, value })
    return slot
  }
  const tickInput = (names: string[], value: TickInput) => {
    const slot = register(names)
    temporal.add(slot)
    clocks.push({ slot, value })
  }
  for (const [component, name] of axes.entries()) {
    const names = [`seed.pos.${name}`]
    if (component !== axis) names.push(`pos.${name}`)
    if (integratesVelocity || component !== axis) names.push(`initial.pos.${name}`)
    seedInput(names, position => position[component])
  }
  const positionSlot = integratesVelocity ? seedInput([`pos.${axes[axis]}`], position => position[axis]) : -1
  if (integratesVelocity) temporal.add(positionSlot)
  seedInput(['i', 'sample.localIndex', 'sample.index'], (_position, index) => index)
  const ordinalSlot = register(['sample.ordinal'])
  seedInput(['n', 'sample.count'], () => sample.count)
  seedInput(['u', 'sample.u'], (_position, index) => progress(index, sample.count))
  seedInput(['dt', 'time.deltaTicks'], () => 1)
  seedInput(['life', 'particle.lifeTicks'], () => life)
  tickInput(['age', 'particle.ageTicks'], age => age)
  tickInput(['t', 'time.ms'], age => age * 50)
  tickInput(['time.s'], age => age * 50 / 1000)
  tickInput(['progress', 'particle.progress'], age => age / life)

  const bindings: { slot: number; program: NumericProgram; changes: boolean }[] = []
  for (const [name, formula] of command.lets) {
    if (!formulaReturnsNumber(formula, numeric)) return
    const program = compileNumericSlots(formula, inputs)
    if (!program) return
    const slot = register([name])
    const changes = [...program.reads].some(input => temporal.has(input))
    if (changes) temporal.add(slot)
    bindings.push({ slot, program, changes })
  }
  if (!formulaReturnsNumber(output, numeric)) return
  const motion = compileNumericSlots(output, inputs)
  const filter = command.filter && compileNumericSlots(command.filter, inputs)
  if (!motion || command.filter && (!filter || !integratesVelocity && [...filter.reads].some(slot => temporal.has(slot)))) return

  const scratch = new Float64Array(width)
  const rawPosition = gridSeedPositions(sample)
  const animated = bindings.filter(binding => binding.changes)
  const used = new Set([...motion.reads, ...animated.flatMap(binding => [...binding.program.reads])])
  const columns = [...used].filter(slot => !temporal.has(slot)).map(slot => ({ slot, values: new Float64Array(sample.count) }))
  const positions = new Float64Array(sample.count * 3)
  const initial = new Float64Array(sample.count)
  const ordinals = look.uv_grid ? new Uint32Array(sample.count) : undefined
  const motionFormula: Formula = () => motion.evaluate(scratch)
  motionFormula.offset = output.offset
  const predicate: Formula = () => filter!.evaluate(scratch)
  predicate.offset = command.filter?.offset
  const scope = {}
  const outputAt = () => evaluateFormula(motionFormula, scope, 'scalar')
  const setClock = (age: number) => {
    for (const { slot, value } of clocks) scratch[slot] = value(age)
  }
  const initialize = (position: Vec3, index: number, ordinal = index) => {
    for (const { slot, value } of seeds) scratch[slot] = value(position, index)
    scratch[ordinalSlot] = ordinal
    for (const { slot, program } of bindings) scratch[slot] = program.evaluate(scratch) as number
    return integratesVelocity ? position[axis] : outputAt()
  }

  setClock(0)
  const bounds: Vec3[] = []
  const boundCount = Math.min(48, sample.count)
  for (let i = 0; i < boundCount; i++) {
    const index = Math.floor(progress(i, boundCount) * (sample.count - 1))
    const position = rawPosition(index)
    // The sparse bounds probe has its own serials, even when it skips seeds.
    position[axis] = initialize(position, index, i)
    const world = add(origin, position)
    bounds.push(world, world, world, world, world)
  }

  let count = 0
  for (let index = 0; index < sample.count; index++) {
    const position = rawPosition(index)
    const value = initialize(position, index)
    if (filter && !evaluateFormula(predicate, scope, 'boolean')) continue
    if (ordinals) ordinals[count] = index
    for (const { slot, values } of columns) values[count] = scratch[slot]
    position[axis] = value
    positions.set(add(origin, position), count * 3)
    initial[count++] = value
  }

  const animates = integratesVelocity || animated.length > 0 || [...motion.reads].some(slot => temporal.has(slot))
  type Keyframe = { positions: Float64Array; velocities?: Float64Array }
  const birth: Keyframe = { positions: initial }
  const keyframes = new Map<number, Keyframe>()
  let validatedThrough = 0
  function evaluateTick(age: number, target?: Keyframe, previous?: Keyframe) {
    setClock(age)
    for (let i = 0; i < count; i++) {
      for (const column of columns) scratch[column.slot] = column.values[i]
      if (previous) scratch[positionSlot] = previous.positions[i]
      for (const { slot, program } of animated) scratch[slot] = program.evaluate(scratch) as number
      const value = outputAt()
      if (target?.velocities && previous) {
        const velocity = value + 0 // Generic integration adds the zero acceleration before moving.
        target.velocities[i] = velocity
        target.positions[i] = previous.positions[i] + velocity
      } else if (target) target.positions[i] = value
    }
  }

  function validateThrough(age: number) {
    // Validate newly skipped ages so a seek still reports the first invalid formula result.
    while (animates && validatedThrough < age) {
      evaluateTick(validatedThrough + 1)
      validatedThrough++
    }
  }

  function at(age: number): Keyframe {
    if (age === 0) return birth
    const existing = keyframes.get(age)
    if (existing) return existing
    if (integratesVelocity) {
      // Integrate locally, retaining the nearest recent state for subsequent forward playback or seeks.
      let start = 0
      let previous = birth
      for (const [tick, frame] of keyframes) if (tick > start && tick < age) {
        start = tick
        previous = frame
      }
      const frame = { positions: new Float64Array(count), velocities: new Float64Array(count) }
      for (let tick = start + 1; tick <= age; tick++) {
        evaluateTick(tick, frame, previous)
        // Each update reads and writes only the same particle's offset.
        previous = frame
      }
      return remember(age, frame)
    }
    validateThrough(age - 1)
    const frame = { positions: new Float64Array(count) }
    evaluateTick(age, frame)
    validatedThrough = Math.max(validatedThrough, age)
    return remember(age, frame)
  }

  function remember(age: number, frame: Keyframe) {
    keyframes.set(age, frame)
    if (keyframes.size > 5) keyframes.delete(keyframes.keys().next().value!)
    return frame
  }

  const color = (look.color ?? WHITE).map(clamp01) as RGBA
  const scale = look.scale ?? 1
  return {
    duration, anchor: origin, bounds, warnings, textures: look.texture ? [look.texture] : [],
    frame(tick) {
      if (tick < 0 || !count) return EMPTY_FRAME
      if (tick >= life) {
        if (integratesVelocity) at(life - 1)
        else validateThrough(life - 1)
        return EMPTY_FRAME
      }
      const whole = Math.floor(tick)
      const fraction = tick - whole
      const from = animates ? at(whole) : birth
      const to = animates && fraction > 0 && whole + 1 < life && tick < duration - 1 ? at(whole + 1) : from
      const points: Point[] = new Array(count)
      for (let i = 0; i < count; i++) {
        const offset = i * 3
        const position: Vec3 = [positions[offset], positions[offset + 1], positions[offset + 2]]
        const start = origin[axis] + from.positions[i]
        position[axis] = to === from ? start : mix(start, origin[axis] + to.positions[i], fraction)
        const velocity: Vec3 = from.velocities ? [0, 0, 0] : zeroVelocity
        if (from.velocities) velocity[axis] = from.velocities[i]
        const point: Point = { position, color, look, scale, velocity, age: tick, life }
        if (ordinals) point.uvGridIndex = ordinals[i]
        points[i] = point
      }
      return { points, segments: [], count }
    },
  }
}
