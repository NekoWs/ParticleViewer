import { clamp01, curveAt, easeAt, mix, mixColor, type RGBA } from '../command/appearance.ts'
import { expandActions, type Action, type DrawCommand, type Figure, type ProgramTemplate } from '../command/draw.ts'
import { evaluateFormula, type Variables } from '../command/formula.ts'
import { CommandIssue, MAX_DRAW_MEMBERS, MAX_PARTICLES, MAX_PROGRAM_MEMBERS, MAX_TICK, type Vec3 } from '../command/input.ts'
import type { PointResolver } from '../command/morph.ts'
import { add, beamOrientation, mixPosition, multiply, progress, sampleFigure, subtract, type SamplePoint } from './geometry.ts'
import { EMPTY_FRAME, WHITE, type Frame, type Point, type Preview } from './model.ts'
import { makeMorph } from './morph.ts'
import { ParticleOutput, validPosition } from './particle-output.ts'
import { pointSource } from './pointsets.ts'

type DrawPoint = SamplePoint & { born: number; color: RGBA }
const zero: Vec3 = [0, 0, 0]

export function drawing(command: DrawCommand, resolve?: PointResolver, templates?: ReadonlyMap<string, ProgramTemplate>,
  layer = command.name ?? 'draw'): Preview & { actions: Action[] } {
  const limit = command.actions.length ? MAX_PROGRAM_MEMBERS : MAX_DRAW_MEMBERS
  let count = 0
  const figures = command.figures.map(original => {
    const delta = original.shape === 'beam' ? subtract(original.end, original.origin) : undefined
    const figure: Figure = delta ? { ...original, look: {
      ...original.look, style: original.taper && !original.look.texture ? 'line' : original.look.style,
      billboard: false, spin: beamOrientation(delta), size: [Math.hypot(...delta), original.thickness ?? .1], relativeSize: false,
    } } : original
    const sampled: DrawPoint[] = sampleFigure(figure, command.pivot, resolve, limit - count).map((point, i, all) => {
      const born = i * figure.stagger + point.edge * figure.edgeGap
      if (born > MAX_TICK) throw new CommandIssue('issue.timeLimit', figure.offset)
      const { look } = figure
      let color = look.gradient ? mixColor(...look.gradient, point.u) : look.color ?? WHITE
      if (look.colorFormula) {
        const n = all.length, u = progress(i, n)
        const rgb = evaluateFormula(look.colorFormula, { i, n, u, sample: { index: i, ordinal: i, count: n, u } }, 'vector')
        if (rgb.some(n => Number.isFinite(n) && (n < 0 || n > 1))) {
          throw new CommandIssue('issue.formulaColor', look.colorFormula.offset ?? figure.offset)
        }
        color = [...rgb, color[3]]
      }
      return Object.assign(point, { born, color })
    })
    const points = sampled.filter(point => validPosition(point.pos))
    const rejected = points.length === sampled.length ? [] : sampled.filter(point => !validPosition(point.pos))
    count += points.length
    return { figure, points, rejected }
  })
  const actions = expandActions(command.actions, count, templates).map(action => {
    if (action.type !== 'morph' || action.options.target.kind === 'formula' || action.targetPoints) return action
    const { target, offset } = action.options
    const targetPoints = pointSource(target, count, resolve)
    if (targetPoints.length > MAX_PROGRAM_MEMBERS) throw new CommandIssue('issue.particleLimit', offset)
    if (!targetPoints.length) throw new CommandIssue('issue.pointSource', offset,
      { token: 'asset' in target ? target.asset : 'name' in target ? target.name : target.kind })
    return { ...action, targetPoints }
  })
  const firstInstruction = actions.find(({ type }) => type !== 'delay' && type !== 'variable' && type !== 'destroy_after' && type !== 'retire')
  // The game snapshots a leading fixed pivot when it first sends the program.
  const programPivot = firstInstruction?.type === 'pivot' ? firstInstruction.vector : command.pivot
  const lastBirth = figures.reduce((n, f) => Math.max(n, f.points.at(-1)?.born ?? 0), 0)
  const ready = lastBirth ? lastBirth + 1 : 0
  if (actions.length && figures.some(({ figure, points }) => points.length && figure.life !== -1 && figure.life <= ready - points[0].born)) {
    throw new CommandIssue('issue.groupLife', figures[0].figure.offset)
  }
  const expressions = actions.filter(action => action.type === 'expression')
  const invalid = expressions[0] && actions.slice(actions.indexOf(expressions[0]) + 1).find(action => action.type === 'morph')
  if (invalid?.type === 'morph') throw new CommandIssue('issue.morphExpression', invalid.options.offset)
  const variables = prepareVariables(actions)
  const morphs = new Map<number, ReturnType<typeof makeMorph>>()
  const times = [...new Map(actions.filter(action => action.type === 'morph').map(action => [action.tick, action])).values()]
  const groupMembers = times.length ? figures.flatMap(({ figure, points }) => points.map(point => ({ figure, point }))) : []
  for (const action of times) {
    const earlier = morphs.size ? [...morphs.entries()].at(-1) : undefined
    const time = action.tick
    const timeline = groupTimeline(actions, Math.max(-1, time - 1), programPivot)
    const atStart = groupTimeline(actions, time, programPivot)
    const previously = earlier?.[1].sample(Math.max(0, time - 1 - earlier[0]), timeline.anchor)
    const start = groupMembers.map(({ figure, point }, i) => {
      const prior = previously?.(i)
      const particle = animatePoint(figure, point, Math.max(0, time + ready - point.born))
      const [pitch, yaw] = figure.look.billboard === false ? figure.look.spin ?? [0, 0, 0] : [0, 0]
      const size = figure.look.size?.[0] ? figure.look.size[0] * particle.scale / (figure.look.relativeSize ? 1 : .2) : particle.scale
      return prior ?? { ...particle, pitch: action.options.pitch ? pitch : undefined,
        yaw: action.options.yaw ? yaw : undefined, size: action.options.size ? size : undefined,
        position: transformed(particle.position, timeline.transforms) }
    })
    morphs.set(time, makeMorph(action.options, start, atStart.anchor, resolve, action.targetPoints))
  }
  const lastAction = actions.reduce((n, action) => Math.max(n, action.tick + (action.type === 'morph' ? morphs.get(action.tick)?.duration ?? action.duration : action.duration) +
    (action.type === 'pulse' && action.cycles > 0 ? action.period * 2 * action.cycles : 0)), 0)
  if (lastAction + ready > MAX_TICK) throw new CommandIssue('issue.timeLimit', figures[0].figure.offset)
  const end = actions.filter(action => ['fade_out', 'destroy_after', 'retire'].includes(action.type))
    .reduce((n, action) => Math.min(n, ready + action.tick + action.duration), Infinity)
  const expiryOf = (figure: Figure, born: number) => figure.life < 0 ? Infinity : born + Math.max(1, figure.life)
  const lifetimes = ({ figure, points, rejected }: typeof figures[number]) =>
    expiryOf(figure, Math.max(points.at(-1)?.born ?? 0, rejected.at(-1)?.born ?? 0))
  const lifespan = figures.reduce((max, figure) => Math.max(max, lifetimes(figure)), 0)
  const capped = !Number.isFinite(Math.min(end, lifespan))
  const trailsEnd = figures.reduce((max, batch) => {
    const { figure } = batch
    const expiry = Math.min(end, lifetimes(batch))
    return Math.max(max, expiry + (figure.look.trail ? figure.look.trail_linger ?? 0 : 0))
  }, 0)
  const duration = Math.min(MAX_TICK, Math.max(1, capped ? Math.max(100, lastBirth + 100, ready + lastAction + 40) : trailsEnd))
  const warnings = [...(capped ? ['warning.unbounded'] : []), ...(command.dryrun ? ['warning.dryrun'] : [])]
  const bounds = figures.flatMap(({ points }) => points.map(point => point.pos))
  for (const morph of morphs.values()) {
    for (const point of morph.bounds) if (validPosition(point)) bounds.push(point)
  }
  for (const expression of expressions) {
    for (const tick of [expression.tick, expression.tick + Math.min(expression.duration || 40, duration)]) {
      const { anchor } = groupTimeline(actions, tick, programPivot)
      for (let i = 0; i < count; i += Math.max(1, Math.ceil(count / 128))) {
        const result = expression.evaluate({ ...variables(tick), i, n: count, t: Math.max(0, tick - expression.tick) * 50 })
        const position = expression.local ? add(result.position, anchor) : result.position
        if (validPosition(position)) bounds.push(position)
      }
    }
  }
  const morphStages = [...morphs]
  return {
    actions,
    textures: command.figures.flatMap(figure => figure.look.texture ? [figure.look.texture] : []),
    duration, anchor: command.pivot, bounds, warnings,
    frame(tick) {
      if (command.dryrun) return EMPTY_FRAME
      const output = new ParticleOutput(layer)
      const frame: Frame = { points: [], segments: [], count: 0 }
      const frames = new Map<number, ReturnType<typeof poseFrame>>()
      const at = (tick: number) => {
        let f = frames.get(tick)
        if (!f) { f = poseFrame(tick); frames.set(tick, f) }
        return f
      }
      let index = 0
      let trailBudget = MAX_PARTICLES
      for (const { figure, points, rejected } of figures) {
        const trail = figure.look.trail ?? 0
        const linger = trail ? (figure.look.trail_linger ?? 0) : 0
        for (const point of rejected) {
          if (tick >= point.born && tick < Math.min(end, expiryOf(figure, point.born))) output.position(point.pos)
        }
        for (const point of points) {
          const member = index++
          const expiry = Math.min(end, expiryOf(figure, point.born))
          if (tick < point.born || tick >= expiry + linger) continue
          const atTick = tick < expiry ? tick : Math.max(point.born, expiry - 1)
          const sample = at(atTick)(figure, point, member, output)
          if (!output.position(sample.position)) continue
          output.finish(sample)
          if (tick < expiry) frame.points.push(sample)
          if (!trail || trailBudget <= 0) continue
          const newer = Math.ceil(atTick)
          const history = [sample.position]
          for (let step = 1; step <= trail && newer - step >= point.born && trailBudget > 0; step++, trailBudget--) {
            const position = at(newer - step)(figure, point, member).position
            if (!validPosition(position)) break
            history.push(position)
          }
          if (history.length > 1) (frame.trails ??= []).push({ point: sample, history,
            partial: atTick % 1 || 1, opacity: tick < expiry ? 1 : 1 - (tick - expiry) / linger })
        }
      }
      frame.count = frame.points.length
      return output.attach(frame)
    },
  }

  function poseFrame(tick: number) {
    const time = tick - ready
    const expression = expressions.findLast(action => action.tick <= time)
    const expressionTick = expression && expression.duration > 0 ? Math.min(time, expression.tick + expression.duration) : time
    const timeline = groupTimeline(actions, time, programPivot)
    const expressionAnchor = expression?.local && expressionTick !== time
      ? groupTimeline(actions, expressionTick, programPivot).anchor : timeline.anchor
    const activeMorph = !expression && morphStages.findLast(([start]) => start <= time)
    const morph = activeMorph ? activeMorph[1].sample(time - activeMorph[0], timeline.anchor) : undefined
    const scope = expression ? variables(expressionTick) : undefined
    const local = expression ? Math.max(0, expressionTick - expression.tick) * 50 : 0
    const a = Math.floor(local / 50) * 50
    const ratio = (local - a) / 50
    let previousFigure: Figure | undefined
    let previousAge = NaN
    let appearance: ReturnType<typeof appearanceAt>
    return (figure: Figure, point: DrawPoint, member: number, output?: ParticleOutput) => {
      const age = tick - point.born
      if (figure !== previousFigure || age !== previousAge) {
        previousFigure = figure
        previousAge = age
        appearance = appearanceAt(figure, age)
      }
      const sample = animatePoint(figure, point, age, appearance)
      if (expression && scope) {
        const from = expression.evaluate({ ...scope, i: member, n: count, t: a })
        const result = ratio ? expression.evaluate({ ...scope, i: member, n: count, t: a + 50 }) : from
        sample.position = ratio && validPosition(from.position) && validPosition(result.position)
          ? mixPosition(from.position, result.position, ratio) : from.position
        if (expression.local) sample.position = add(sample.position, expressionAnchor)
        sample.color = output?.color(from.color, ratio ? result.color : undefined, ratio) ?? from.color
        sample.color[3] *= appearance.fade
        sample.scale *= output?.scale(from.scale, ratio ? result.scale : undefined, ratio) ?? from.scale
      } else {
        const pose = morph?.(member)
        sample.position = pose?.position ?? transformed(sample.position, timeline.transforms)
        if (pose) {
          sample.yaw = pose.yaw
          sample.pitch = pose.pitch
          sample.velocity = pose.velocity ?? sample.velocity
        }
        if (output) sample.color = output.color(sample.color)
        for (const recolor of timeline.recolors) sample.color = mixColor(sample.color, recolor.color, recolor.amount)
        sample.morphSize = pose?.size
        sample.scale *= timeline.scale
      }
      sample.color = applyColorCurves(sample.color, timeline.alpha, appearance)
      sample.scale *= appearance.size
      if (output) sample.scale = output.scale(sample.scale)
      if (sample.morphSize !== undefined) sample.morphSize *= appearance.size
      return sample
    }
  }
}

function appearanceAt({ look, entrance }: Figure, age: number) {
  const entry = entrance ? easeAt(entrance.ease, age / entrance.ticks) : 1
  return {
    red: curveAt(look.red_curve, age), green: curveAt(look.green_curve, age),
    blue: curveAt(look.blue_curve, age), alpha: curveAt(look.alpha_curve, age),
    size: curveAt(look.size_curve, age), fade: entrance?.mode !== 'grow' ? entry : 1,
    grow: entrance?.mode !== 'fade' ? entry : 1,
  }
}

function animatePoint(figure: Figure, point: DrawPoint, age: number, appearance = appearanceAt(figure, age)): Point {
  const { look } = figure
  const color: RGBA = [point.color[0], point.color[1], point.color[2], point.color[3] * appearance.fade]
  const taper = figure.taper && figure.shape !== 'beam' ? .25 + .75 * point.u : 1
  const scale = taper * (look.size ? 1 : look.scale ?? 1) * appearance.grow
  if (!figure.velocity && !figure.force) {
    return { position: point.pos, color, look, scale, velocity: zero, age, life: figure.life }
  }
  const active = figure.forceTicks < 0 ? age : Math.min(age, figure.forceTicks)
  const velocity = add(figure.velocity ?? zero, multiply(figure.force ?? zero, active))
  const position = add(point.pos, add(multiply(figure.velocity ?? zero, age),
    multiply(figure.force ?? zero, active * (active + 1) / 2 + (age - active) * active)))
  return { position, color, look, scale, velocity, age, life: figure.life }
}

function applyColorCurves(color: RGBA, groupAlpha: number, appearance: ReturnType<typeof appearanceAt>): RGBA {
  return [
    clamp01(clamp01(color[0]) * appearance.red), clamp01(clamp01(color[1]) * appearance.green),
    clamp01(clamp01(color[2]) * appearance.blue), clamp01(clamp01(color[3] * groupAlpha) * appearance.alpha),
  ]
}

function transformed(position: Vec3, transforms: ((point: Vec3) => Vec3)[]) {
  return transforms.reduce((value, transform) => transform(value), position)
}

function prepareVariables(actions: Action[]) {
  const initial: Variables = Object.create(null) as Variables
  const curves = new Map<string, { initial: number; target: number; duration: number; ease: string }>()
  for (const action of actions) {
    if (action.type !== 'variable') continue
    const value = typeof action.value === 'number' ? action.value : evaluateFormula(action.value, { ...initial, t: 0 }, 'scalar')
    const before = Number(initial[action.name] ?? 0)
    if (action.mode === 'ease' && action.duration) curves.set(action.name, { initial: before, target: value, duration: action.duration, ease: action.ease })
    else { initial[action.name] = value; curves.delete(action.name) }
  }
  return (time: number): Variables => {
    if (!curves.size) return initial
    const values = { ...initial }
    for (const [name, curve] of curves) values[name] = mix(curve.initial, curve.target, easeAt(curve.ease, time / curve.duration))
    return values
  }
}

function rotation(pivot: Vec3, direction: Vec3, angle: number): (point: Vec3) => Vec3 {
  const [x, y, z] = multiply(direction, 1 / Math.hypot(...direction))
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return point => {
    const [a, b, c] = subtract(point, pivot)
    const dot = (a * x + b * y + c * z) * (1 - cos)
    return add(pivot, [a * cos + (y * c - z * b) * sin + x * dot,
      b * cos + (z * a - x * c) * sin + y * dot, c * cos + (x * b - y * a) * sin + z * dot])
  }
}

function groupTimeline(actions: Action[], tick: number, initial: Vec3) {
  let pivot = initial
  let anchor = initial
  let fadeIn = 1
  let fadeOut = 0
  let scale = 1
  let pulse = 1
  let drift = 0
  const recolors: { color: RGBA; amount: number }[] = []
  const transforms: ((point: Vec3) => Vec3)[] = []
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i]
    const elapsed = tick - action.tick
    if (elapsed < 0) break
    const t = action.duration ? easeAt(action.ease, elapsed / action.duration) : 1
    const center = pivot
    switch (action.type) {
      case 'pivot': {
        const delta = subtract(action.vector, anchor)
        transforms.push(point => add(point, delta))
        pivot = add(pivot, delta)
        anchor = action.vector
        break
      }
      case 'move': {
        const delta = multiply(action.vector, t)
        transforms.push(point => add(point, delta))
        pivot = add(pivot, delta)
        break
      }
      case 'move_path': {
        const u = clamp01(t) * (action.points.length - 1)
        const i = Math.min(Math.floor(u), action.points.length - 2)
        const delta = subtract(mixPosition(action.points[i], action.points[i + 1], u - i), action.points[0])
        transforms.push(point => add(point, delta))
        pivot = add(pivot, delta)
        break
      }
      case 'move_offset': drift += action.ratio * t; break
      case 'rotate': transforms.push(rotation(center, action.axis, action.angle * t)); break
      case 'spin':
      case 'pulse': {
        const stop = actions.slice(i + 1).find(next => next.type === 'stop_continuous')
        const age = Math.max(0, Math.min(elapsed, (stop?.tick ?? Infinity) - action.tick))
        if (action.type === 'spin') transforms.push(rotation(center, action.axis, action.angle * age))
        else if (!(stop && tick >= stop.tick) && (action.cycles < 0 || age < action.period * 2 * action.cycles)) {
          const wave = 1 - Math.abs((age / action.period % 2) - 1)
          pulse = mix(1, action.peak, wave)
        }
        break
      }
      case 'scale_by':
      case 'scale_to': {
        scale = mix(scale, action.type === 'scale_by' ? scale * action.ratio : action.ratio, t)
        break
      }
      case 'recolor': recolors.push({ color: action.color, amount: t }); break
      case 'fade_in': fadeIn = t; break
      case 'fade_out':
      case 'fade_out_keep': fadeOut = t; break
    }
  }
  const size = scale * pulse
  if (size + drift !== 1) transforms.push(point => mixPosition(pivot, point, size + drift))
  return { transforms, anchor, scale: size, recolors, alpha: fadeIn * (1 - fadeOut) }
}
