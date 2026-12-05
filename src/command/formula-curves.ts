import { type FormulaInspection, type Value, type Variables, formulaInputs } from './formula.ts'

export type CurveSeries = { name: string; group: string; values: (number | null)[] }
export type CurveSamples = { x: number[]; series: CurveSeries[]; failures: number }
export type FormulaParameter = { name: string; value: number; min?: number; max?: number; integer?: boolean }

const vector = [0, 0, 0]
const baseline: Variables = {
  x: 0, y: 0, z: 0, dt: 1, age: 0, life: 100, progress: 0, sx: 0, sy: 0, sz: 0,
  pos: vector, velocity: vector, acceleration: vector, color: [1, 1, 1, 1], scale: 1, glow: 0, light: 0,
  initial: { pos: vector }, seed: { pos: vector }, world: { pos: vector }, field: { acceleration: vector },
  sample: { localIndex: 0, normal: vector, uv: { u: 0, v: 0 }, hasUv: false, face: -1, area: 0 },
}
const order = ['t', 'u', 'i', 'age', 'n']

export function formulaParameters(formula: FormulaInspection, time: number, members: number) {
  const count = Math.max(1, Math.round(members))
  const defaults: Record<string, FormulaParameter> = {
    t: { name: 't', value: time, min: 0 }, u: { name: 'u', value: 0, min: 0, max: 1 },
    i: { name: 'i', value: 0, min: 0, integer: true }, n: { name: 'n', value: count, min: 1, integer: true },
    age: { name: 'age', value: 0, min: 0, integer: true },
  }
  const inputs = formulaInputs(formula.expandedSource ?? formula.source, formula.assigned).filter(name =>
    !Object.hasOwn(baseline, name) || typeof baseline[name] === 'number')
  const axes = [...order.filter(name => inputs.includes(name)), ...inputs.filter(name => !order.includes(name))]
  if (!axes.length) axes.push('u')
  const names = new Set(axes)
  if (names.has('u') || names.has('i')) names.add('n')
  const parameters = [...names].map(name => Object.hasOwn(defaults, name) ? defaults[name] : {
    name, value: typeof baseline[name] === 'number' ? baseline[name] : 0,
  })
  return { axes, parameters }
}

export function sampleFormula(formula: FormulaInspection, axis: string, start: number, end: number,
  fixed: Readonly<Record<string, number>>, count = 161): CurveSamples {
  const x = Array.from({ length: count }, (_, i) => start + (end - start) * i / Math.max(1, count - 1))
  const series = new Map<string, CurveSeries>()
  const output = formula.assigned ? '' : /^\s*color\s*\(/.test(formula.expandedSource ?? formula.source) ? 'color' : 'value'
  let failures = 0
  for (const [index, at] of x.entries()) {
    const n = Math.max(1, Math.round(axis === 'n' ? at : fixed.n ?? 1))
    const u = axis === 'i' ? Math.round(at) / Math.max(1, n - 1)
      : axis === 'u' ? at : fixed.u ?? (fixed.i ?? 0) / Math.max(1, n - 1)
    const i = axis === 'i' ? Math.round(at) : axis === 'u' ? u * Math.max(0, n - 1) : fixed.i ?? u * Math.max(0, n - 1)
    const scope = { ...baseline, t: 0, ...fixed, [axis]: at, i, n, u }
    try {
      const result = formula.evaluate?.(scope)
      if (result === undefined) { failures++; continue }
      let valid = false
      const collect = (name: string, group: string, value: number) => {
        if (!Number.isFinite(value)) return
        let line = series.get(name)
        if (!line) { line = { name, group, values: Array(count).fill(null) }; series.set(name, line) }
        line.values[index] = value
        valid = true
      }
      flatten(result, output, collect)
      if (!valid) failures++
    } catch { failures++ }
  }
  return { x, series: [...series.values()], failures }
}

function flatten(value: Value, name: string, send: (name: string, group: string, value: number) => void) {
  if (Array.isArray(value)) {
    const keys = name === 'color' ? ['r', 'g', 'b', 'a'] : ['x', 'y', 'z', 'w']
    value.forEach((component, index) => send(name + '.' + (keys[index] ?? index), name, Number(component)))
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, component] of Object.entries(value)) flatten(component, name ? name + '.' + key : key, send)
  } else send(name, name === 'value' ? 'value' : 'scalars', Number(value))
}
