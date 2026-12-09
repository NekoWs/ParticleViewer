import { type Formula, type FormulaInspection, type Value, type Variables, formulaComponents, formulaInputs,
  formulaTime, setFormulaBuiltin, setFormulaVariable } from './formula.ts'

export type CurveSeries = { name: string; group: string; values: (number | null)[] }
export type CurveSamples = { x: number[]; series: CurveSeries[]; dependencies: CurveSeries[]; failures: number; invalid: string[] }
export type FormulaParameter = { name: string; value: number; min?: number; max?: number; integer?: boolean }
export type CurveSweep = { axis: string; from: number; to: number }

const vector = [0, 0, 0]
const baseline: Variables = {
  x: 0, y: 0, z: 0, dt: 1, age: 0, life: 100, progress: 0, sx: 0, sy: 0, sz: 0,
  pos: vector, velocity: vector, acceleration: vector, color: [1, 1, 1, 1], scale: 1, glow: 0, light: 0,
  initial: { pos: vector }, seed: { pos: vector }, world: { pos: vector }, field: { acceleration: vector },
  sample: { ordinal: 0, index: 0, count: 1, u: 0, localIndex: 0, normal: vector,
    uv: { u: 0, v: 0 }, hasUv: false, face: -1, area: 0 },
  time: formulaTime(0), particle: { ageTicks: 0, lifeTicks: 100, progress: 0, scale: 1, glow: 0, light: 0 },
  path: { u: 0 },
}
const order = ['t', 'u', 'sample.u', 'i', 'sample.ordinal', 'sample.index', 'age', 'particle.ageTicks', 'n', 'sample.count']
const root = (name: string) => name.split('.')[0]
const axisName = (name: string) => name === 'time.ms' || name === 'time.s' ? 't' : name

function inspectionInputs(formula: FormulaInspection) {
  const assigned = formula.assigned && [...formula.assigned, 'pos', 'color', 'velocity', 'scale', 'glow', 'light']
  return formula.evaluate?.inputs ?? formulaInputs(formula.expandedSource ?? formula.source, assigned)
}

function resolveInputs(formula: FormulaInspection, inputs: readonly string[]) {
  const context = formula.curveContext
  const pending = new Set(inputs)
  const bindings = context?.bindings ?? []
  const steps: (readonly [string, Formula, builtin?: true])[] = []
  function addPath() {
    const path = context?.path
    if (!path || !pending.delete('path.u')) return
    const { start, end } = path
    steps.push(['path', scope => {
      const from = Number(start(scope))
      const to = end ? Number(end(scope)) : from
      return { u: from + (to - from) * Number((scope.sample as Variables).u) }
    }, true])
    pending.add('sample.u')
    for (const input of [...(start.inputs ?? []), ...(end?.inputs ?? [])]) pending.add(input)
  }
  for (let i = bindings.length; i >= 0; i--) {
    if (context?.path?.afterBindings === i) addPath()
    if (!i) break
    const binding = bindings[i - 1]
    const matched = [...pending].filter(name => root(name) === binding[0] &&
      !(name.includes('.') && (context?.copies?.has(binding[0]) && /\.(index|count|u)$/.test(name) ||
        ['sample', 'time', 'particle', 'path'].includes(binding[0]) && defaultValue(name.split('.')) !== undefined)))
    if (!matched.length) continue
    for (const name of matched) pending.delete(name)
    steps.push(binding)
    for (const name of binding[1].inputs ?? []) pending.add(name)
  }
  return { names: [...pending], steps: steps.reverse() }
}

export function formulaParameters(formula: FormulaInspection, time: number, members: number) {
  const count = Math.max(1, Math.round(formula.curveContext?.members ?? members))
  const index = { value: 0, min: 0, integer: true }
  const normalized = { value: 0, min: 0, max: 1 }
  const total = { value: count, min: 1, integer: true }
  const defaults: Record<string, FormulaParameter> = {
    t: { name: 't', value: time, min: 0 }, u: { name: 'u', ...normalized },
    i: { name: 'i', ...index }, n: { name: 'n', ...total },
    age: { name: 'age', ...index }, progress: { name: 'progress', ...normalized },
    'sample.u': { name: 'sample.u', ...normalized },
    'sample.index': { name: 'sample.index', ...index },
    'sample.ordinal': { name: 'sample.ordinal', ...index },
    'sample.localIndex': { name: 'sample.localIndex', ...index },
    'sample.count': { name: 'sample.count', ...total, value: formula.sampleCount ?? count },
    'sample.uv.u': { name: 'sample.uv.u', ...normalized },
    'sample.uv.v': { name: 'sample.uv.v', ...normalized },
    'particle.ageTicks': { name: 'particle.ageTicks', ...index },
    'particle.lifeTicks': { name: 'particle.lifeTicks', ...total, value: formula.curveContext?.life ?? 100 },
  }
  const references = inspectionInputs(formula)
  const context = formula.curveContext
  const bound = new Set(context?.bindings.map(([name]) => name))
  const { names } = resolveInputs(formula, references)
  const unavailable: string[] = []
  const inputs = new Map<string, FormulaParameter>()
  for (const input of names) {
    const name = axisName(input)
    const path = parameterPath(name)
    if (!path) continue
    const copy = context?.copies?.get(path[0])
    const value = defaultValue(path)
    if (context?.unavailable?.includes(path[0]) || (value === undefined && !copy)) {
      unavailable.push(input)
      continue
    }
    if (copy && path.length === 2) {
      if (path[1] === 'index' && copy.count > 1) inputs.set(name, { name, ...index, max: copy.count - 1 })
      else if (path[1] === 'u' && copy.count > 1) inputs.set(name, { name, ...normalized, max: (copy.count - 1) / Math.max(1, copy.count - (copy.cyclic ? 0 : 1)) })
      else if (!['index', 'u', 'count'].includes(path[1])) unavailable.push(input)
      continue
    }
    if (typeof value !== 'number') continue
    let parameter: FormulaParameter = { name, value }
    if (name === 'life' && context?.life !== undefined) parameter = { name, value: context.life }
    inputs.set(name, Object.hasOwn(defaults, name) ? defaults[name] : parameter)
  }
  const axes = [...order.filter(name => inputs.has(name)), ...[...inputs.keys()].filter(name => !order.includes(name))]
  const derived = new Map<string, string>()
  for (const name of references) {
    if (!(bound.has(root(name)) || name === 'path.u' && context?.path)) continue
    const resolved = resolveInputs(formula, [name])
    if (resolved.steps.some(([, evaluate]) => evaluate.usesRandom)) continue
    const dependencies = resolved.names.map(axisName)
    const driver = axes.find(axis => dependencies.includes(axis))
    if (driver) derived.set(name, driver)
  }
  if (!axes.length) axes.push('u')
  const parameters = axes.map(name => inputs.get(name) ?? defaults[name])
  if (!inputs.has('n') && axes.some(name => name === 'u' || name === 'i' || name === 'sample.localIndex')) {
    parameters.push(defaults.n)
  }
  if (!inputs.has('sample.count') && axes.some(name => name === 'sample.u' || name === 'sample.index' || name === 'sample.ordinal')) {
    parameters.push(defaults['sample.count'])
  }
  return { axes: [...axes, ...derived.keys()], parameters, derived, unavailable }
}

function parameterPath(name: string) {
  const path = name.split('.')
  return path.some(key => ['__proto__', 'prototype', 'constructor'].includes(key)) ? undefined : path
}

function defaultValue(path: string[]) {
  if (path.length === 1 && ['i', 'n', 'u', 't'].includes(path[0])) return 0
  return scopeValue(baseline, path)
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
  fixed: Readonly<Record<string, number>>, count = 161, sweep?: CurveSweep): CurveSamples {
  const driver = sweep?.axis ?? axis
  const from = sweep?.from ?? start, to = sweep?.to ?? end
  const x = Array.from({ length: count }, (_, i) => from + (to - from) * i / Math.max(1, count - 1))
  const series = new Map<string, CurveSeries>()
  const dependencies = new Map<string, CurveSeries>()
  const invalid = new Set<string>()
  const context = formula.curveContext
  const { steps } = resolveInputs(formula, sweep ? [...inspectionInputs(formula), axis] : inspectionInputs(formula))
  const bindingNames = new Set(steps.map(([name]) => name))
  const output = formula.assigned ? '' : /^\s*color\s*\(/.test(formula.expandedSource ?? formula.source) ? 'color' : 'value'
  const base: Variables = { ...baseline, life: context?.life ?? baseline.life }
  for (const [name, value] of Object.entries(fixed)) {
    const path = parameterPath(name)
    if (path) setParameter(base, path, value)
  }
  const axisPath = parameterPath(driver)
  let failures = 0
  for (const [index, at] of x.entries()) {
    const n = Math.max(1, Math.round(driver === 'n' ? at : fixed.n ?? context?.members ?? 1))
    const u = driver === 'i' ? Math.round(at) / Math.max(1, n - 1)
      : driver === 'u' ? at : fixed.u ?? (fixed.i ?? 0) / Math.max(1, n - 1)
    const i = driver === 'i' ? Math.round(at) : driver === 'u' ? u * Math.max(0, n - 1) : fixed.i ?? u * Math.max(0, n - 1)
    const t = driver === 't' ? at : fixed.t ?? 0
    const sampleCount = Math.max(1, Math.round(driver === 'sample.count' ? at : fixed['sample.count'] ?? formula.sampleCount ?? n))
    const sampleU = driver === 'sample.index' ? Math.round(at) / Math.max(1, sampleCount - 1)
      : driver === 'sample.u' ? at : fixed['sample.u'] ?? (fixed['sample.index'] === undefined
        ? u : fixed['sample.index'] / Math.max(1, sampleCount - 1))
    const sampleIndex = driver === 'sample.index' ? Math.round(at) : driver === 'sample.u' ? sampleU * (sampleCount - 1)
      : fixed['sample.index'] ?? sampleU * (sampleCount - 1)
    const scope: Variables = { ...base }
    if (axisPath) setParameter(scope, axisPath, at)
    Object.assign(scope, { t, i, n, u, time: formulaTime(t, Number((scope.time as Variables).deltaTicks)) })
    scope.sample = {
      ...scope.sample as Variables,
      index: sampleIndex, count: sampleCount, u: sampleU,
      ordinal: driver === 'sample.ordinal' ? Math.round(at) : fixed['sample.ordinal'] ??
        (formula.completion?.hintContext === 'compose' ? sampleIndex : i),
      localIndex: driver === 'sample.localIndex' ? Math.round(at) : fixed['sample.localIndex'] ?? i,
    }
    for (const [name, copy] of context?.copies ?? []) {
      const span = Math.max(1, copy.count - (copy.cyclic ? 0 : 1))
      const indexName = name + '.index', uName = name + '.u'
      const position = driver === uName ? at : fixed[uName] ?? 0
      const ordinal = driver === indexName ? Math.round(at)
        : driver === uName ? Math.round(position * span) : fixed[indexName] ?? Math.round(position * span)
      scope[name] = { index: ordinal, u: ordinal / span, count: copy.count }
      scope[indexName] = ordinal
      scope[uName] = ordinal / span
      scope[name + '.count'] = copy.count
    }
    for (const name of context?.unavailable ?? []) delete scope[name]
    if (sweep) x[index] = NaN
    try {
      for (const [name, evaluate, builtin] of steps) {
        const value = evaluate(scope)
        if (builtin) {
          scope['path.u'] = (value as Variables).u
          setFormulaBuiltin(scope, name, value)
        } else setFormulaVariable(scope, name, value)
      }
      if (sweep) {
        const value = scopeValue(scope, axis.split('.'))
        x[index] = typeof value === 'number' ? value : NaN
      }
      if (!Number.isFinite(x[index])) { invalid.add(axis); failures++; continue }
      if (x[index] < start || x[index] > end) { x[index] = NaN; continue }
      for (const name of bindingNames) {
        const value = scope[name]
        // Text and boolean bindings can drive conditions without representing a numeric trace.
        if (typeof value !== 'number' && typeof value !== 'object') continue
        flatten(value, name, (component, _, scalar) => {
          record(dependencies, component, 'dependencies', scalar, index)
        })
      }
      const result = formula.evaluate?.(scope)
      if (result === undefined) { failures++; continue }
      let valid = true, components = 0
      const collect = (name: string, group: string, value: number) => {
        components++
        record(series, name, group, value, index)
        if (!Number.isFinite(value)) { invalid.add(name); valid = false }
      }
      flatten(result, output, collect)
      if (!valid || !components) failures++
    } catch { failures++ }
  }
  return { x, series: [...series.values()], dependencies: [...dependencies.values()], failures, invalid: [...invalid] }

  function record(lines: Map<string, CurveSeries>, name: string, group: string, value: number, index: number) {
    let line = lines.get(name)
    if (!line) { line = { name, group, values: Array(count).fill(null) }; lines.set(name, line) }
    if (Number.isFinite(value)) line.values[index] = value
  }
}

function scopeValue(scope: Variables, path: string[]) {
  const exact = path.join('.')
  if (Object.hasOwn(scope, exact)) return scope[exact]
  let value: Value | undefined = scope
  for (const name of path) {
    if (Array.isArray(value) && Object.hasOwn(formulaComponents, name)) value = value[formulaComponents[name]]
    else if (typeof value === 'object' && Object.hasOwn(value, name)) value = (value as Variables)[name]
    else return undefined
  }
  return value
}

function flatten(value: Value, name: string, send: (name: string, group: string, value: number) => void) {
  if (Array.isArray(value)) {
    const keys = name === 'color' ? ['r', 'g', 'b', 'a'] : ['x', 'y', 'z', 'w']
    value.forEach((component, index) => send(name + '.' + (keys[index] ?? index), name, Number(component)))
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, component] of Object.entries(value)) flatten(component, name ? name + '.' + key : key, send)
  } else send(name, name === 'value' ? 'value' : 'scalars', typeof value === 'string' ? NaN : Number(value))
}
