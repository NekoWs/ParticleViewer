import { clamp01, mix, type RGBA } from '../command/appearance.ts'
import type { EmitterCommand } from '../command/emitter.ts'
import { compileNumericSlots, evaluateFormula, formulaReturnsNumber, type Formula } from '../command/formula.ts'
import { gridSeedPositions } from '../command/grid-seeds.ts'
import type { Vec3 } from '../command/input.ts'
import { add, progress } from './geometry.ts'
import { EMPTY_FRAME, WHITE, type Point, type Preview } from './model.ts'

const axes = ['x', 'y', 'z'] as const
const velocity: Vec3 = [0, 0, 0]
type NumericProgram = NonNullable<ReturnType<typeof compileNumericSlots>>
type SeedInput = (position: Vec3, index: number) => number
type TickInput = (age: number) => number

/** A full, deterministic burst whose only write is independent of its previous value. */
export function independentGridEmission(command: EmitterCommand, duration: number, warnings: string[]): Preview | undefined {
  const { sample, look, origin, life } = command
  if (sample.kind !== 'grid' || command.action !== 'burst' || command.mode !== 'instanced' || command.from !== 0 || life < 1 ||
    command.phased || command.parent || command.replacement || command.orbit || command.follow || command.kill || command.strand ||
    command.subemit || command.updates.size || command.variables.size || command.state.size || look.colorFormula || look.trail ||
    look.red_curve || look.green_curve || look.blue_curve || look.alpha_curve || look.size_curve ||
    command.birth.size !== 1 || command.motion.size !== 1) return

  const [field, output] = command.birth.entries().next().value!
  const axis = axes.findIndex(axis => field === `pos.${axis}`)
  if (axis < 0 || command.motion.get(field) !== output) return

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
  const seedInput = (names: string[], value: SeedInput) => seeds.push({ slot: register(names), value })
  const tickInput = (names: string[], value: TickInput) => {
    const slot = register(names)
    temporal.add(slot)
    clocks.push({ slot, value })
  }
  for (const [component, name] of axes.entries()) {
    const names = [`seed.pos.${name}`]
    // The output coordinate can change both the post-birth initial position and the next tick's input.
    if (component !== axis) names.push(`pos.${name}`, `initial.pos.${name}`)
    seedInput(names, position => position[component])
  }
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
  if (!motion || command.filter && (!filter || [...filter.reads].some(slot => temporal.has(slot)))) return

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
    return outputAt()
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
    initial[count++] = origin[axis] + value
  }

  const stationary = !animated.length && [...motion.reads].every(slot => !temporal.has(slot))
  const keyframes = new Map([[0, initial]])
  let validatedThrough = 0
  function evaluateTick(age: number, values?: Float64Array) {
    setClock(age)
    for (let i = 0; i < count; i++) {
      for (const column of columns) scratch[column.slot] = column.values[i]
      for (const { slot, program } of animated) scratch[slot] = program.evaluate(scratch) as number
      const value = outputAt()
      if (values) values[i] = origin[axis] + value
    }
  }

  function validateThrough(age: number) {
    // Validate newly skipped ages so a seek still reports the first invalid formula result.
    while (!stationary && validatedThrough < age) {
      evaluateTick(validatedThrough + 1)
      validatedThrough++
    }
  }

  function at(age: number) {
    const existing = keyframes.get(age)
    if (existing) return existing
    validateThrough(age - 1)
    const values = new Float64Array(count)
    evaluateTick(age, values)
    validatedThrough = Math.max(validatedThrough, age)
    keyframes.set(age, values)
    if (keyframes.size > 5) keyframes.delete(keyframes.keys().next().value!)
    return values
  }

  const color = (look.color ?? WHITE).map(clamp01) as RGBA
  const scale = look.scale ?? 1
  return {
    duration, anchor: origin, bounds, warnings, textures: look.texture ? [look.texture] : [],
    frame(tick) {
      if (tick < 0 || !count) return EMPTY_FRAME
      if (tick >= life) {
        validateThrough(life - 1)
        return EMPTY_FRAME
      }
      const whole = Math.floor(tick)
      const fraction = tick - whole
      const from = stationary ? initial : at(whole)
      const to = !stationary && fraction > 0 && whole + 1 < life && tick < duration - 1 ? at(whole + 1) : from
      const points: Point[] = new Array(count)
      for (let i = 0; i < count; i++) {
        const offset = i * 3
        const position: Vec3 = [positions[offset], positions[offset + 1], positions[offset + 2]]
        position[axis] = to === from ? from[i] : mix(from[i], to[i], fraction)
        const point: Point = { position, color, look, scale, velocity, age: tick, life }
        if (ordinals) point.uvGridIndex = ordinals[i]
        points[i] = point
      }
      return { points, segments: [], count }
    },
  }
}
