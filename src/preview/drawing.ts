import { clamp01, curveAt, easeAt, mix, mixColor, type RGBA } from '../command/appearance.ts'
import type { Action, DrawCommand, Figure } from '../command/draw.ts'
import { evaluateFormula } from '../command/formula.ts'
import { CommandIssue, MAX_PARTICLES, MAX_TICK, type Vec3 } from '../command/input.ts'
import { add, mixPosition, multiply, progress, sampleFigure, subtract, type SamplePoint } from './geometry.ts'
import { EMPTY_FRAME, WHITE, type Frame, type Point, type Preview } from './model.ts'

type DrawPoint = SamplePoint & { born: number; color: RGBA }
const zero: Vec3 = [0, 0, 0]

export function drawing(command: DrawCommand): Preview {
  const figures = command.figures.map(figure => {
    const points: DrawPoint[] = sampleFigure(figure, command.pivot).map((point, i, all) => {
      const born = i * figure.stagger + point.edge * figure.edgeGap
      if (born > MAX_TICK) throw new CommandIssue('issue.timeLimit', figure.offset)
      const { look } = figure
      let color = look.gradient ? mixColor(...look.gradient, point.u) : look.color ?? WHITE
      if (look.colorFormula) {
        const rgb = evaluateFormula(look.colorFormula, { i, n: all.length, u: progress(i, all.length) }, 'vector')
        if (rgb.some(n => n < 0 || n > 1)) throw new CommandIssue('issue.formulaColor', look.colorFormula.offset ?? figure.offset)
        color = [...rgb, color[3]]
      }
      return { ...point, born, color }
    })
    return { figure, points }
  })
  const count = figures.reduce((n, f) => n + f.points.length, 0)
  if (count > MAX_PARTICLES) throw new CommandIssue('issue.particleLimit', figures.at(-1)!.figure.offset)
  const lastBirth = figures.reduce((n, f) => Math.max(n, f.points.at(-1)!.born), 0)
  const ready = lastBirth ? lastBirth + 1 : 0
  if (command.actions.length && figures.some(({ figure, points }) => figure.life !== -1 && figure.life <= ready - points[0].born)) {
    throw new CommandIssue('issue.groupLife', figures[0].figure.offset)
  }
  const lastAction = command.actions.reduce((n, action) => Math.max(n, action.tick + action.duration +
    (action.type === 'pulse' && action.cycles > 0 ? action.period * 2 * action.cycles : 0)), 0)
  if (lastAction + ready > MAX_TICK) throw new CommandIssue('issue.timeLimit', figures[0].figure.offset)
  const end = command.actions.filter(action => ['fade_out', 'destroy_after', 'retire'].includes(action.type))
    .reduce((n, action) => Math.min(n, ready + action.tick + action.duration), Infinity)
  const lifespan = Math.max(...figures.map(({ figure, points }) => figure.life < 0 ? Infinity : points.at(-1)!.born + Math.max(1, figure.life)))
  const capped = !Number.isFinite(Math.min(end, lifespan))
  const duration = Math.max(1, Math.min(end, lifespan, capped ? Math.max(100, lastBirth + 100, ready + lastAction + 40) : Infinity))
  const warnings = [...(capped ? ['warning.unbounded'] : []), ...(command.dryrun ? ['warning.dryrun'] : [])]
  return {
    duration, anchor: command.pivot, bounds: figures.flatMap(({ points }) => points.map(point => point.pos)), warnings,
    frame(tick) {
      if (command.dryrun) return EMPTY_FRAME
      if (tick >= end) return EMPTY_FRAME
      const frame: Frame = { points: [], segments: [], count: 0 }
      const timeline = groupTimeline(command.actions, tick - ready, command.pivot)
      for (const { figure, points } of figures) {
        const active: Point[] = []
        for (const point of points) {
          const age = tick - point.born
          if (age < 0 || figure.life >= 0 && age >= Math.max(1, figure.life)) continue
          const sample = animatePoint(figure, point, age)
          for (const transform of timeline.transforms) sample.position = transform(sample.position)
          if (timeline.recolor) sample.color = mixColor(sample.color, timeline.recolor.color, timeline.recolor.amount)
          sample.color[3] *= timeline.alpha
          sample.scale *= timeline.scale
          active.push(sample)
        }
        if (figure.shape === 'beam' && active.length === 2) {
          frame.segments.push({ from: active[0], to: active[1], width: figure.thickness ?? .1, taper: figure.taper })
          frame.count++
        } else if (figure.shape !== 'beam') {
          frame.points.push(...active)
          frame.count += active.length
        }
      }
      return frame
    },
  }
}

function animatePoint(figure: Figure, point: DrawPoint, age: number): Point {
  const { look, entrance } = figure
  const entranceMix = entrance ? easeAt(entrance.ease, age / entrance.ticks) : 1
  const color: RGBA = [
    clamp01(curveAt(look.red_curve, age, point.color[0])), clamp01(curveAt(look.green_curve, age, point.color[1])),
    clamp01(curveAt(look.blue_curve, age, point.color[2])),
    clamp01(curveAt(look.alpha_curve, age, point.color[3])) * (entrance?.mode !== 'grow' ? entranceMix : 1),
  ]
  const taper = figure.taper ? .2 + .8 * Math.sin(Math.PI * point.u) : 1
  const scale = taper * (look.scale ?? 1) * curveAt(look.size_curve, age) * (entrance?.mode !== 'fade' ? entranceMix : 1)
  const active = figure.forceTicks < 0 ? age : Math.min(age, figure.forceTicks)
  const velocity = add(figure.velocity ?? zero, multiply(figure.force ?? zero, active))
  const position = add(point.pos, add(multiply(figure.velocity ?? zero, age),
    multiply(figure.force ?? zero, active * (active + 1) / 2 + (age - active) * active)))
  return { position, color, look, scale, velocity }
}

function rotate(point: Vec3, pivot: Vec3, direction: Vec3, angle: number): Vec3 {
  const [x, y, z] = multiply(direction, 1 / Math.hypot(...direction))
  const [a, b, c] = subtract(point, pivot)
  const dot = (a * x + b * y + c * z) * (1 - Math.cos(angle))
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return add(pivot, [a * cos + (y * c - z * b) * sin + x * dot,
    b * cos + (z * a - x * c) * sin + y * dot, c * cos + (x * b - y * a) * sin + z * dot])
}

function groupTimeline(actions: Action[], tick: number, initial: Vec3) {
  let pivot = initial
  let alpha = 1
  let scale = 1
  let recolor: { color: RGBA; amount: number } | undefined
  const transforms: ((point: Vec3) => Vec3)[] = []
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i]
    const elapsed = tick - action.tick
    if (elapsed < 0) break
    const t = action.duration ? easeAt(action.ease, elapsed / action.duration) : 1
    const center = pivot
    switch (action.type) {
      case 'pivot': pivot = action.vector; break
      case 'move': {
        const delta = multiply(action.vector, t)
        transforms.push(point => add(point, delta))
        pivot = add(pivot, delta)
        break
      }
      case 'move_path': {
        const u = clamp01(t) * (action.points.length - 1)
        const i = Math.min(Math.floor(u), action.points.length - 2)
        const delta = mixPosition(action.points[i], action.points[i + 1], u - i)
        transforms.push(point => add(point, delta))
        pivot = add(pivot, delta)
        break
      }
      case 'move_offset': transforms.push(point => mixPosition(point, add(center, multiply(subtract(point, center), action.ratio + 1)), t)); break
      case 'rotate': transforms.push(point => rotate(point, center, action.axis, action.angle * t)); break
      case 'spin':
      case 'pulse': {
        const stop = actions.slice(i + 1).find(next => next.type === 'stop_continuous')
        const age = Math.max(0, Math.min(elapsed, (stop?.tick ?? Infinity) - action.tick))
        if (action.type === 'spin') transforms.push(point => rotate(point, center, action.axis, action.angle * age))
        else if (!(stop && tick >= stop.tick) && (action.cycles < 0 || age < action.period * 2 * action.cycles)) {
          const wave = 1 - Math.abs((age / action.period % 2) - 1)
          const factor = mix(1, action.peak, wave)
          scale *= factor
          transforms.push(point => mixPosition(center, point, factor))
        }
        break
      }
      case 'scale_by':
      case 'scale_to': {
        const factor = mix(1, action.type === 'scale_by' ? action.ratio : action.ratio / scale, t)
        scale *= factor
        transforms.push(point => mixPosition(center, point, factor))
        break
      }
      case 'recolor': recolor = { color: action.color, amount: t }; break
      case 'fade_in': alpha = t; break
      case 'fade_out':
      case 'fade_out_keep': alpha = 1 - t; break
    }
  }
  return { transforms, scale, recolor, alpha }
}
