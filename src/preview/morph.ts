import { clamp01, mix } from '../command/appearance.ts'
import { evaluateFormula, FormulaSlotLayout, type Formula } from '../command/formula.ts'
import { CommandIssue, type Vec3 } from '../command/input.ts'
import type { MorphOptions, PointResolver } from '../command/morph.ts'
import { add, mixPosition, multiply, progress, subtract, tau } from './geometry.ts'
import { allocateMorph, distanceSquared } from './morph-allocation.ts'
import { validPosition } from './particle-output.ts'
import { pointSource } from './pointsets.ts'

export type Pose = { position: Vec3; velocity?: Vec3; yaw?: number; pitch?: number; size?: number }
type Slot = Pose & { control1?: Vec3; control2?: Vec3 }
type Track = { origin: Pose; pose: Pose; slot: number; delay: number; duration: number; done: boolean; returnTo?: Slot }
type Snapshot = { tick: number; legTick: number; remaining: number; tracks: Track[]; slots: Slot[]; completedAt?: number }

const zero: Vec3 = [0, 0, 0]
const easings: Record<MorphOptions['easing'], (t: number) => number> = {
  linear: t => t,
  in_quad: t => t * t,
  out_quad: t => 1 - (1 - t) ** 2,
  in_out_quad: t => t < .5 ? 2 * t ** 2 : 1 - 2 * (1 - t) ** 2,
  out_cubic: t => 1 - (1 - t) ** 3,
  in_out_cubic: t => t < .5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3,
  out_back: t => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
}

function prepareSlots(options: MorphOptions, members: number, anchor: Vec3, source?: Vec3[]): (ticks: number) => Slot[] {
  const { target, space } = options
  if (target.kind !== 'formula') {
    if (!source?.length) throw new CommandIssue('issue.pointSource', options.offset,
      { token: 'asset' in target ? target.asset : 'name' in target ? target.name : target.kind })
    const positions = source.map(position => {
      if (target.kind === 'group') return space === 'local' ? subtract(position, anchor) : position
      return space === 'world' ? add(position, anchor) : position
    })
    const slots = positions.map(position => ({ position }))
    return () => slots
  }
  const count = target.count ?? members
  const slots = new FormulaSlotLayout(new Set(['i', 'n', 'u', 't']))
  const optional = (formula?: Formula) => formula && slots.bind(formula)
  const positionFormula = slots.bind(target.position)
  const sizeFormula = optional(options.size), yaw = optional(options.yaw), pitch = optional(options.pitch)
  const control1 = optional(options.control1), control2 = optional(options.control2)
  const frame = slots.frame()
  return (ticks: number): Slot[] => Array.from({ length: count }, (_, i) => {
    const vars = slots.attach({ i, n: count, u: progress(i, count), t: ticks * 50 }, frame)
    const position = evaluateFormula(positionFormula, vars, 'vector', 'finite')
    const size = sizeFormula && evaluateFormula(sizeFormula, vars, 'scalar', 'finite')
    if (size !== undefined && (size < 0 || size > 3.402823466e38)) throw new CommandIssue('issue.morphSize', options.size?.offset ?? options.offset)
    return { position, size,
      yaw: yaw && evaluateFormula(yaw, vars, 'scalar', 'finite'),
      pitch: pitch && evaluateFormula(pitch, vars, 'scalar', 'finite'),
      control1: control1 && evaluateFormula(control1, vars, 'vector', 'finite'),
      control2: control2 && evaluateFormula(control2, vars, 'vector', 'finite') }
  })
}

export function makeMorph(options: MorphOptions, start: Pose[], anchor: Vec3, resolve?: PointResolver, targetPoints?: Vec3[]) {
  const slotsAt = prepareSlots(options, start.length, anchor,
    options.target.kind === 'formula' ? undefined : targetPoints ?? pointSource(options.target, start.length, resolve))
  const cells = slotsAt(0)
  const local = options.space === 'local'
  const origins = start.map(pose => local ? { ...pose, position: subtract(pose.position, anchor) } : pose)
  const positions = origins.map(pose => pose.position)
  const targets = cells.map(slot => slot.position)
  const slots = options.allocation === 'index' ? allocateMorph(positions, targets, options.allocation)
    : allocateMorph(positions.filter(validPosition), targets, options.allocation)
  let nextSlot = 0
  const assigned = Int32Array.from(positions, (position, i) => !validPosition(position) ? -1 :
    slots[options.allocation === 'index' ? i : nextSlot++])
  const distances = origins.map(({ position }, i) => assigned[i] < 0 ? 0 : Math.sqrt(distanceSquared(position, cells[assigned[i]].position)))
  const order = distances.map((_, i) => i).sort((a, b) => distances[b] - distances[a] || a - b)
  const delays = new Array<number>(order.length)
  for (let j = 0; j < order.length; j++) delays[order[j]] = options.stagger * j / Math.max(1, order.length - 1)
  const duration = (distance: number) => Math.max(1e-6, options.ticks, options.max_speed > 0 ? distance / options.max_speed : 0,
    options.max_accel > 0 ? 2 * Math.sqrt(distance / options.max_accel) : 0)
  const tracks: Track[] = origins.map((origin, i) => ({ origin, pose: origin, slot: assigned[i], delay: delays[i],
    duration: duration(distances[i]), done: assigned[i] < 0 }))
  const initial: Snapshot = { tick: 0, legTick: 0, tracks, slots: cells, remaining: options.loop }
  const analytic = !options.dynamic && !options.max_speed && !options.keep_velocity && !options.loop
  let before = initial
  let after = initial
  const checkpoints = new Map<number, Snapshot>()
  const leg = tracks.reduce((max, track) => track.slot < 0 ? max : Math.max(max, track.delay + track.duration), 0)
  const nominal = options.loop < 0 ? Math.max(100, leg * 2) : leg * (options.loop + 1)

  function step(state: Snapshot): Snapshot {
    const tick = state.tick + 1
    const legTick = state.legTick + 1
    const nextSlots = options.dynamic ? slotsAt(legTick) : cells
    const tracks = state.tracks.map((track, index): Track => {
      if (track.slot < 0) return track
      if (track.done) {
        if (!options.keep_velocity) return track
        return { ...track, pose: { ...track.pose, position: add(track.pose.position, track.pose.velocity ?? zero) } }
      }
      const slot = track.returnTo ?? nextSlots[track.slot]
      if (legTick <= track.delay) return track
      const raw = clamp01((legTick - track.delay) / track.duration)
      let pose = along(options, track, slot, raw, index)
      let delta = subtract(pose.position, track.pose.position)
      const length = Math.hypot(...delta)
      if (options.max_speed > 0 && length > options.max_speed) {
        delta = multiply(delta, options.max_speed / length)
        pose = { ...pose, position: add(track.pose.position, delta) }
      }
      const done = raw >= 1 && distanceSquared(pose.position, slot.position) <= options.converge ** 2
      if (done) {
        const straight = subtract(slot.position, track.origin.position)
        const length = Math.hypot(...straight)
        delta = !options.keep_velocity ? zero : length <= 1e-9 ? delta
          : multiply(straight, options.max_speed > 0 ? options.max_speed / length : 1 / track.duration)
      }
      return { ...track, done, pose: { ...pose, velocity: delta } }
    })
    const allDone = tracks.every(track => track.done)
    if (allDone && state.remaining !== 0) {
      return { tick, legTick: 0, slots: nextSlots, remaining: state.remaining < 0 ? -1 : state.remaining - 1,
        tracks: tracks.map(track => {
          if (track.slot < 0) return track
          const slot = track.returnTo ?? nextSlots[track.slot]
          return { ...track, done: false, returnTo: {
            position: track.origin.position, yaw: slot.yaw !== undefined ? track.origin.yaw : undefined,
            pitch: slot.pitch !== undefined ? track.origin.pitch : undefined, size: slot.size !== undefined ? track.origin.size : undefined,
            control1: slot.control1, control2: slot.control2,
          }, origin: track.pose, duration: duration(Math.sqrt(distanceSquared(track.pose.position, track.origin.position))) }
        }) }
    }
    return { tick, legTick, tracks, slots: nextSlots, remaining: state.remaining, completedAt: allDone ? tick : undefined }
  }

  function seek(target: number) {
    if (target < before.tick) {
      after = initial
      for (const state of checkpoints.values()) {
        if (state.tick < target && state.tick > after.tick) after = state
      }
      before = after
    }
    const budget = Math.max(120, Math.floor(3_000_000 / tracks.length))
    let advances = 0
    while (after.tick < target && after.completedAt === undefined) {
      if (++advances > budget) throw new CommandIssue('issue.morphBudget', options.offset)
      before = after
      after = step(after)
      if (after.tick % 30 === 0) {
        checkpoints.set(after.tick, after)
        if (checkpoints.size > 12) checkpoints.delete(checkpoints.keys().next().value!)
      }
    }
  }

  return {
    duration: Math.ceil(nominal),
    bounds: cells.flatMap(slot => [slot.position, slot.control1, slot.control2]
      .filter((value): value is Vec3 => Boolean(value)).map(value => local ? add(value, anchor) : value)),
    sample(elapsed: number, currentAnchor: Vec3): (index: number) => Pose {
      // The client advances one game tick immediately after installing a morph.
      const time = Math.max(0, elapsed + 1)
      if (analytic) return index => {
        const track = tracks[index]
        if (track.slot < 0) return world(track.pose, currentAnchor, local)
        const at = (tick: number) => along(options, track, cells[track.slot], clamp01((tick - track.delay) / track.duration), index)
        const base = Math.floor(time)
        return world(interpolate(at(base), at(base + 1), time - base), currentAnchor, local)
      }
      seek(Math.ceil(time))
      const completed = after
      const completedAt = completed.completedAt
      if (completedAt !== undefined && time >= completedAt) return index => {
        const track = completed.tracks[index]
        const pose = options.keep_velocity && track.slot >= 0
          ? { ...track.pose, position: add(track.pose.position, multiply(track.pose.velocity ?? zero, time - completedAt)) }
          : track.pose
        return world(pose, currentAnchor, local)
      }
      const a = before, b = after
      return index => {
        const track = b.tracks[index]
        if (track.slot < 0) return world(track.pose, currentAnchor, local)
        return world(interpolate(a.tracks[index].pose, track.pose, clamp01(time - a.tick)), currentAnchor, local)
      }
    },
  }
}

function world(pose: Pose, anchor: Vec3, local: boolean) {
  return local ? { ...pose, position: add(pose.position, anchor) } : pose
}

function interpolate(a: Pose, b: Pose, u: number): Pose {
  return { position: mixPosition(a.position, b.position, u), velocity: b.velocity,
    size: a.size !== undefined && b.size !== undefined ? mix(a.size, b.size, u) : u >= 1 ? b.size : a.size,
    yaw: angle(a.yaw, b.yaw, u, u), pitch: angle(a.pitch, b.pitch, u, u) }
}

function along(options: MorphOptions, track: Track, slot: Slot, raw: number, index: number): Pose {
  const origin = track.origin
  if (raw <= 0) return origin
  const t = easings[options.easing](raw)
  const start = origin.position, target = slot.position
  const mid = mixPosition(start, target, .5)
  const c1 = track.returnTo?.control1 ?? slot.control1 ?? mid
  const c2 = track.returnTo?.control2 ?? slot.control2 ?? c1
  let position: Vec3
  if (options.path === 'straight') position = mixPosition(start, target, t)
  else if (options.path === 'quadratic') position = mixPosition(mixPosition(start, c1, t), mixPosition(c1, target, t), t)
  else position = mixPosition(mixPosition(mixPosition(start, c1, t), mixPosition(c1, c2, t), t),
    mixPosition(mixPosition(c1, c2, t), mixPosition(c2, target, t), t), t)
  if (options.wobble !== 'none' && options.strength > 0 && raw < 1) position = wobble(options, position, start, target, raw, index)
  return { ...origin, position,
    size: options.attributes && slot.size !== undefined
      ? raw >= 1 ? slot.size : origin.size === undefined ? undefined : Math.max(0, mix(origin.size, slot.size, t))
      : origin.size,
    yaw: options.attributes ? angle(origin.yaw, slot.yaw, raw, t) : origin.yaw,
    pitch: options.attributes ? angle(origin.pitch, slot.pitch, raw, t) : origin.pitch }
}

function angle(from: number | undefined, to: number | undefined, raw: number, t: number) {
  if (to === undefined) return from
  if (raw >= 1) return to
  return from === undefined ? undefined : from + ((((to - from + 180) % 360) + 360) % 360 - 180) * t
}

function wobble(options: MorphOptions, position: Vec3, from: Vec3, to: Vec3, raw: number, index: number): Vec3 {
  const amp = Math.sin(Math.PI * raw) * options.strength
  if (options.wobble === 'vortex') {
    const center = mixPosition(from, to, .5)
    const [x, y, z] = subtract(position, center)
    const angle = amp * options.peaks
    const cos = Math.cos(angle), sin = Math.sin(angle)
    return add(center, [x * cos - z * sin, y, x * sin + z * cos])
  }
  if (options.wobble === 'noise') {
    const cell = Math.floor(raw * Math.max(1, options.peaks) * 4)
    const random = (salt: number) => {
      let x = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(cell + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)
      x = Math.imul(x ^ x >>> 16, 0x45d9f3b)
      return ((x ^ x >>> 16) >>> 0) / 0xffffffff * 2 - 1
    }
    return add(position, [random(1) * amp, random(2) * amp, random(3) * amp])
  }
  const [x, , z] = subtract(to, from)
  const length = Math.hypot(x, z)
  const axis: Vec3 = length < 1e-6 ? [1, 0, 0] : [-z / length, 0, x / length]
  return add(position, multiply(axis, amp * Math.sin(tau * options.peaks * raw)))
}
