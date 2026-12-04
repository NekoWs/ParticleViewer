import { clamp01, curveAt, mix, mixColor, type RGBA } from '../command/appearance.ts'
import type { EmitterCommand, Sample } from '../command/emitter.ts'
import { evaluateFormula, type Formula, type Variables } from '../command/formula.ts'
import { CommandIssue, MAX_PARTICLES, type Vec3 } from '../command/input.ts'
import { add, mixPosition, multiply, progress, subtract, textPoints } from './geometry.ts'
import { EMPTY_FRAME, WHITE, type Frame, type Point, type Preview } from './model.ts'

type Seed = { pos: Vec3; u: number; i: number; n: number }
type Particle = {
  seed: Seed; born: number; serial: number; initial: Vec3; anchor: Vec3
  position: Vec3; velocity: Vec3; acceleration: Vec3; color: RGBA; scale: number; glow: number; light: number
}
type State = { tick: number; cursor: number; variables: Variables; particles: Particle[] }
const zero: Vec3 = [0, 0, 0]
const axes = new Map([['x', 0], ['y', 1], ['z', 2], ['r', 0], ['g', 1], ['b', 2], ['a', 3]])
const MAX_SIMULATION_TICKS = 400

export function emission(command: EmitterCommand): Preview {
  const { sample, look } = command
  const warnings: string[] = []
  if (command.dryrun || !command.action) {
    return { anchor: command.origin, duration: 1, bounds: [command.origin], frame: () => EMPTY_FRAME,
      warnings: [command.dryrun ? 'warning.dryrun' : 'warning.emitterInactive'] }
  }
  const curve = sample.kind === 'curve' ? sample : undefined
  const seeds = makeSeedReader(sample)
  const theoreticalBirths = Math.ceil(seeds.count / command.rate) * command.interval
  const lastEmission = command.action === 'burst' && command.maximum >= Math.min(command.rate, seeds.count)
    ? Math.min(command.until, command.from + theoreticalBirths) : command.until
  const finish = curve ? curve.duration : lastEmission + Math.max(0, command.life)
  const duration = Math.max(1, Math.min(finish, command.from + MAX_SIMULATION_TICKS))
  if (!Number.isFinite(finish) || finish > duration || command.life < 0 && !curve) warnings.push('warning.emitterWindow')
  if (command.maximum > MAX_PARTICLES || command.rate > MAX_PARTICLES) warnings.push('warning.emitterCapacity')
  if (command.updates.size && command.from > MAX_SIMULATION_TICKS) throw new CommandIssue('issue.emitterWindow', 0, {}, 'unsupported')
  const before = (): State => ({
    tick: !curve && !command.updates.size ? command.from - 1 : -1, cursor: 0,
    variables: Object.fromEntries(command.variables), particles: [],
  })
  let current = before()
  let previous = current
  const checkpoints = new Map<number, State>()
  const anchorAt = (state: State) => add(command.origin, command.orbit
    ? evaluateFormula(command.orbit, withLets(command, { ...state.variables, t: state.tick * 50, dt: 1 }), 'vector') : zero)

  function step(state: State): State {
    const tick = state.tick + 1
    const oldValues = { ...state.variables, t: tick * 50, dt: 1 }
    const updates = command.updates.size ? withLets(command, oldValues) : oldValues
    const variables: Variables = { ...state.variables }
    for (const [key, formula] of command.updates) variables[key] = evaluateFormula(formula, updates, 'scalar')
    const next: State = { tick, cursor: state.cursor, variables, particles: [] }
    const anchor = anchorAt(next)
    const limit = Math.min(command.maximum, MAX_PARTICLES)
    for (const old of state.particles) {
      const age = tick - old.born
      if (curve ? tick >= curve.duration : command.life >= 0 && age >= command.life) continue
      const particle = { ...old }
      if (curve?.live) {
        const u = old.seed.u
        const at = (time: number) => evaluateFormula(curve.formula, { u, t: time * 50 }, 'vector')
        particle.position = add(old.position, subtract(at(tick), at(tick - 1)))
      }
      const vars = particleVars(command, next, particle, age)
      if (command.kill && evaluateFormula(command.kill, vars, 'boolean')) continue
      applyWrites(particle, command.motion, vars)
      particle.velocity = add(particle.velocity, particle.acceleration)
      particle.position = add(particle.position, particle.velocity)
      if (command.follow) particle.anchor = anchor
      next.particles.push(particle)
    }
    const emits = curve ? tick === 0 : tick >= command.from && tick < command.until && (tick - command.from) % command.interval === 0
    if (!emits) return next
    const rate = curve ? seeds.count : Math.min(command.rate, MAX_PARTICLES)
    for (let i = 0; i < rate && next.particles.length < limit; i++) {
      if ((command.action === 'burst' || curve) && next.cursor >= seeds.count) break
      const seed = seeds.get(next.cursor % seeds.count)
      const particle = birth(command, next, seed, anchor, next.cursor++)
      const vars = particleVars(command, next, particle, 0)
      if (command.filter && !evaluateFormula(command.filter, vars, 'boolean') || command.kill && evaluateFormula(command.kill, vars, 'boolean')) continue
      next.particles.push(particle)
    }
    return next
  }

  function at(tick: number) {
    if (tick < current.tick - 1) {
      current = [...checkpoints.values()].reverse().find(state => state.tick < tick) ?? before()
      previous = current
    }
    while (current.tick < tick) {
      previous = current
      current = step(current)
      if (current.tick % 25 === 0 && !checkpoints.has(current.tick)) {
        checkpoints.set(current.tick, current)
        if (checkpoints.size > 10) checkpoints.delete(checkpoints.keys().next().value!)
      }
    }
    return current.tick === tick ? current : previous
  }

  const first = before()
  first.tick = curve ? 0 : command.from
  const initialAnchor = anchorAt(first)
  const bounds = Array.from({ length: Math.min(48, seeds.count) }, (_, i) => {
    const seed = seeds.get(Math.floor(progress(i, Math.min(48, seeds.count)) * (seeds.count - 1)))
    const particle = birth(command, first, seed, initialAnchor, i)
    const atBirth = add(particle.anchor, particle.position)
    const age = Math.min(40, command.life > 0 ? command.life : 40)
    return [atBirth, ...[age / 4, age / 2, age * .75, age].map(tick => add(atBirth,
      add(multiply(particle.velocity, tick), multiply(particle.acceleration, tick * (tick + 1) / 2))))]
  }).flat()
  if (first.tick === 0) step(before())
  return {
    duration, anchor: command.origin, bounds, warnings,
    frame(tick) {
      if (!curve && tick < command.from || curve && tick >= curve.duration) return EMPTY_FRAME
      const baseTick = Math.floor(tick)
      const a = at(baseTick)
      const next = tick > baseTick && tick < duration - 1 ? at(baseTick + 1) : a
      const fraction = tick - baseTick
      const advanced = next === a ? undefined : new Map(next.particles.map(particle => [particle.serial, particle]))
      const points: Point[] = []
      const keyed = new Map<number, Point>()
      const frame: Frame = { points, segments: [], count: a.particles.length }
      for (const p of a.particles) {
        const b = advanced?.get(p.serial) ?? p
        const age = tick - p.born
        const color = mixColor(p.color, b.color, fraction)
        color[0] = clamp01(color[0] * curveAt(look.red_curve, age))
        color[1] = clamp01(color[1] * curveAt(look.green_curve, age))
        color[2] = clamp01(color[2] * curveAt(look.blue_curve, age))
        color[3] = clamp01(color[3] * curveAt(look.alpha_curve, age))
        const view: Point = {
          position: mixPosition(add(p.anchor, p.position), add(b.anchor, b.position), fraction), color,
          look: Boolean(p.glow) === Boolean(look.glow) ? look : { ...look, glow: Boolean(p.glow) },
          scale: mix(p.scale, b.scale, fraction) * curveAt(look.size_curve, age), velocity: p.velocity,
          age, life: curve ? curve.duration - p.born : command.life,
        }
        if (command.strand) keyed.set(p.serial, view)
        else points.push(view)
      }
      if (command.strand) {
        for (const [index, from] of keyed) {
          const step = command.edgePairs ? 2 : 1
          if (index % command.strand + step >= command.strand) continue
          const to = keyed.get(index + step)
          if (to) frame.segments.push({ from, to, width: (look.size?.[0] ?? .1) * from.scale })
        }
      }
      return frame
    },
  }
}

function makeSeedReader(sample: Sample): { count: number; get(i: number): Seed } {
  let count = sample.count
  const text = sample.kind === 'text' ? textPoints(sample.text, sample.height, count) : undefined
  if (text) count = text.length
  let params: number[] | undefined
  if (sample.kind === 'curve' && sample.gap !== undefined) {
    const { formula, gap } = sample
    const position = (u: number) => evaluateFormula(formula, { u, t: 0 }, 'vector')
    const initialCount = Math.min(33, count)
    params = Array.from({ length: initialCount }, (_, i) => progress(i, initialCount))
    let i = 0
    while (params.length < count && i < params.length - 1) {
      const a = params[i]
      const b = params[i + 1]
      if (Math.hypot(...subtract(position(a), position(b))) > gap && b - a > 1e-8) params.splice(i + 1, 0, (a + b) / 2)
      else i++
    }
    count = params.length
  }
  if (!count) throw new CommandIssue('issue.geometry', 0, { token: sample.kind })
  return {
    count,
    get(i) {
      let u = params?.[i] ?? progress(i, count)
      let pos: Vec3 = zero
      if (sample.kind === 'range') u = sample.from + i * sample.step
      else if (sample.kind === 'grid') {
        const [, y, z] = sample.cells
        pos = add(sample.from, [Math.floor(i / (y * z)) * sample.step, Math.floor(i / z) % y * sample.step, i % z * sample.step])
      } else if (sample.kind === 'text') pos = text![i]
      else if (sample.kind === 'curve') pos = evaluateFormula(sample.formula, { u, t: 0 }, 'vector')
      return { i, n: count, u, pos }
    },
  }
}

function birth(command: EmitterCommand, state: State, seed: Seed, anchor: Vec3, serial: number): Particle {
  const p: Particle = {
    seed, born: state.tick, serial, initial: seed.pos, anchor, position: seed.pos, velocity: zero,
    acceleration: zero, color: command.look.color ?? WHITE, scale: command.look.scale ?? 1,
    glow: Number(command.look.glow ?? false), light: 0,
  }
  const vars = particleVars(command, state, p, 0)
  if (command.look.colorFormula) {
    const rgb = evaluateFormula(command.look.colorFormula, vars, 'vector')
    if (rgb.some(n => n < 0 || n > 1)) throw new CommandIssue('issue.formulaColor', command.look.colorFormula.offset ?? 0)
    p.color = [...rgb, p.color[3]]
  }
  applyWrites(p, command.birth, vars)
  p.initial = p.position
  return p
}

function withLets(command: EmitterCommand, vars: Variables) {
  if (!command.lets.size) return vars
  const scope = { ...vars }
  for (const [key, fn] of command.lets) scope[key] = fn(scope)
  return scope
}

function particleVars(command: EmitterCommand, state: State, p: Particle, age: number) {
  const { i, n, u, pos } = p.seed
  return withLets(command, {
    ...state.variables, i, n, u, t: state.tick * 50, dt: 1, age, life: command.life,
    progress: command.life > 0 ? age / command.life : 0, pos: p.position, initial: { pos: p.initial },
    seed: { pos }, velocity: p.velocity, acceleration: p.acceleration, color: p.color, scale: p.scale,
    glow: p.glow, light: p.light, sx: pos[0], sy: pos[1], sz: pos[2], world: { pos: add(p.anchor, p.position) },
  })
}

function applyWrites(particle: Particle, rules: Map<string, Formula>, vars: Variables) {
  for (const [field, fn] of rules) {
    const [key, component] = field.split('.')
    if (key === 'scale' || key === 'glow' || key === 'light') {
      particle[key] = evaluateFormula(fn, vars, 'scalar')
    } else if (key === 'color') {
      const color: RGBA = [...particle.color]
      if (component) color[axes.get(component)!] = clamp01(evaluateFormula(fn, vars, 'scalar'))
      else color.splice(0, 3, ...evaluateFormula(fn, vars, 'vector').map(clamp01))
      particle.color = color
    } else {
      const target = key === 'pos' ? 'position' : key === 'velocity' ? 'velocity' : 'acceleration'
      const value: Vec3 = [...particle[target]]
      if (component) value[axes.get(component)!] = evaluateFormula(fn, vars, 'scalar')
      else value.splice(0, 3, ...evaluateFormula(fn, vars, 'vector'))
      particle[target] = value
    }
  }
}
