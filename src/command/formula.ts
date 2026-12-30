import { CommandIssue, substitute, type CommandInput, type HintContext, type SyntaxKind } from './input.ts'
import { fbm, mulberry, noise3D } from './noise.ts'

export type Value = number | boolean | string | number[] | { [key: string]: Value }
const builtinRoots = Symbol('formulaBuiltinRoots')
const formulaSlots = Symbol('formulaSlots')
export type Variables = Record<string, Value> & {
  [builtinRoots]?: Readonly<Record<string, Value>>
  [formulaSlots]?: FormulaSlots
}

// Keep names of real input objects independent from a same-named bare local.
const builtinNamespaces = new Set(['sample', 'time', 'particle', 'pos', 'initial', 'seed', 'color', 'velocity',
  'acceleration', 'world', 'field', 'nearestEntity', 'neighbor', 'event', 'path'])
export function setFormulaVariable(scope: Variables, name: string, value: Value) {
  assignFormulaVariable(scope, name, value)
  scope[formulaSlots]?.layout.refresh(scope, name)
}

function assignFormulaVariable(scope: Variables, name: string, value: Value) {
  if (builtinNamespaces.has(name) && Object.hasOwn(scope, name) && !Object.hasOwn(scope[builtinRoots] ?? {}, name)) {
    scope[builtinRoots] = { ...scope[builtinRoots], [name]: scope[name] }
  }
  scope[name] = value
}

export function setFormulaBuiltin(scope: Variables, name: string, value: Value) {
  assignFormulaBuiltin(scope, name, value)
  scope[formulaSlots]?.layout.refresh(scope, name)
}

function assignFormulaBuiltin(scope: Variables, name: string, value: Value) {
  if (Object.hasOwn(scope, name)) scope[builtinRoots] = { ...scope[builtinRoots], [name]: value }
  else scope[name] = value
}

export function formulaScopeSnapshot(scope: Variables, inputs: readonly string[]): Variables {
  const result: Variables = { [builtinRoots]: scope[builtinRoots] }
  for (const name of inputs) if (Object.hasOwn(scope, name)) result[name] = scope[name]
  return result
}

export function resetFormulaLocals(scope: Variables, names: readonly string[]) {
  scope[builtinRoots] = undefined
  for (const name of names) delete scope[name]
}

export const validFormulaIdentifier = (name: string) =>
  /^(?!__proto__$|constructor$|prototype$)[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(name)
export const reservedFormulaConstant = (name: string) =>
  name === 'undefined' || name === 'this' || name === 'when' || Object.hasOwn(constants, name)
export const formulaTime = (ms: number, deltaTicks = 1) => ({ ms, s: ms / 1000, deltaTicks })
export interface Formula { (variables: Variables): Value; offset?: number; usesRandom?: true; randomCall?: string; inputs?: readonly string[] }
export type FormulaInspection = {
  from: number; to: number; source: string; label: string
  evaluate?: Formula; assigned?: string[]; expandedSource?: string; sampleCount?: number
  inBlock?: true
  curveContext?: {
    bindings: readonly (readonly [name: string, formula: Formula])[]
    copies?: ReadonlyMap<string, { count: number; cyclic?: boolean }>
    path?: { start: Formula; end?: Formula; afterBindings: number }
    unavailable?: readonly string[]
    life?: number
    members?: number
  }
  completion?: {
    names: readonly string[]
    placeholders: readonly string[]
    hintContext?: HintContext
    repeatAliases?: string[]
  }
}
type NumericOperation = (a: number, b: number) => number | boolean
export type FormulaToken = { text: string; from: number; to: number }
const constants: Record<string, number | boolean> = {
  PI: Math.PI, E: Math.E, TAU: 2 * Math.PI, HALF_PI: Math.PI / 2, QUARTER_PI: Math.PI / 4,
  DEG2RAD: Math.PI / 180, RAD2DEG: 180 / Math.PI, true: true, false: false,
}
const mathFunctions = ['abs', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'cos', 'cosh', 'exp', 'floor', 'log',
  'log10', 'max', 'min', 'pow', 'round', 'sign', 'sin', 'sinh', 'sqrt', 'tan', 'tanh', 'trunc'] as const
const functions: Record<string, (...args: never[]) => Value> = Object.fromEntries(mathFunctions.map(name => [name, Math[name]]))

function scalar(value: Value): number {
  if (typeof value !== 'number') throw new TypeError('Expected a scalar')
  return value
}

const formulaColors = new WeakSet<number[]>()

export function formulaColor<T extends number[]>(value: T): T {
  formulaColors.add(value)
  return value
}

function numericComponents(value: Value): value is number[] {
  return Array.isArray(value) && value.length >= 2 && value.length <= 4 && value.every(x => typeof x === 'number')
}

function isVector(value: Value): value is number[] {
  return numericComponents(value) && !formulaColors.has(value)
}

function vectorNorm(a: number[], b?: number[]) {
  const x = b === undefined ? a[0] : a[0] - b[0]
  const y = b === undefined ? a[1] : a[1] - b[1]
  let squares = x * x + y * y
  for (let i = 2; i < a.length; i++) {
    const d = b === undefined ? a[i] : a[i] - b[i]
    squares += d * d
  }
  return Math.sqrt(squares)
}

const clampUnit = (x: number) => Math.min(Math.max(x, 0), 1)
const hsvChannel = (hue: number, chroma: number, value: number, offset: number) => {
  const sector = offset + hue
  const k = sector - 6 * Math.floor(sector / 6)
  return value - chroma * clampUnit(Math.min(k, 4 - k))
}

function bezier(...args: Value[]): Value {
  const t = scalar(args.pop()!)
  const u = 1 - t
  const weights = args.length === 3 ? [u * u, 2 * u * t, t * t] :
    [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  const p0 = args[0]
  if (args.every(point => typeof point === 'number')) {
    let sum = weights[0] * (p0 as number)
    for (let i = 1; i < args.length; i++) sum += weights[i] * (args[i] as number)
    return sum
  }
  if (isVector(p0) && args.every(point => isVector(point) && point.length === p0.length)) {
    return p0.map((x, axis) => {
      let sum = weights[0] * x
      for (let i = 1; i < args.length; i++) sum += weights[i] * (args[i] as number[])[axis]
      return sum
    })
  }
  throw new TypeError('Expected scalar control points or vectors of the same dimension')
}

Object.assign(functions, {
  rgb: (r: Value, g: Value, b: Value) => [scalar(r), scalar(g), scalar(b)],
  hsv: (h: Value, s: Value, v: Value) => {
    const hue = scalar(h), saturation = clampUnit(scalar(s)), value = clampUnit(scalar(v))
    const sector = (hue - Math.floor(hue)) * 6, chroma = value * saturation
    return [hsvChannel(sector, chroma, value, 5), hsvChannel(sector, chroma, value, 3), hsvChannel(sector, chroma, value, 1)]
  },
  hypot: (...args: Value[]) => {
    const a = scalar(args[0]), b = scalar(args[1]), squares = a * a + b * b
    if (args.length === 2) return Math.sqrt(squares)
    const c = scalar(args[2])
    return Math.sqrt(squares + c * c)
  },
  bezier,
  vec2: (x: number, y = x) => [x, y],
  vec3: (x: number, y = x, z = x) => [x, y, z],
  polar: (r: number, theta: number, y = 0) => {
    if (typeof r !== 'number' || typeof theta !== 'number' || typeof y !== 'number') return [NaN, NaN, NaN]
    return [r * Math.cos(theta), y, r * Math.sin(theta)]
  },
  spherical: (r: number, theta: number, phi: number) => {
    if (typeof r !== 'number' || typeof theta !== 'number' || typeof phi !== 'number') return [NaN, NaN, NaN]
    const radial = r * Math.cos(phi)
    return [radial * Math.cos(theta), r * Math.sin(phi), radial * Math.sin(theta)]
  },
  vec4: (x: number, y = x, z = x, w = x) => [x, y, z, w],
  color: (r: number, g: number, b: number, a = 1) => formulaColor([r, g, b, a]),
  vec: (...values: number[]) => values,
  ln: Math.log,
  random: Math.random,
  noise: noise3D,
  fbm: (x: number, y: number, z: number, octaves = 4, seed = 0) => fbm(x, y, z, Math.trunc(octaves), seed),
  int: Math.trunc,
  float: Number,
  bool: Boolean,
  norm: (index: number, count: number) => Math.trunc(index) < 0 || Math.trunc(count) < 0 ? NaN : Math.trunc(index) / Math.max(Math.trunc(count) - 1, 1),
  map_range: (value: number, lo: number, hi: number, from: number, to: number) => from + (to - from) * (value - lo) / (hi - lo),
  remap: (value: number, lo: number, hi: number, from: number, to: number) => Math.min(Math.max(from, to),
    Math.max(Math.min(from, to), from + (to - from) * (value - lo) / (hi - lo))),
  ease_linear: (a: number, b: number, t: number) => a + (b - a) * t,
  ease_in_out: (a: number, b: number, raw: number) => {
    const t = Math.min(1, Math.max(0, raw))
    return a + (b - a) * t * t * (3 - 2 * t)
  },
  ease_out_back: (a: number, b: number, raw: number) => {
    const t = Math.min(1, Math.max(0, raw)) - 1
    return a + (b - a) * (1 + 2.70158 * t ** 3 + 1.70158 * t ** 2)
  },
  hash: (seed: number, salt: number) => {
    let x = ((seed ^ salt) + 0x9e3779b9) | 0
    x = Math.imul(x ^ x >>> 16, 0x85ebca6b)
    x = Math.imul(x ^ x >>> 13, 0xc2b2ae35)
    return ((x ^ x >>> 16) & 0x7fffffff) / 2147483648
  },
  clamp: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
  mix: (a: Value, b: Value, amount: Value) => {
    const t = scalar(amount)
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t
    if (numericComponents(a) && numericComponents(b) && a.length === b.length && formulaColors.has(a) === formulaColors.has(b)) {
      const mixed = a.map((x, i) => x + (b[i] - x) * t)
      return formulaColors.has(a) ? formulaColor(mixed) : mixed
    }
    throw new TypeError('Expected two numbers or matching vectors')
  },
  lerp: (a: Value, b: Value, t: number) => combine(a, b, (x, y) => x + (y - x) * t),
  fract: (x: number) => x - Math.floor(x),
  mod: (x: number, y: number) => x - y * Math.floor(x / y),
  step: (edge: number, x: number) => Number(x >= edge),
  smoothstep: (lo: number, hi: number, x: number) => {
    const t = Math.min(Math.max((x - lo) / (hi - lo), 0), 1)
    return t * t * (3 - 2 * t)
  },
  length: (v: Value) => {
    if (!isVector(v)) throw new TypeError('Expected a vector')
    return vectorNorm(v)
  },
  distance: (a: Value, b: Value) => {
    if (!isVector(a) || !isVector(b) || b.length !== a.length) throw new TypeError('Expected vectors of the same dimension')
    return vectorNorm(a, b)
  },
  normalize: (v: number[]) => v.map(x => x / (Math.hypot(...v) || 1)),
  dot: (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0),
  cross: (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  rotateX: (value: Value, angle: number) => {
    if (!Array.isArray(value) || value.length !== 3) return NaN
    const [x, y, z] = value, c = Math.cos(angle), s = Math.sin(angle)
    return [x, y * c - z * s, y * s + z * c]
  },
  rotateY: (value: Value, angle: number) => {
    if (!Array.isArray(value) || value.length !== 3) return NaN
    const [x, y, z] = value, c = Math.cos(angle), s = Math.sin(angle)
    return [x * c + z * s, y, -x * s + z * c]
  },
  rotateZ: (value: Value, angle: number) => {
    if (!Array.isArray(value) || value.length !== 3) return NaN
    const [x, y, z] = value, c = Math.cos(angle), s = Math.sin(angle)
    return [x * c - y * s, x * s + y * c, z]
  },
  rand: (seed: number) => mulberry(seed)(),
})

const operators = {
  '||': [1, undefined], '&&': [2, undefined], '==': [3, (a, b) => a === b], '!=': [3, (a, b) => a !== b],
  '<': [4, (a, b) => a < b], '>': [4, (a, b) => a > b],
  '<=': [4, (a, b) => a <= b], '>=': [4, (a, b) => a >= b],
  '+': [5, (a, b) => a + b], '-': [5, (a, b) => a - b],
  '*': [6, (a, b) => a * b], '/': [6, (a, b) => a / b], '%': [6, (a, b) => a % b],
  '^': [7, (a, b) => a ** b], '**': [7, (a, b) => a ** b],
} satisfies Record<string, [number, NumericOperation?]>
type BinaryOperator = keyof typeof operators
type UnaryOperator = '+' | '-' | '!'
type FormulaCall = (...args: Value[]) => Value
type QualifiedMember = { root: string; members: string[]; path?: string }
type BinaryStep = { operator: BinaryOperator; right: FormulaNode }
type FormulaNode =
  | { kind: 'literal'; value: number | boolean | string }
  | { kind: 'variable'; name: string }
  | { kind: 'rand01'; channel: number }
  | { kind: 'call'; fn: FormulaCall; args: FormulaNode[] }
  | { kind: 'vector'; items: FormulaNode[] }
  | { kind: 'member'; base: FormulaNode; name: string; qualified?: QualifiedMember }
  | { kind: 'index'; base: FormulaNode; index: FormulaNode }
  | { kind: 'unary'; operator: UnaryOperator; operand: FormulaNode }
  | { kind: 'binary'; left: FormulaNode; steps: BinaryStep[] }
  | { kind: 'conditional'; condition: FormulaNode; whenTrue: FormulaNode; whenFalse: FormulaNode }
  | { kind: 'when'; subject: FormulaNode; choices: { label: FormulaNode; result: FormulaNode }[]; otherwise: FormulaNode }
type Reference = Extract<FormulaNode, { kind: 'variable' | 'member' | 'rand01' }>
const formulaTrees = new WeakMap<Formula, FormulaNode>()
const numberToken = /^(?:\d|\.\d)/
const identifier = /^[A-Za-z_]\w*$/
export const formulaComponents: Readonly<Record<string, number>> = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 }
export const formulaMethods = ['len', 'length', 'normalize', 'dot', 'cross', 'rotateX', 'rotateY', 'rotateZ']
const mathConstants: Readonly<Record<string, number>> = {
  pi: Math.PI, e: Math.E, tau: 2 * Math.PI, halfPi: Math.PI / 2, quarterPi: Math.PI / 4,
  deg2rad: Math.PI / 180, rad2deg: 180 / Math.PI,
}
// The new dotted syntax must not advertise functions that only the Viewer implements.
const commandMathCalls = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sqrt', 'abs', 'sign', 'exp', 'log', 'ln',
  'floor', 'ceil', 'round', 'fract', 'pow', 'min', 'max', 'clamp', 'map_range', 'remap', 'int', 'float',
  'bool', 'step', 'smoothstep', 'mod', 'noise', 'fbm', 'rand', 'random', 'hash', 'color', 'vec2', 'vec3',
  'vec4', 'vec', 'polar', 'spherical', 'norm', 'ease_linear', 'ease_in_out', 'ease_out_back',
  'hypot', 'length', 'distance', 'rgb', 'hsv', 'mix', 'bezier',
])
export const formulaMathMembers = () => [...Object.keys(mathConstants), ...commandMathCalls]
const callArity = new Map([
  [functions.hypot, [2, 3]], [functions.length, [1]], [functions.distance, [2]], [functions.hsv, [3]],
  [functions.bezier, [4, 5]], [functions.rgb, [3]], [functions.mix, [3]], [functions.polar, [2, 3]], [functions.spherical, [3]],
])
const numericCalls = new Set([...mathFunctions, 'ln', 'random', 'noise', 'fbm', 'int', 'float', 'norm',
  'remap', 'hash', 'clamp', 'fract', 'mod', 'step', 'smoothstep',
  'hypot', 'length', 'distance', 'dot', 'rand'].map(name => functions[name]))
const scalarOrVectorCall = (fn: FormulaCall) => fn === functions.mix || fn === functions.lerp || fn === functions.bezier
const vectorWidths = new Map([
  [functions.vec2, 2], [functions.vec3, 3], [functions.vec4, 4], [functions.rgb, 3], [functions.hsv, 3],
  [functions.polar, 3], [functions.spherical, 3],
])
const composeInternalName = (name: string) => name.startsWith('__pd')

function knownArgumentShape(node: FormulaNode): number | 'scalar' | 'color' | 'other' | undefined {
  if (node.kind === 'literal') return typeof node.value === 'number' ? 'scalar' : 'other'
  if (node.kind === 'vector') return 'other'
  if (node.kind === 'unary') return node.operator === '!' ? 'other' : knownArgumentShape(node.operand)
  if (node.kind === 'binary' && knownArgumentShape(node.left) === 'scalar' &&
    node.steps.every(step => knownArgumentShape(step.right) === 'scalar')) {
    return node.steps.every(step => operators[step.operator][0] >= 5) ? 'scalar' : undefined
  }
  if (node.kind !== 'call') return
  if (numericCalls.has(node.fn)) return 'scalar'
  if (node.fn === functions.bool) return 'other'
  if (node.fn === functions.color) return 'color'
  if (node.fn === functions.bezier || node.fn === functions.mix) return knownArgumentShape(node.args[0])
  return vectorWidths.get(node.fn)
}

function invalidLibraryArguments(fn: FormulaCall, args: FormulaNode[]) {
  const shapes = args.map(knownArgumentShape)
  const known = (shape: typeof shapes[number]) => shape !== undefined
  const vector = (shape: typeof shapes[number]) => typeof shape === 'number' && shape >= 2 && shape <= 4
  if (fn === functions.hypot || fn === functions.hsv || fn === functions.rgb) return shapes.some(shape => known(shape) && shape !== 'scalar')
  if (fn === functions.length || fn === functions.distance) {
    const dims = shapes.filter(known)
    return dims.some(shape => !vector(shape) || shape !== dims[0])
  }
  if (fn === functions.bezier || fn === functions.mix) {
    const t = shapes.pop()
    const points = shapes.filter(known)
    return known(t) && t !== 'scalar' || points.some(shape => shape !== points[0] ||
      shape !== 'scalar' && !vector(shape) && !(fn === functions.mix && shape === 'color'))
  }
  return false
}

export function formulaNameKind(name: string) {
  if (name === 'rand01' || Object.hasOwn(functions, name)) return 'function'
  if (Object.hasOwn(constants, name)) return 'constant'
  return 'variable'
}

function combine(a: Value, b: Value, op: NumericOperation): Value {
  if (Array.isArray(a)) return a.map((x, i) => Number(op(x, Array.isArray(b) ? b[i] : Number(b))))
  if (Array.isArray(b)) return b.map(y => Number(op(Number(a), y)))
  return op(Number(a), Number(b))
}

export function formulaTokens(source: string): FormulaToken[] {
  const pattern = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|\{[A-Za-z0-9_.:-]+\}|[A-Za-z_]\w*|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|==|!=|<=|>=|&&|\|\||\*\*|->|[+\-*/%^]=|\S/gi
  return [...source.matchAll(pattern)].map(match => ({ text: match[0], from: match.index, to: match.index + match[0].length }))
}

export function colorFormula(input: CommandInput, argument: Pick<ReturnType<CommandInput['read']>, 'offsets' | 'value' | 'from' | 'to'>, tokens: FormulaToken[]) {
  const { offsets, value, from, to } = argument
  let last = from
  for (const [index, token] of tokens.entries()) {
    const word = token.text
    let kind: SyntaxKind = 'operator'
    if (word.startsWith('"') || word.startsWith('//') || word.startsWith('/*')) kind = 'string'
    else if (word === 'when' || word === 'else') kind = 'keyword'
    else if (numberToken.test(word) || Object.hasOwn(constants, word)) kind = 'number'
    else if ((formulaNameKind(word) === 'function' || tokens[index - 1]?.text === '.' && formulaMethods.includes(word)) &&
      value.slice(token.to).trimStart().startsWith('(')) kind = 'function'
    else if (identifier.test(word) || word.startsWith('{')) kind = 'variable'
    const start = offsets[token.from] ?? offsets.at(-1)!
    const end = offsets[token.to] ?? offsets.at(-1)!
    input.mark(last, start, 'string')
    input.mark(start, end, kind)
    last = end
  }
  input.mark(last, to, 'string')
}

export function readFormulaText(input: CommandInput, label = 'arg.formula', names?: ReadonlySet<string>) {
  input.suggest([...Object.keys(functions), ...Object.keys(constants)], 'formula')
  return inspectFormula(input, label, input.read(label, null), names)
}

export function formulaCompletionNames(names: readonly string[]) {
  return [...Object.keys(functions), ...Object.keys(constants), 'when', 'math', ...names]
}

function inspectFormula(input: CommandInput, label: string, argument: ReturnType<CommandInput['read']>,
  names?: ReadonlySet<string>, inBlock?: true, placeholders = Object.keys(input.substitutions)) {
  const tokens = formulaTokens(argument.value)
  const { value, rawValue, from, to } = argument
  const substituted = rawValue !== value
  colorFormula(input, { ...argument, value: rawValue }, substituted ? formulaTokens(rawValue) : tokens)
  const inspection: FormulaInspection = { from, to, source: rawValue, label }
  inspection.completion = { names: names ? [...names] : [], placeholders, hintContext: input.hintContext }
  if (inBlock) inspection.inBlock = true
  if (substituted) inspection.expandedSource = value
  input.formulas.push(inspection)
  if (!argument.value.trim() || argument.value.length > 2048) input.fail('issue.formulaLength', {}, argument.from)
  return { ...argument, tokens, inspection }
}

export function readFormula(input: CommandInput, label = 'arg.formula', names?: ReadonlySet<string>, completionNames = names) {
  if (names) input.suggest(names, 'formula')
  return compileInspected(readFormulaText(input, label, completionNames), names)
}

export function readInlineFormula(input: CommandInput, start: number, end: number, label: string, names: ReadonlySet<string>) {
  input.argument(label, start, end)
  const raw = input.source.slice(start, end)
  const value = raw.trim()
  const from = start + raw.length - raw.trimStart().length
  const to = from + value.length
  const offsets = Array.from({ length: value.length + 1 }, (_, i) => from + i)
  if (end === input.source.length) {
    const fragment = /[A-Za-z_]\w*(?:\.\w*)*$/.exec(value)
    const members = [
      ...(names.has('time') ? ['time.ms', 'time.s', 'time.deltaTicks'] : []),
      ...(names.has('sample') ? ['sample.index', 'sample.ordinal', 'sample.u', 'sample.count',
        ...(label === 'where' ? ['sample.pos', 'sample.pos.x', 'sample.pos.y', 'sample.pos.z'] : [])] : []),
      ...(names.has('particle') ? ['particle.ageTicks', 'particle.lifeTicks', 'particle.progress',
        'particle.scale', 'particle.glow', 'particle.light'] : []),
      ...(names.has('path') ? ['path.u'] : []),
      ...formulaMathMembers().map(name => 'math.' + name),
    ]
    input.suggest([...Object.keys(functions), ...(names.has('rand01') ? ['rand01'] : []), ...members, ...Object.keys(constants), ...names],
      'formula', undefined, fragment ? from + fragment.index : to)
  }
  return compileInspected(inspectFormula(input, label, { value, rawValue: value, from, to, offsets }, names, true, []), names,
    input.hintContext === 'compose' || input.hintContext === 'phased', input.hintContext === 'compose')
}

function compileInspected({ value, offsets, from, tokens, inspection }: ReturnType<typeof inspectFormula>,
  names?: ReadonlySet<string>, compose = false, composeRandom = false) {
  const evaluate = compileFormula(value, names, index => offsets[index] ?? from, tokens, compose, composeRandom)
  evaluate.offset = from
  inspection.evaluate = evaluate
  return evaluate
}

export const assignmentStart = /^\{(?=\s|$|[A-Za-z_][\w.]*\s*=(?!=))/
const assignmentComment = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/y
const assignmentDelimiters = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[{};]/g

export function readAssignmentBlock(input: CommandInput, label: string, targets: Iterable<string>,
  names: ReadonlySet<string>, assign: (target: string, formula: Formula, offset: number) => void) {
  input.suggest(['{'])
  const rest = input.source.slice(input.skip())
  if (!assignmentStart.test(rest) && !/^\{[A-Za-z_][\w.]*$/.test(rest)) return false
  symbol('{')
  trivia()
  while (true) {
    const from = input.cursor
    const target = /^[A-Za-z_][\w.]*/.exec(input.source.slice(from))?.[0] ?? ''
    input.cursor += target.length
    input.last = from
    input.argument('arg.output', from, input.cursor)
    input.mark(from, input.cursor, 'variable')
    input.suggest(targets, 'value', undefined, from)
    if (!target) input.want(label)
    trivia()
    if (!symbol('=')) input.want('=')

    const start = input.skip()
    let end = input.source.length
    let depth = 0
    for (const match of input.source.slice(start).matchAll(assignmentDelimiters)) {
      const token = match[0]
      if (depth === 0 && (token === '}' || token === ';')) {
        end = start + match.index
        break
      }
      if (token === '{') depth++
      if (token === '}') depth--
    }
    input.cursor = end
    input.last = start
    input.argument(target, start, end)
    const rawValue = input.source.slice(start, end).trimEnd()
    if (input.done) {
      const fragment = /[A-Za-z_]\w*$/.exec(input.source.slice(start, end))
      input.suggest([...Object.keys(functions), ...Object.keys(constants), ...names], 'formula', undefined,
        fragment ? start + fragment.index : input.cursor)
    }
    if (!rawValue) {
      if (input.done) input.expectMore('arg.formula')
      input.fail('issue.formulaLength', {}, start)
    }
    const value = substitute(rawValue, input.substitutions)
    const offsets = Array.from({ length: rawValue.length + 1 }, (_, i) => start + i)
    const argument = { value, rawValue, offsets, from: start, to: start + rawValue.length }
    assign(target, compileInspected(inspectFormula(input, target, argument, names, true)), from)
    if (symbol('}')) return true
    const separator = input.cursor
    if (!symbol(';')) input.want('; or }')
    trivia()
    if (symbol('}')) {
      input.blockBreaks.push({ from: separator, to: separator + 1, text: '' })
      return true
    }
  }

  function symbol(char: string) {
    if (input.source[input.cursor] !== char) return false
    const from = input.cursor++
    input.mark(from, input.cursor, 'operator')
    return true
  }

  function trivia() {
    while (true) {
      const from = input.skip()
      assignmentComment.lastIndex = from
      if (!assignmentComment.test(input.source)) return
      input.cursor = assignmentComment.lastIndex
      input.mark(from, input.cursor, 'string')
    }
  }
}

export function formulaInputs(source: string, assigned: readonly string[] = []) {
  const tokens = formulaTokens(source).filter(({ text }) => !text.startsWith('//') && !text.startsWith('/*'))
  return inputNames(tokens, assigned)
}

function inputNames(tokens: FormulaToken[], assigned: readonly string[] = []) {
  const names = new Set<string>()
  for (let i = 0; i < tokens.length; i++) {
    const root = tokens[i].text
    const next = tokens[i + 1]?.text
    if (!identifier.test(root) || tokens[i - 1]?.text === '.' || next === '(' ||
      (root === 'else' && next === '->') || Object.hasOwn(constants, root)) continue
    if (root === 'math' && next === '.' &&
      (Object.hasOwn(mathConstants, tokens[i + 2]?.text) ||
        commandMathCalls.has(tokens[i + 2]?.text) && tokens[i + 3]?.text === '(')) continue
    let name = root
    while (tokens[i + 1]?.text === '.' && identifier.test(tokens[i + 2]?.text ?? '') && tokens[i + 3]?.text !== '(') {
      name += '.' + tokens[i + 2].text
      i += 2
    }
    if (!assigned.includes(root) && !assigned.includes(name)) names.add(name)
  }
  return [...names]
}

export function compileFormula(source: string, names?: ReadonlySet<string>, mapOffset = (index: number) => index,
  tokens = formulaTokens(source), compose = false, composeRandom = false): Formula {
  const stream = tokens.filter(({ text }) => !text.startsWith('//') && !text.startsWith('/*'))
  let cursor = 0
  const peek = () => stream[cursor]?.text
  const fail = (token = stream[cursor]): never => {
    throw new CommandIssue('issue.formula', mapOffset(token?.from ?? source.length), { token: token?.text ?? '…' })
  }
  const take = (word: string) => peek() === word && Boolean(++cursor)
  const expect = (word: string) => { if (!take(word)) fail() }

  function primary(): FormulaNode {
    const token = stream[cursor++]
    if (!token) fail()
    const { text } = token
    if (numberToken.test(text)) {
      return { kind: 'literal', value: Number(text) }
    }
    if (text.startsWith('"')) {
      let value: string
      try { value = JSON.parse(text) } catch { return fail(token) }
      return { kind: 'literal', value }
    }
    if (text === 'when' && take('(')) {
      const subject = expression()
      expect(')')
      expect('{')
      const choices: { label: FormulaNode; result: FormulaNode }[] = []
      while (!take('else')) {
        const label = expression()
        expect('->')
        choices.push({ label, result: expression() })
        if (peek() !== 'else') expect(';')
      }
      expect('->')
      const otherwise = expression()
      expect('}')
      return { kind: 'when', subject, choices, otherwise }
    }
    if (text === '(') {
      const value = expression()
      expect(')')
      return value
    }
    if (text === '[') {
      const items: FormulaNode[] = []
      if (peek() !== ']') {
        do items.push(expression())
        while (take(','))
      }
      expect(']')
      return { kind: 'vector', items }
    }
    if (text === '+' || text === '-' || text === '!') {
      return { kind: 'unary', operator: text, operand: expression(7) }
    }
    if (!identifier.test(text) || compose && composeInternalName(text)) fail(token)
    if (text === 'math' && peek() === '.') {
      const member = stream[cursor + 1]?.text
      if (Object.hasOwn(mathConstants, member) && stream[cursor + 2]?.text !== '(') {
        cursor += 2
        return { kind: 'literal', value: mathConstants[member] }
      }
      if (commandMathCalls.has(member) && stream[cursor + 2]?.text === '(') {
        cursor += 3
        return call(functions[member], stream[cursor - 2])
      }
    }
    if (take('(')) {
      if (text === 'rand01' && names?.has('rand01')) {
        const channel = stream[cursor++]
        const value = Number(channel?.text)
        if (!channel || !/^\d+$/.test(channel.text) || value > 2147483647) fail(channel)
        expect(')')
        return { kind: 'rand01', channel: value }
      }
      if (!Object.hasOwn(functions, text)) fail(token)
      return call(functions[text], token)
    }
    if (Object.hasOwn(constants, text)) {
      return { kind: 'literal', value: constants[text] }
    }
    if (names && !names.has(text)) fail(token)
    return { kind: 'variable', name: text }
  }

  function call(implementation: (...args: never[]) => Value, name: FormulaToken): FormulaNode {
    const argumentsList: FormulaNode[] = []
    if (peek() !== ')') {
      do argumentsList.push(expression())
      while (take(','))
    }
    if (callArity.get(implementation)?.includes(argumentsList.length) === false) fail()
    if (callArity.has(implementation) && invalidLibraryArguments(implementation as FormulaCall, argumentsList)) {
      throw new CommandIssue('issue.formulaArguments', mapOffset(name.from), { name: name.text })
    }
    expect(')')
    return { kind: 'call', fn: implementation as FormulaCall, args: argumentsList }
  }

  function expression(min = 0): FormulaNode {
    const start = cursor
    let left = primary()
    const root = cursor === start + 1 && identifier.test(stream[start]?.text) ? stream[start].text : undefined
    let members: string[] | undefined = root === undefined ? undefined : []
    while (take('.')) {
      const member = stream[cursor++]
      if (!member || !identifier.test(member.text) || ['constructor', 'prototype', '__proto__'].includes(member.text)) fail(member)
      const base = left
      if (take('(')) {
        members = undefined
        const args: FormulaNode[] = []
        if (peek() !== ')') {
          do args.push(expression())
          while (take(','))
        }
        if (['length', 'len'].includes(member.text) && args.length) fail()
        expect(')')
        const name = ({ len: 'length' } as Record<string, string>)[member.text] ?? member.text
        if (!formulaMethods.includes(member.text)) fail(member)
        if (['rotateX', 'rotateY', 'rotateZ'].includes(name) && args.length !== 1) fail(member)
        left = { kind: 'call', fn: functions[name] as FormulaCall, args: [base, ...args] }
        continue
      }
      members = members && [...members, member.text]
      const qualified = members && root !== undefined ?
        { root, members, path: compose ? [root, ...members].join('.') : undefined } : undefined
      left = { kind: 'member', base, name: member.text, qualified }
    }
    while (take('[')) {
      const index = expression()
      expect(']')
      left = { kind: 'index', base: left, index }
    }
    let operator = peek() as BinaryOperator
    while (Object.hasOwn(operators, operator) && operators[operator][0] >= min) {
      cursor++
      const [priority] = operators[operator]
      const right = expression(priority + Number(priority !== 7))
      const step = { operator, right }
      // Store the left-hand chain in evaluation order to keep the AST shallow for long sums.
      if (left.kind === 'binary') left.steps.push(step)
      else left = { kind: 'binary', left, steps: [step] }
      operator = peek() as BinaryOperator
    }
    if (min === 0 && take('?')) {
      const whenTrue = expression()
      expect(':')
      left = { kind: 'conditional', condition: left, whenTrue, whenFalse: expression() }
    }
    return left
  }

  const node = expression()
  if (cursor !== stream.length) fail()
  // Block lowering binds slots before playback. The editor can still evaluate its standalone AST.
  let ordinary: Formula | undefined
  const evaluate: Formula = compose ? vars => (ordinary ??= compileFormulaNode(node))(vars) : compileFormulaNode(node)
  formulaTrees.set(evaluate, node)
  evaluate.inputs = inputNames(stream)
  if (composeRandom) {
    const random = stream.find((token, i) => ['random', 'rand', 'rand01'].includes(token.text) && stream[i + 1]?.text === '(')
    if (random) evaluate.randomCall = random.text
  }
  if (names?.has('rand01') && stream.some((token, i) => token.text === 'rand01' && stream[i + 1]?.text === '(')) {
    evaluate.inputs = [...new Set([...evaluate.inputs, 'sample.ordinal'])]
  }
  if (stream.some((token, i) => stream[i + 1]?.text === '(' &&
    (token.text === 'random' || composeRandom && token.text === 'rand' && stream[i + 2]?.text === ')'))) evaluate.usesRandom = true
  return evaluate
}

function memberValue(value: Value | undefined, member: string): Value | undefined {
  return Array.isArray(value) ? value[formulaComponents[member]]
    : typeof value === 'object' && Object.hasOwn(value, member) ? value[member] : undefined
}

function builtinMember(vars: Variables, { root, members }: QualifiedMember) {
  let value = vars[builtinRoots]?.[root] as Value | undefined
  for (const member of members) value = memberValue(value, member)
  return value
}

function sampleRandom(vars: Variables, channel: number) {
  return channelRandom(sampleOrdinal(vars), channel)
}

function sampleOrdinal(vars: Variables) {
  const sample = vars[builtinRoots]?.sample ?? vars.sample
  return memberValue(sample, 'ordinal') ?? vars.i
}

function channelRandom(ordinal: Value, channel: number) {
  const hash = Math.sin((Number(ordinal) + 1) * 12.9898 + (channel + 1) * 78.233) * 43758.5453
  return hash - Math.floor(hash)
}

const unaryMinus: NumericOperation = (a, b) => a - b
const unaryPlus: NumericOperation = (_a, b) => b

function numericUnary(value: Value, subtract: boolean) {
  return combine(0, value, subtract ? unaryMinus : unaryPlus)
}

function binary(a: Value, b: Value, operator: BinaryOperator) {
  if (typeof a === 'string' || typeof b === 'string') {
    if (operator === '==') return a === b
    if (operator === '!=') return a !== b
    return NaN
  }
  return combine(a, b, operators[operator][1]!)
}

function matches(value: Value, label: Value) {
  return typeof label === 'number' && typeof value === 'number' ? Math.abs(label - value) <= 1e-6 : label === value
}

let canGenerateFormula = true

type Slot = { index: number; numeric: boolean; read: Formula; direct?: string; member?: QualifiedMember }
type SlotIndex = Pick<Slot, 'index' | 'numeric'>
type OtherValue = Exclude<Value, number> | typeof undefinedSlot | undefined
type SlotEvaluator = (vars: Variables, numbers: Float64Array, others: OtherValue[]) => Value
type FormulaSlots = { layout: FormulaSlotLayout; numbers: Float64Array; others: OtherValue[] }
const undefinedSlot = Symbol('undefinedFormulaInput')

function readSlot(numbers: Float64Array, others: OtherValue[], index: number): Value {
  const value = others[index]
  return (value === undefinedSlot ? undefined : value ?? numbers[index]) as Value
}

function writeSlot(frame: FormulaSlots, { index, numeric }: Slot, value: Value) {
  if (numeric || typeof value === 'number') {
    frame.numbers[index] = typeof value === 'number' ? value : NaN
    if (!numeric) frame.others[index] = undefined
  } else frame.others[index] = value === undefined ? undefinedSlot : value
}

/** Bind all variable references before allocating the fixed-width frame for a command. */
export class FormulaSlotLayout {
  private readonly slots = new Map<string, Slot>()
  private readonly writes = new Map<string, Slot[]>()
  private readonly compiled = new WeakMap<Formula, Formula>()
  private readonly readers = new WeakMap<Formula, Set<Slot>>()
  private readonly numeric: ReadonlySet<string>

  constructor(numeric: ReadonlySet<string> = new Set()) {
    this.numeric = numeric
  }

  bind(formula: Formula): Formula {
    const previous = this.compiled.get(formula)
    if (previous) return previous
    const node = formulaTrees.get(formula)
    if (!node || !canGenerateFormula) return formula
    const used = new Set<Slot>()
    const compiled = compileFormulaNode(node, reference => {
      const slot = this.reference(reference)
      if (slot) used.add(slot)
      return slot
    })
    if (!compiled) return formula
    const evaluate: Formula = vars => {
      const frame = vars[formulaSlots]
      return frame?.layout === this ? compiled(vars, frame.numbers, frame.others) : formula(vars)
    }
    evaluate.offset = formula.offset
    evaluate.inputs = formula.inputs
    evaluate.usesRandom = formula.usesRandom
    this.compiled.set(formula, evaluate)
    this.readers.set(evaluate, used)
    return evaluate
  }

  bindVectorOutput(formula: Formula, output: [number, number, number]): Formula | undefined {
    const node = formulaTrees.get(formula)
    if (!node || !canGenerateFormula) return
    const compiled = compileFormulaNode(node, reference => this.reference(reference), output)
    if (!compiled) return
    const evaluate: Formula = vars => {
      const frame = vars[formulaSlots]
      return frame?.layout === this ? compiled(vars, frame.numbers, frame.others) : formula(vars)
    }
    evaluate.offset = formula.offset
    return evaluate
  }

  frame(): FormulaSlots {
    return { layout: this, numbers: new Float64Array(this.slots.size), others: Array<OtherValue>(this.slots.size).fill(undefined) }
  }

  attach(vars: Variables, frame = this.frame(), load = true) {
    vars[formulaSlots] = frame
    if (load) for (const slot of this.slots.values()) writeSlot(frame, slot, slot.read(vars))
    else {
      frame.numbers.fill(NaN)
      frame.others.fill(undefined)
    }
    return vars
  }

  loader(formulas: readonly Formula[]) {
    const readers = new Set<Slot>()
    for (const formula of formulas) for (const slot of this.readers.get(formula) ?? []) readers.add(slot)
    const slots = [...readers]
    return (vars: Variables, frame: FormulaSlots) => {
      vars[formulaSlots] = frame
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i]
        writeSlot(frame, slot, slot.read(vars))
      }
    }
  }

  copy(source: Variables, target: Variables, frame: FormulaSlots) {
    const before = source[formulaSlots]!
    frame.numbers.set(before.numbers)
    for (let i = 0; i < before.others.length; i++) frame.others[i] = before.others[i]
    target[formulaSlots] = frame
    return target
  }

  refresh(vars: Variables, name: string) {
    const refs = this.writes.get(name)
    if (refs) for (const slot of refs) writeSlot(vars[formulaSlots]!, slot, slot.read(vars))
  }

  writer(name: string, { kind = 'plain', fromInput = false, keepRecord = false }:
    { kind?: 'plain' | 'local' | 'builtin'; fromInput?: boolean; keepRecord?: boolean } = {}) {
    const refs = this.writes.get(name)
    // A bare local with no qualified readers lives entirely in the frame.
    if (canGenerateFormula && !keepRecord && kind !== 'builtin' && !builtinNamespaces.has(name)) {
      if (!refs) return () => {}
      const [slot] = refs
      if (refs.length === 1 && slot.direct === name) {
        if (slot.numeric) return (vars: Variables, value: Value) => {
          vars[formulaSlots]!.numbers[slot.index] = typeof value === 'number' ? value : NaN
        }
        return (vars: Variables, value: Value) => writeSlot(vars[formulaSlots]!, slot, value)
      }
    }
    const write = kind === 'local' ? assignFormulaVariable : kind === 'builtin' ? assignFormulaBuiltin :
      (vars: Variables, name: string, value: Value) => { vars[name] = value }
    const updates = refs?.map(slot => {
      if (slot.direct === name && kind !== 'builtin' || fromInput && slot.member?.path === name) {
        return (frame: FormulaSlots, _vars: Variables, value: Value) => writeSlot(frame, slot, value)
      }
      if (fromInput && slot.numeric && slot.member?.root === name && slot.member.members.length === 1) {
        const member = slot.member.members[0]
        return (frame: FormulaSlots, _vars: Variables, value: Value) => {
          frame.numbers[slot.index] = (value as Variables)[member] as number ?? NaN
        }
      }
      return (frame: FormulaSlots, vars: Variables) => writeSlot(frame, slot, slot.read(vars))
    })
    const slotOnly = canGenerateFormula && fromInput && !keepRecord && kind === 'plain' && refs?.every(slot =>
      slot.direct === name || slot.numeric && slot.member?.root === name && slot.member.members.length === 1)
    return (vars: Variables, value: Value) => {
      if (!slotOnly) write(vars, name, value)
      if (updates) {
        const frame = vars[formulaSlots]!
        for (const update of updates) update(frame, vars, value)
      }
    }
  }

  private reference(node: Reference): Slot | undefined {
    if (node.kind === 'member' && !node.qualified) return
    const path = node.kind === 'member' ? [node.qualified!.root, ...node.qualified!.members].join('.') : undefined
    const name = node.kind === 'variable' ? node.name : path ?? 'rand01()'
    const key = node.kind === 'member' && node.qualified!.path === undefined ? ':' + name : name
    const existing = this.slots.get(key)
    if (existing) return existing
    const slot: Slot = { index: this.slots.size, numeric: this.numeric.has(name),
      read: node.kind === 'rand01' ? sampleOrdinal : node.kind === 'variable' ?
        vars => Object.hasOwn(vars, name) ? vars[name] : NaN : vars => interpretFormula(node, vars),
      direct: node.kind === 'variable' ? name : undefined, member: node.kind === 'member' ? node.qualified : undefined }
    this.slots.set(key, slot)
    const watched = node.kind === 'variable' ? [name] : node.kind === 'rand01' ? ['i', 'sample'] :
      [node.qualified!.root, ...(node.qualified!.path ? node.qualified!.members.map((_, i) =>
        [node.qualified!.root, ...node.qualified!.members.slice(0, i + 1)].join('.')) : [])]
    for (const name of watched) {
      const refs = this.writes.get(name)
      if (refs) refs.push(slot)
      else this.writes.set(name, [slot])
    }
    return slot
  }
}

export function formulaReturnsNumber(formula: Formula, numeric: ReadonlySet<string>): boolean {
  const tree = formulaTrees.get(formula)
  return tree !== undefined && nodeReturnsNumber(tree, numeric)
}

/** Only a proven interval can be counted without running the particle simulation. */
export function selectedInterval(formula: Formula | undefined, size: number): [number, number] | undefined {
  if (!formula) return [0, size]
  const tree = formulaTrees.get(formula)
  return tree && interval(tree)

  function interval(node: FormulaNode): [number, number] | undefined {
    if (node.kind === 'literal' && typeof node.value === 'boolean') return [0, node.value ? size : 0]
    if (node.kind !== 'binary') return
    const first = node.steps[0]
    const left = first.operator === '&&' ? interval(node.left) : comparison(node.left, first)
    if (!left) return
    for (const step of node.steps.slice(first.operator === '&&' ? 0 : 1)) {
      if (step.operator !== '&&') return
      const right = interval(step.right)
      if (!right) return
      left[0] = Math.max(left[0], right[0])
      left[1] = Math.min(left[1], right[1])
    }
    return left
  }

  function comparison(left: FormulaNode, { operator, right }: BinaryStep): [number, number] | undefined {
    if (left.kind !== 'variable' || left.name !== 'i') return
    const value = right.kind === 'unary' && right.operator === '-' && right.operand.kind === 'literal' &&
      typeof right.operand.value === 'number' ? -right.operand.value : right.kind === 'literal' ? right.value : undefined
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) return
    switch (operator) {
      case '<': return [0, Math.min(value, size)]
      case '<=': return [0, Math.min(value + 1, size)]
      case '>': return [Math.max(0, value + 1), size]
      case '>=': return [Math.max(0, value), size]
      case '==': return [Math.max(0, value), Math.min(size, value + 1)]
    }
  }
}

export function readsOwnOutput(formula: Formula, field: string) {
  const node = formulaTrees.get(formula)
  if (node?.kind === 'variable') return node.name === field
  return node?.kind === 'member' && node.base.kind === 'variable' && node.base.name + '.' + node.name === field
}

/** An RGB expression never writes alpha. A four-channel constructor can have a constant alpha even for moving colors. */
/** Match the literal checks in RecipeExpressions before a particle color reaches evaluation. */
export function validateParticleColor(formula: Formula) {
  const node = formulaTrees.get(formula)
  if (!node) return
  const invalid = () => { throw new CommandIssue('issue.particleColor', formula.offset ?? 0) }
  if (node.kind === 'literal' || node.kind === 'vector') invalid()
  if (node.kind !== 'call') return
  if (node.fn === functions.vec2) invalid()
  const width = node.fn === functions.vec4 || node.fn === functions.color ? 4
    : node.fn === functions.vec3 || node.fn === functions.rgb ? 3 : undefined
  if (width && (node.args.length !== width ||
    node.args.some(arg => arg.kind === 'literal' && typeof arg.value === 'number' && (arg.value < 0 || arg.value > 1)))) {
    invalid()
  }
}

export function writesAlpha(formula: Formula) {
  const node = formulaTrees.get(formula)
  return node?.kind === 'call' && node.fn === functions.color || formulaVectorWidth(formula) === 4
}

export function formulaAlpha(formula: Formula): number | undefined {
  const node = formulaTrees.get(formula)
  if (!node) return
  if (node.kind === 'call' && node.fn === functions.color && node.args.length === 3) return 1
  const alpha = node.kind === 'call' && (node.fn === functions.color || node.fn === functions.vec4)
    ? node.args[3] : node.kind === 'vector' ? node.items[3] : undefined
  if (alpha?.kind === 'literal' && typeof alpha.value === 'number') return alpha.value
  if (formulaVectorWidth(formula) === 3) return 1
}

export function formulaVectorWidth(formula: Formula) {
  const node = formulaTrees.get(formula)
  const width = node?.kind === 'vector' ? node.items.length : node && knownArgumentShape(node)
  return typeof width === 'number' && width >= 2 && width <= 4 ? width : undefined
}

function nodeReturnsNumber(tree: FormulaNode, numeric: ReadonlySet<string>): boolean {
  return isNumber(tree)

  function isNumber(node: FormulaNode): boolean {
    switch (node.kind) {
      case 'literal': return typeof node.value === 'number'
      case 'variable': return numeric.has(node.name)
      case 'rand01': return true
      case 'call': return numericCalls.has(node.fn as (...args: never[]) => Value) ||
        (scalarOrVectorCall(node.fn) && node.args.every(isNumber))
      case 'member': return Boolean(node.qualified && numeric.has([node.qualified.root, ...node.qualified.members].join('.')))
      case 'unary': return node.operator !== '!' && isNumber(node.operand)
      case 'binary': return isNumber(node.left) && node.steps.every(({ operator, right }) =>
        (operators[operator][0] >= 5 || operator === '&&' || operator === '||') && isNumber(right))
      case 'conditional': return isNumber(node.whenTrue) && isNumber(node.whenFalse)
      case 'when': return isNumber(node.otherwise) && node.choices.every(choice => isNumber(choice.result))
      default: return false
    }
  }
}

export function formulaReturnsBoolean(formula: Formula, booleans: ReadonlySet<string>, numeric: ReadonlySet<string>): boolean {
  const tree = formulaTrees.get(formula)
  return tree !== undefined && isBoolean(tree)

  function isBoolean(node: FormulaNode): boolean {
    switch (node.kind) {
      case 'literal': return typeof node.value === 'boolean'
      case 'variable': return booleans.has(node.name)
      case 'unary': return node.operator === '!'
      case 'binary': {
        let scalar = nodeReturnsNumber(node.left, numeric) || isBoolean(node.left)
        let boolean = isBoolean(node.left)
        for (const { operator, right } of node.steps) {
          const precedence = operators[operator][0]
          const rightBoolean = isBoolean(right)
          if (precedence <= 2) boolean &&= rightBoolean
          else boolean = precedence <= 4 && scalar && (rightBoolean || nodeReturnsNumber(right, numeric))
          scalar &&= rightBoolean || nodeReturnsNumber(right, numeric)
        }
        return boolean
      }
      case 'conditional': return isBoolean(node.whenTrue) && isBoolean(node.whenFalse)
      case 'when': return isBoolean(node.otherwise) && node.choices.every(choice => isBoolean(choice.result))
      default: return false
    }
  }
}

/** Compile a closed formula for a caller that supplies all of its inputs as numbers. */
export function compileNumericSlots(formula: Formula, inputs: ReadonlyMap<string, number>) {
  const node = formulaTrees.get(formula)
  if (!node || formula.usesRandom || !canGenerateFormula) return
  const reads = new Set<number>()
  let closed = true
  const evaluate = compileFormulaNode(node, node => {
    const name = node.kind === 'variable' ? node.name : node.kind === 'member' && node.qualified ?
      [node.qualified.root, ...node.qualified.members].join('.') : undefined
    const index = name === undefined ? undefined : inputs.get(name)
    if (index === undefined) {
      // Computed receivers like vec3(...).x still evaluate their children. A named input must be bound.
      if (node.kind !== 'member' || node.qualified) closed = false
      return
    }
    reads.add(index)
    return { index, numeric: true }
  })
  if (closed && evaluate) return { reads, evaluate: (numbers: Float64Array) => evaluate(emptyScope, numbers, emptyValues) }
}

export type NumericFormulaStep = {
  formula: Formula
  inputs: ReadonlyMap<string, number>
  vectors: ReadonlyMap<string, number[]>
  booleans: ReadonlySet<string>
  targets: string[]
  output?: 'scalar' | 'vector'
}

/** The caller supplies generated local and output slot names, never formula text. */
export function compileNumericFormulaSteps(steps: readonly NumericFormulaStep[], setup: string, finish: string,
  parameters?: readonly number[], copySamples?: {
    parameters: Float64Array; ordinals: Uint32Array; indices: Uint32Array; counts: Uint32Array
  }) {
  if (!canGenerateFormula) return
  const captures: { bindings: (FormulaCall | QualifiedMember)[]; literals: (boolean | number | string)[] }[] = []
  const fragments: string[] = []
  const declarations: string[] = []
  for (const [stepIndex, { formula, inputs, vectors, booleans, targets, output }] of steps.entries()) {
    const tree = formulaTrees.get(formula)
    if (!tree || formula.usesRandom) return
    let closed = true
    compileFormulaNode(tree, reference => {
      const name = reference.kind === 'variable' ? reference.name : reference.kind === 'member' && reference.qualified ?
        [reference.qualified.root, ...reference.qualified.members].join('.') : undefined
      const index = name === undefined ? undefined : inputs.get(name)
      if (index === undefined) {
        if (reference.kind !== 'member' || reference.qualified) closed = false
        return
      }
      return { index, numeric: !booleans.has(name!) }
    }, undefined, {
      targets, vectors, output, offset: formula.offset ?? 0,
      accept(source, bindings, literals) {
        const index = captures.push({ bindings, literals }) - 1
        for (const [slot] of bindings.entries()) {
          declarations.push(`const b${index}_${slot} = captures[${index}].bindings[${slot}];`)
        }
        fragments.push(`{const literals = captures[${index}].literals;\n${source.replace(/\bbindings\[(\d+)\]/g, `b${index}_$1`)}\n}`)
      },
    })
    if (!closed || fragments.length !== stepIndex + 1) return
  }
  try {
    const factory = new Function('captures', 'memberValue', 'numericUnary', 'binary', 'matches', 'issue', 'parameters', 'copySamples',
      `"use strict";\n${declarations.join('\n')}\nreturn (flat, time, output, offset, cached) => {
        ${setup}\n${fragments.join('\n')}\n${finish}
      };`)
    return factory(captures, memberValue, numericUnary, binary, matches, (offset: number) =>
      new CommandIssue('issue.formulaResult', offset, { label: 'arg.scalar' }), parameters, copySamples) as
      (flat: number, time: number, output: Float64Array | Float32Array, offset: number, cached?: Float64Array) => void
  } catch (error) {
    if (!(error instanceof EvalError)) throw error
    canGenerateFormula = false
  }
}

type FormulaCapture = {
  targets: string[]; vectors: ReadonlyMap<string, number[]>; output?: 'scalar' | 'vector'; offset: number
  accept(source: string, bindings: (FormulaCall | QualifiedMember)[], literals: (boolean | number | string)[]): void
}

const emptyScope: Variables = {}
const emptyValues: OtherValue[] = []
const templateLimit = 512
type FormulaKernel = (vars: Variables, numbers: Float64Array | undefined, others: OtherValue[] | undefined,
  bindings: (FormulaCall | QualifiedMember)[], literals: (boolean | number | string)[], output: number[] | undefined) => Value
const formulaTemplates = new Map<string, FormulaKernel>()

function compileFormulaNode(node: FormulaNode): Formula
function compileFormulaNode(node: FormulaNode, resolve: (node: Reference) => SlotIndex | undefined,
  output?: [number, number, number], capture?: FormulaCapture): SlotEvaluator | undefined
function compileFormulaNode(node: FormulaNode, resolve?: (node: Reference) => SlotIndex | undefined,
  output?: [number, number, number], capture?: FormulaCapture): Formula | SlotEvaluator | undefined {
  if (output && node.kind === 'literal') return
  if (!capture && node.kind === 'literal') return () => node.value
  if (node.kind === 'variable' && !resolve) return (vars: Variables) => Object.hasOwn(vars, node.name) ? vars[node.name] : NaN
  if (!canGenerateFormula) return resolve ? undefined : (vars: Variables) => interpretFormula(node, vars)

  const lines: string[] = []
  const bindings: (FormulaCall | QualifiedMember)[] = []
  const literals: (boolean | number | string)[] = []
  const numeric = new Set<string>()
  const dynamicVectors = new WeakSet<FormulaNode>()
  let nextLocal = 0
  const local = () => 'r' + nextLocal++
  const save = (expr: string, number = false) => {
    const id = local()
    lines.push(`const ${id} = ${expr};`)
    if (number) numeric.add(id)
    return id
  }
  const bind = (value: FormulaCall | QualifiedMember) => `bindings[${bindings.push(value) - 1}]`

  const norm = (parts: string[]) => save(`Math.sqrt(${parts.map(x => `${x} * ${x}`).join(' + ')})`, true)

  function bezierWeights(t: string, count: number) {
    const u = save(`1 - ${t}`, true)
    return (count === 3 ? [`${u} * ${u}`, `2 * ${u} * ${t}`, `${t} * ${t}`] :
      [`${u} * ${u} * ${u}`, `3 * ${u} * ${u} * ${t}`, `3 * ${u} * ${t} * ${t}`, `${t} * ${t} * ${t}`])
      .map(weight => save(weight, true))
  }

  const bezierSum = (points: string[], weights: string[]) =>
    save(points.map((point, i) => `${weights[i]} * ${point}`).join(' + '), true)

  // Append statements in evaluation order and return a reference to their result.
  // Only emit compiler syntax, allowlisted operators, and encoded literals. Bind callable values separately.
  function emit(node: FormulaNode): string {
    if (resolve) {
      const components = emitVector(node)
      if (components) return save(`[${components.join(', ')}]`)
    }
    return emitValue(node)
  }

  // Keep temporary vector components in Number locals until a result actually escapes.
  // Fall back to the ordinary value evaluator for dynamic shapes and coercions.
  function emitVector(node: FormulaNode): string[] | undefined {
    if (dynamicVectors.has(node)) return
    const start = lines.length
    const parts = components(node)
    if (!parts) {
      lines.length = start
      dynamicVectors.add(node)
    }
    return parts
  }

  function components(node: FormulaNode): string[] | undefined {
    if (capture && node.kind === 'variable') {
      const components = capture.vectors.get(node.name)?.map(slot => `v${slot}`)
      if (components) for (const value of components) numeric.add(value)
      return components
    }
    if (node.kind === 'conditional') {
      const condition = emit(node.condition)
      const declaration = lines.length
      lines.push('', `if (${condition}) {`)
      const whenTrue = emitVector(node.whenTrue)
      if (!whenTrue?.length) return
      const result = whenTrue.map(local)
      lines[declaration] = `let ${result.join(', ')};`
      result.forEach((id, axis) => lines.push(`${id} = ${whenTrue[axis]};`))
      lines.push('} else {')
      const whenFalse = emitVector(node.whenFalse)
      if (whenFalse?.length !== result.length) return
      result.forEach((id, axis) => lines.push(`${id} = ${whenFalse[axis]};`))
      lines.push('}')
      result.forEach(id => numeric.add(id))
      return result
    }
    if (node.kind === 'vector') return node.items.map(item => save(`Number(${emit(item)})`, true))
    if (node.kind === 'call') {
      if (node.fn === functions.hsv) {
        const [h, s, v] = node.args.map(emit)
        if (![h, s, v].every(arg => numeric.has(arg))) return
        const value = save(`Math.min(Math.max(${v}, 0), 1)`, true)
        const chroma = save(`${value} * Math.min(Math.max(${s}, 0), 1)`, true)
        const hue = save(`(${h} - Math.floor(${h})) * 6`, true)
        const channel = bind(hsvChannel as FormulaCall)
        return [5, 3, 1].map(offset => save(`${channel}(${hue}, ${chroma}, ${value}, ${offset})`, true))
      }
      if (node.fn === functions.bezier) {
        const points = node.args.slice(0, -1).map(emitVector)
        const first = points[0]
        if (!first || first.length < 2 || first.length > 4 || !points.every(p => p?.length === first.length)) return
        const t = emit(node.args.at(-1)!)
        if (!numeric.has(t)) return
        const weights = bezierWeights(t, points.length)
        return first.map((_, axis) => bezierSum(points.map(point => point![axis]), weights))
      }
      if (node.fn === functions.polar || node.fn === functions.spherical) {
        const args = node.args.map(emit)
        if (!args.every(arg => numeric.has(arg))) return
        const [r, theta, elevation] = args
        const spherical = node.fn === functions.spherical
        const radial = spherical ? save(`${r} * Math.cos(${elevation})`, true) : r
        const x = save(`${radial} * Math.cos(${theta})`, true)
        const y = spherical ? save(`${r} * Math.sin(${elevation})`, true) : elevation ?? save('0', true)
        return [x, y, save(`${radial} * Math.sin(${theta})`, true)]
      }
      const width = vectorWidths.get(node.fn) ?? 0
      if (width && node.args.length > 0 && node.args.length <= width) {
        const args = node.args.map(emit)
        if (!args.every(arg => numeric.has(arg))) return
        while (args.length < width) args.push(args[0])
        return args
      }
      if (scalarOrVectorCall(node.fn) && node.args.length === 3) {
        const a = emitVector(node.args[0])
        const b = emitVector(node.args[1])
        if (!a || !b || a.length !== b.length) return
        const t = emit(node.args[2])
        if (numeric.has(t)) return a.map((x, i) => save(`${x} + (${b[i]} - ${x}) * ${t}`, true))
      }
      if (node.args.length === 2 && (node.fn === functions.rotateX || node.fn === functions.rotateY || node.fn === functions.rotateZ)) {
        const point = emitVector(node.args[0])
        if (point?.length !== 3) return
        const [x, y, z] = point
        const angle = emit(node.args[1])
        const cosine = save(`Math.cos(${angle})`, true), sine = save(`Math.sin(${angle})`, true)
        if (node.fn === functions.rotateX) {
          return [x, save(`${y} * ${cosine} - ${z} * ${sine}`, true), save(`${y} * ${sine} + ${z} * ${cosine}`, true)]
        }
        if (node.fn === functions.rotateY) {
          return [save(`${x} * ${cosine} + ${z} * ${sine}`, true), y, save(`-${x} * ${sine} + ${z} * ${cosine}`, true)]
        }
        return [save(`${x} * ${cosine} - ${y} * ${sine}`, true), save(`${x} * ${sine} + ${y} * ${cosine}`, true), z]
      }
    }
    if (node.kind === 'binary') {
      const start = emitVector(node.left)
      if (!start) return
      let left = start
      for (const { operator, right } of node.steps) {
        if (operators[operator][0] < 5) return
        const vector = emitVector(right)
        const scalar = vector ? undefined : emit(right)
        if (vector ? vector.length !== left.length : !numeric.has(scalar!)) return
        const native = operator === '^' ? '**' : operator
        left = left.map((value, i) => save(`${value} ${native} ${vector?.[i] ?? scalar}`, true))
      }
      return left
    }
  }

  function emitValue(node: FormulaNode): string {
    if (resolve && (node.kind === 'variable' || node.kind === 'member' || node.kind === 'rand01')) {
      const slot = resolve(node)
      if (slot) {
        const access = capture ? `v${slot.index}` : slot.numeric ? `numbers[${slot.index}]` : `readSlot(numbers, others, ${slot.index})`
        return save(node.kind === 'rand01' ? `channelRandom(${access}, ${node.channel})` : access, slot.numeric || node.kind === 'rand01')
      }
    }
    switch (node.kind) {
      case 'literal': {
        const literal = capture && typeof node.value !== 'string' ?
          Object.is(node.value, -0) ? '(-0)' : `(${String(node.value)})` : `literals[${literals.push(node.value) - 1}]`
        if (typeof node.value === 'number') numeric.add(literal)
        return literal
      }
      case 'variable': {
        const key = JSON.stringify(node.name)
        return save(`hasOwn(vars, ${key}) ? vars[${key}] : NaN`)
      }
      case 'rand01': return save(`sampleRandom(vars, ${node.channel})`)
      case 'call': {
        if (node.fn === functions.length || node.fn === functions.distance) {
          const start = lines.length
          const a = emitVector(node.args[0])
          if (a && a.length >= 2 && a.length <= 4) {
            if (node.fn === functions.length) return norm(a)
            const b = emitVector(node.args[1])
            if (b?.length === a.length) return norm(a.map((x, i) => save(`${x} - ${b[i]}`, true)))
          }
          lines.length = start
        }
        const args = node.args.map(emit)
        const scalarArgs = args.every(arg => numeric.has(arg))
        if (scalarArgs && node.fn === functions.hypot) return norm(args)
        if (scalarArgs && node.fn === functions.bezier) {
          const points = args.slice(0, -1)
          return bezierSum(points, bezierWeights(args.at(-1)!, points.length))
        }
        const scalar = numericCalls.has(node.fn as (...args: never[]) => Value) ||
          (scalarOrVectorCall(node.fn) && scalarArgs)
        const math = capture && mathFunctions.find(name => functions[name] === node.fn)
        return save(`${math ? 'Math.' + math : bind(node.fn)}(${args.join(', ')})`, scalar)
      }
      case 'vector': return save(`[${node.items.map(item => save(`Number(${emit(item)})`)).join(', ')}]`)
      case 'member': {
        const name = JSON.stringify(node.name)
        const qualified = node.qualified
        if (!qualified) {
          const vector = resolve && emitVector(node.base)
          if (vector) return vector[Object.hasOwn(formulaComponents, node.name) ? formulaComponents[node.name] : -1] ?? save('NaN', true)
          return save(`memberValue(${emit(node.base)}, ${name}) ?? NaN`)
        }
        const result = local()
        const path = qualified.path === undefined ? undefined : JSON.stringify(qualified.path)
        lines.push(`let ${result};`)
        if (path !== undefined) lines.push(`if (hasOwn(vars, ${path})) ${result} = vars[${path}]; else`)
        lines.push(`if ((${result} = builtinMember(vars, ${bind(qualified)})) === undefined) {`)
        lines.push(`${result} = memberValue(${emit(node.base)}, ${name}) ?? NaN;`, '}')
        return result
      }
      case 'index': {
        const base = emit(node.base)
        const result = local()
        lines.push(`let ${result} = NaN;`, `if (Array.isArray(${base})) {`)
        lines.push(`${result} = ${base}[Math.trunc(Number(${emit(node.index)}))];`, '}')
        return result
      }
      case 'unary': {
        const operand = emit(node.operand)
        if (node.operator === '!') return save(`!${operand}`)
        const subtract = node.operator === '-'
        if (numeric.has(operand)) return subtract ? save(`0 - ${operand}`, true) : operand
        return save(`typeof ${operand} === 'number' ? ${subtract ? '0 - ' : ''}${operand} : numericUnary(${operand}, ${subtract})`)
      }
      case 'binary': {
        let left = emit(node.left)
        for (const { operator, right } of node.steps) {
          if (operator === '&&' || operator === '||') {
            const result = local()
            lines.push(`let ${result} = ${left};`, `if (${operator === '||' ? '!' : ''}${result}) {`)
            const value = emit(right)
            lines.push(`${result} = ${value};`, '}')
            if (numeric.has(left) && numeric.has(value)) numeric.add(result)
            left = result
            continue
          }
          const value = emit(right)
          const native = operator === '^' ? '**' : operator === '==' || operator === '!=' ? operator + '=' : operator
          const operation = `${left} ${native} ${value}`
          left = numeric.has(left) && numeric.has(value) ? save(operation, operators[operator][0] >= 5) :
            save(`typeof ${left} === 'number' && typeof ${value} === 'number' ? ` +
              `${operation} : binary(${left}, ${value}, ${JSON.stringify(operator)})`)
        }
        return left
      }
      case 'conditional': {
        const condition = emit(node.condition)
        const result = local()
        lines.push(`let ${result};`, `if (${condition}) {`)
        const whenTrue = emit(node.whenTrue)
        lines.push(`${result} = ${whenTrue};`, '} else {')
        const whenFalse = emit(node.whenFalse)
        lines.push(`${result} = ${whenFalse};`, '}')
        if (numeric.has(whenTrue) && numeric.has(whenFalse)) numeric.add(result)
        return result
      }
      case 'when': {
        const subject = emit(node.subject)
        const result = local()
        lines.push(`let ${result};`, `choose${result}: {`)
        for (const choice of node.choices) {
          lines.push(`if (matches(${subject}, ${emit(choice.label)})) {`)
          lines.push(`${result} = ${emit(choice.result)};`, `break choose${result};`, '}')
        }
        lines.push(`${result} = ${emit(node.otherwise)};`, '}')
        return result
      }
    }
  }

  if (capture) {
    if (capture.output === 'vector') {
      const result = emitVector(node)
      if (result?.length !== capture.targets.length) return
      for (const [index, value] of result.entries()) lines.push(`${capture.targets[index]} = ${value};`)
    } else {
      const value = emit(node)
      if (capture.output === 'scalar' && !numeric.has(value)) {
        lines.push(`if (typeof ${value} !== 'number') throw issue(${capture.offset});`)
      }
      lines.push(`${capture.targets[0]} = ${value};`)
    }
    capture.accept(lines.join('\n'), bindings, literals)
    return
  }
  if (output) {
    const result = emitVector(node)
    if (result?.length !== output.length) return
    for (const [index, value] of result.entries()) lines.push(`output[${index}] = ${value};`)
    lines.push('return output;')
  } else lines.push(`return ${emit(node)};`)
  try {
    const source = lines.join('\n')
    let kernel = formulaTemplates.get(source)
    if (!kernel) {
      const factory = new Function('hasOwn', 'memberValue', 'builtinMember', 'sampleRandom', 'numericUnary',
        'binary', 'matches', 'readSlot', 'channelRandom',
        `"use strict"; return (vars, numbers, others, bindings, literals, output) => {\n${source}\n};`)
      kernel = factory(Object.hasOwn, memberValue, builtinMember, sampleRandom, numericUnary, binary, matches, readSlot,
        channelRandom) as FormulaKernel
      if (formulaTemplates.size >= templateLimit) formulaTemplates.delete(formulaTemplates.keys().next().value!)
      formulaTemplates.set(source, kernel)
    }
    const evaluate = kernel
    return (vars: Variables, numbers?: Float64Array, others?: OtherValue[]) => evaluate(vars, numbers, others, bindings, literals, output)
  } catch (error) {
    // Keep the command usable under a Content Security Policy that forbids dynamic compilation.
    if (!(error instanceof EvalError)) throw error
    canGenerateFormula = false
    return resolve ? undefined : (vars: Variables) => interpretFormula(node, vars)
  }
}

function interpretFormula(node: FormulaNode, vars: Variables): Value {
  switch (node.kind) {
    case 'literal': return node.value
    case 'variable': return Object.hasOwn(vars, node.name) ? vars[node.name] : NaN
    case 'rand01': return sampleRandom(vars, node.channel)
    case 'call': {
      const fn = node.fn
      return fn(...node.args.map(arg => interpretFormula(arg, vars)))
    }
    case 'vector': return node.items.map(item => Number(interpretFormula(item, vars)))
    case 'member': {
      if (node.qualified) {
        const { path } = node.qualified
        if (path !== undefined && Object.hasOwn(vars, path)) return vars[path]
        const value = builtinMember(vars, node.qualified)
        if (value !== undefined) return value
      }
      return memberValue(interpretFormula(node.base, vars), node.name) ?? NaN
    }
    case 'index': {
      const base = interpretFormula(node.base, vars)
      return Array.isArray(base) ? base[Math.trunc(Number(interpretFormula(node.index, vars)))] : NaN
    }
    case 'unary': {
      const value = interpretFormula(node.operand, vars)
      return node.operator === '!' ? !value : numericUnary(value, node.operator === '-')
    }
    case 'binary': {
      let left = interpretFormula(node.left, vars)
      for (const { operator, right } of node.steps) {
        if (operator === '&&') left = left && interpretFormula(right, vars)
        else if (operator === '||') left = left || interpretFormula(right, vars)
        else left = binary(left, interpretFormula(right, vars), operator)
      }
      return left
    }
    case 'conditional': return interpretFormula(interpretFormula(node.condition, vars) ? node.whenTrue : node.whenFalse, vars)
    case 'when': {
      const subject = interpretFormula(node.subject, vars)
      for (const choice of node.choices) {
        if (matches(subject, interpretFormula(choice.label, vars))) return interpretFormula(choice.result, vars)
      }
      return interpretFormula(node.otherwise, vars)
    }
  }
}

export function evaluateFormula(formula: Formula, vars: Variables, type: 'vector', range?: 'finite'): [number, number, number]
export function evaluateFormula(formula: Formula, vars: Variables, type: 'rgba'): [number, number, number] | [number, number, number, number]
export function evaluateFormula(formula: Formula, vars: Variables, type: 'value'): Value
export function evaluateFormula(formula: Formula, vars: Variables, type: 'boolean'): boolean
export function evaluateFormula(formula: Formula, vars: Variables, type: 'scalar', range?: 'finite'): number
export function evaluateFormula(formula: Formula, vars: Variables, type: 'vector' | 'rgba' | 'value' | 'boolean' | 'scalar',
  range?: 'finite'): Value {
  let result: Value | undefined
  try { result = formula(vars) } catch { /* Report runtime failures at the formula argument. */ }
  // Particle outputs handle non-finite numbers after evaluation. Structural inputs can require a finite result.
  const numeric = range === 'finite' ? Number.isFinite : isFormulaNumber
  const components = Array.isArray(result) && result.every(numeric) ? result.length : 0
  const valid = type === 'vector' ? components === 3
    : type === 'rgba' ? components === 3 || components === 4
      : type === 'boolean' ? typeof result === 'boolean'
        : type === 'value' ? typeof result === 'number' || typeof result === 'boolean' || components >= 2 && components <= 4
          : numeric(result)
  const label = type === 'rgba' ? 'vector' : type === 'value' ? 'formula' : type
  if (!valid) throw new CommandIssue('issue.formulaResult', formula.offset ?? 0, { label: 'arg.' + label })
  return result!
}

function isFormulaNumber(value: unknown): value is number {
  return typeof value === 'number'
}
