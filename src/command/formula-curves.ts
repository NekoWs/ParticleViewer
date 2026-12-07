import { type FormulaInspection, type Value, type Variables, formulaComponents, formulaInputs } from './formula.ts'

export type CurveSeries = { name: string; group: string; values: (number | null)[] }
export type CurveSamples = { x: number[]; series: CurveSeries[]; failures: number }
export type FormulaParameter = { name: string; value: number; min?: number; max?: number; integer?: boolean }

const vector = [0, 0, 0]
const baseline: Variables = {
  x: 0, y: 0, z: 0, dt: 1, age: 0, life: 100, progress: 0, sx: 0, sy: 0, sz: 0,
  pos: vector, velocity: vector, acceleration: vector, color: [1, 1, 1, 1], scale: 1, glow: 0, light: 0,
  initial: { pos: vector }, seed: { pos: vector }, world: { pos: vector }, field: { acceleration: vector },
  sample: { index: 0, count: 1, u: 0, localIndex: 0, normal: vector, uv: { u: 0, v: 0 }, hasUv: false, face: -1, area: 0 },
  time: { ms: 0, s: 0 }, path: { u: 0 },
}
const order = ['t', 'u', 'sample.u', 'i', 'sample.index', 'age', 'n', 'sample.count']

export function formulaParameters(formula: FormulaInspection, time: number, members: number) {
  const count = Math.max(1, Math.round(members))
  const index = { value: 0, min: 0, integer: true }
  const normalized = { value: 0, min: 0, max: 1 }
  const total = { value: count, min: 1, integer: true }
  const defaults: Record<string, FormulaParameter> = {
    t: { name: 't', value: time, min: 0 }, u: { name: 'u', ...normalized },
    i: { name: 'i', ...index }, n: { name: 'n', ...total },
    age: { name: 'age', ...index }, progress: { name: 'progress', ...normalized },
    'sample.u': { name: 'sample.u', ...normalized },
    'sample.index': { name: 'sample.index', ...index },
    'sample.localIndex': { name: 'sample.localIndex', ...index },
    'sample.count': { name: 'sample.count', ...total, value: formula.sampleCount ?? count },
    'sample.uv.u': { name: 'sample.uv.u', ...normalized },
    'sample.uv.v': { name: 'sample.uv.v', ...normalized },
  }
  const assigned = formula.assigned && [...formula.assigned, 'pos', 'color', 'velocity', 'scale', 'glow', 'light']
  const inputs = new Map<string, FormulaParameter>()
  for (const input of formulaInputs(formula.expandedSource ?? formula.source, assigned)) {
    const name = input === 'time.ms' || input === 'time.s' ? 't' : input
    const path = parameterPath(name)
    if (!path) continue
    const value = defaultValue(path)
    if (typeof value !== 'number') continue
    let parameter: FormulaParameter = { name, value }
    if (path.length === 2 && !Object.hasOwn(baseline, path[0])) {
      if (path[1] === 'index') parameter = { name, ...index }
      if (path[1] === 'u') parameter = { name, ...normalized }
      if (path[1] === 'count') parameter = { name, ...total, value: 1 }
    }
    inputs.set(name, Object.hasOwn(defaults, name) ? defaults[name] : parameter)
  }
  const axes = [...order.filter(name => inputs.has(name)), ...[...inputs.keys()].filter(name => !order.includes(name))]
  if (!axes.length) axes.push('u')
  const parameters = axes.map(name => inputs.get(name) ?? defaults[name])
  if (!inputs.has('n') && axes.some(name => name === 'u' || name === 'i' || name === 'sample.localIndex')) {
    parameters.push(defaults.n)
  }
  if (!inputs.has('sample.count') && axes.some(name => name === 'sample.u' || name === 'sample.index')) {
    parameters.push(defaults['sample.count'])
  }
  return { axes, parameters }
}

function parameterPath(name: string) {
  const path = name.split('.')
  return path.some(key => ['__proto__', 'prototype', 'constructor'].includes(key)) ? undefined : path
}

function defaultValue(path: string[]) {
  if (!Object.hasOwn(baseline, path[0])) return 0
  let value: Value | undefined = baseline
  for (const key of path) {
    if (Array.isArray(value)) value = Object.hasOwn(formulaComponents, key) ? value[formulaComponents[key]] : undefined
    else if (typeof value === 'object' && Object.hasOwn(value, key)) value = value[key]
    else return undefined
  }
  return value
}

function setParameter(scope: Variables, path: string[], value: number) {
  let object = scope
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]
    const child = Object.hasOwn(object, key) ? object[key] : undefined
    if (Array.isArray(child)) {
      const component = path[i + 1]
      if (i === path.length - 2 && Object.hasOwn(formulaComponents, component)) {
        const vector = child.slice()
        vector[formulaComponents[component]] = value
        object[key] = vector
      }
      return
    }
    const nested = typeof child === 'object' ? { ...child } : {}
    object[key] = nested
    object = nested
  }
  object[path.at(-1)!] = value
}

export function sampleFormula(formula: FormulaInspection, axis: string, start: number, end: number,
  fixed: Readonly<Record<string, number>>, count = 161): CurveSamples {
  const x = Array.from({ length: count }, (_, i) => start + (end - start) * i / Math.max(1, count - 1))
  const series = new Map<string, CurveSeries>()
  const output = formula.assigned ? '' : /^\s*color\s*\(/.test(formula.expandedSource ?? formula.source) ? 'color' : 'value'
  const base = { ...baseline }
  for (const [name, value] of Object.entries(fixed)) {
    const path = parameterPath(name)
    if (path) setParameter(base, path, value)
  }
  const axisPath = parameterPath(axis)
  let failures = 0
  for (const [index, at] of x.entries()) {
    const n = Math.max(1, Math.round(axis === 'n' ? at : fixed.n ?? 1))
    const u = axis === 'i' ? Math.round(at) / Math.max(1, n - 1)
      : axis === 'u' ? at : fixed.u ?? (fixed.i ?? 0) / Math.max(1, n - 1)
    const i = axis === 'i' ? Math.round(at) : axis === 'u' ? u * Math.max(0, n - 1) : fixed.i ?? u * Math.max(0, n - 1)
    const t = axis === 't' ? at : fixed.t ?? 0
    const sampleCount = Math.max(1, Math.round(axis === 'sample.count' ? at : fixed['sample.count'] ?? formula.sampleCount ?? n))
    const sampleU = axis === 'sample.index' ? Math.round(at) / Math.max(1, sampleCount - 1)
      : axis === 'sample.u' ? at : fixed['sample.u'] ?? (fixed['sample.index'] === undefined
        ? u : fixed['sample.index'] / Math.max(1, sampleCount - 1))
    const sampleIndex = axis === 'sample.index' ? Math.round(at) : axis === 'sample.u' ? sampleU * (sampleCount - 1)
      : fixed['sample.index'] ?? sampleU * (sampleCount - 1)
    const scope = { ...base }
    if (axisPath) setParameter(scope, axisPath, at)
    Object.assign(scope, { t, i, n, u, time: { ms: t, s: t / 1000 } })
    scope.sample = {
      ...scope.sample as Variables,
      index: sampleIndex, count: sampleCount, u: sampleU,
      localIndex: axis === 'sample.localIndex' ? Math.round(at) : fixed['sample.localIndex'] ?? i,
    }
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
