import { CommandIssue, substitute, type CommandInput, type HintContext, type SyntaxKind } from './input.ts'
import { fbm, mulberry, noise3D } from './noise.ts'

export type Value = number | boolean | string | number[] | { [key: string]: Value }
const builtinRoots = Symbol('formulaBuiltinRoots')
export type Variables = Record<string, Value> & { [builtinRoots]?: Readonly<Record<string, Value>> }

// Keep names of real input objects independent from a same-named bare local.
const builtinNamespaces = new Set(['sample', 'time', 'particle', 'pos', 'initial', 'seed', 'color', 'velocity',
  'acceleration', 'world', 'field', 'nearestEntity', 'neighbor', 'event', 'path'])
export function setFormulaVariable(scope: Variables, name: string, value: Value) {
  if (builtinNamespaces.has(name) && Object.hasOwn(scope, name) && !Object.hasOwn(scope[builtinRoots] ?? {}, name)) {
    scope[builtinRoots] = { ...scope[builtinRoots], [name]: scope[name] }
  }
  scope[name] = value
}

export function setFormulaBuiltin(scope: Variables, name: string, value: Value) {
  if (Object.hasOwn(scope, name)) scope[builtinRoots] = { ...scope[builtinRoots], [name]: value }
  else scope[name] = value
}

export function formulaScopeSnapshot(scope: Variables, inputs: readonly string[]): Variables {
  const result: Variables = { [builtinRoots]: scope[builtinRoots] }
  for (const name of inputs) if (Object.hasOwn(scope, name)) result[name] = scope[name]
  return result
}

export const validFormulaIdentifier = (name: string) =>
  /^(?!__proto__$|constructor$|prototype$)[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(name)
export const reservedFormulaConstant = (name: string) =>
  name === 'undefined' || name === 'this' || name === 'when' || Object.hasOwn(constants, name)
export const formulaTime = (ms: number, deltaTicks = 1) => ({ ms, s: ms / 1000, deltaTicks })
export interface Formula { (variables: Variables): Value; offset?: number; usesRandom?: true; inputs?: readonly string[] }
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
Object.assign(functions, {
  rgb: (r: number, g: number, b: number) => [r, g, b],
  vec2: (x: number, y = x) => [x, y],
  vec3: (x: number, y = x, z = x) => [x, y, z],
  vec4: (x: number, y = x, z = x, w = x) => [x, y, z, w],
  color: (r: number, g: number, b: number, a = 1) => [r, g, b, a],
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
  mix: (a: Value, b: Value, t: number) => combine(a, b, (x, y) => x + (y - x) * t),
  lerp: (a: Value, b: Value, t: number) => combine(a, b, (x, y) => x + (y - x) * t),
  fract: (x: number) => x - Math.floor(x),
  mod: (x: number, y: number) => x - y * Math.floor(x / y),
  step: (edge: number, x: number) => Number(x >= edge),
  smoothstep: (lo: number, hi: number, x: number) => {
    const t = Math.min(Math.max((x - lo) / (hi - lo), 0), 1)
    return t * t * (3 - 2 * t)
  },
  length: (v: number[]) => Math.hypot(...v),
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

const operators: Record<string, [number, NumericOperation?]> = {
  '||': [1], '&&': [2], '==': [3, (a, b) => a === b], '!=': [3, (a, b) => a !== b],
  '<': [4, (a, b) => a < b], '>': [4, (a, b) => a > b],
  '<=': [4, (a, b) => a <= b], '>=': [4, (a, b) => a >= b],
  '+': [5, (a, b) => a + b], '-': [5, (a, b) => a - b],
  '*': [6, (a, b) => a * b], '/': [6, (a, b) => a / b], '%': [6, (a, b) => a % b],
  '^': [7, (a, b) => a ** b], '**': [7, (a, b) => a ** b],
}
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
  'vec4', 'vec', 'norm', 'ease_linear', 'ease_in_out', 'ease_out_back',
])
const authoringMathCalls = new Set(['rgb', 'mix'])
const validMathCall = (name: string, authoring = false, composeLengthAlias = false) =>
  commandMathCalls.has(name) || authoring && authoringMathCalls.has(name) || composeLengthAlias && name === 'length'
export const formulaMathMembers = (hintContext?: HintContext) => [
  ...Object.keys(mathConstants), ...commandMathCalls,
  ...(hintContext === 'compose' || hintContext === 'phased' ? authoringMathCalls : []),
  ...(hintContext === 'compose' ? ['length'] : []),
]
// Game vector length is sqrt(sum of squares), not a scaled hypot: threshold tests need the same rounding.
const composeLength = (v: Value) => Array.isArray(v) && v.length >= 2 && v.length <= 4 ?
  Math.sqrt(v.reduce((sum, x) => sum + x * x, 0)) : NaN
const composeInternalName = (name: string) => name.startsWith('__pd')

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
      ...formulaMathMembers(input.hintContext).map(name => 'math.' + name),
    ]
    input.suggest([...Object.keys(functions), ...(names.has('rand01') ? ['rand01'] : []), ...members, ...Object.keys(constants), ...names],
      'formula', undefined, fragment ? from + fragment.index : to)
  }
  return compileInspected(inspectFormula(input, label, { value, rawValue: value, from, to, offsets }, names, true, []), names,
    input.hintContext === 'compose' || input.hintContext === 'phased', input.hintContext === 'compose')
}

function compileInspected({ value, offsets, from, tokens, inspection }: ReturnType<typeof inspectFormula>,
  names?: ReadonlySet<string>, compose = false, composeLengthAlias = false) {
  const evaluate = compileFormula(value, names, index => offsets[index] ?? from, tokens, compose, composeLengthAlias)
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
        validMathCall(tokens[i + 2]?.text, true, true) && tokens[i + 3]?.text === '(')) continue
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
  tokens = formulaTokens(source), compose = false, composeLengthAlias = false): Formula {
  const stream = tokens.filter(({ text }) => !text.startsWith('//') && !text.startsWith('/*'))
  let cursor = 0
  const peek = () => stream[cursor]?.text
  const fail = (token = stream[cursor]): never => {
    throw new CommandIssue('issue.formula', mapOffset(token?.from ?? source.length), { token: token?.text ?? '…' })
  }
  const take = (word: string) => peek() === word && Boolean(++cursor)
  const expect = (word: string) => { if (!take(word)) fail() }

  function primary(): Formula {
    const token = stream[cursor++]
    if (!token) fail()
    const { text } = token
    if (numberToken.test(text)) {
      const value = Number(text)
      return () => value
    }
    if (text.startsWith('"')) {
      let value: string
      try { value = JSON.parse(text) } catch { return fail(token) }
      return () => value
    }
    if (text === 'when' && take('(')) {
      const subject = expression()
      expect(')')
      expect('{')
      const choices: { label: Formula; result: Formula }[] = []
      while (!take('else')) {
        const label = expression()
        expect('->')
        choices.push({ label, result: expression() })
        if (peek() !== 'else') expect(';')
      }
      expect('->')
      const otherwise = expression()
      expect('}')
      return vars => {
        const value = subject(vars)
        const choice = choices.find(choice => {
          const label = choice.label(vars)
          return typeof label === 'number' && typeof value === 'number' ? Math.abs(label - value) <= 1e-6 : label === value
        })
        return (choice?.result ?? otherwise)(vars)
      }
    }
    if (text === '(') {
      const value = expression()
      expect(')')
      return value
    }
    if (text === '[') {
      const items: Formula[] = []
      if (peek() !== ']') {
        do items.push(expression())
        while (take(','))
      }
      expect(']')
      return vars => items.map(item => Number(item(vars)))
    }
    if (['+', '-', '!'].includes(text)) {
      const operand = expression(7)
      return vars => text === '!' ? !operand(vars) : combine(0, operand(vars), text === '-' ? (a, b) => a - b : (a, b) => b)
    }
    if (!identifier.test(text) || compose && composeInternalName(text)) fail(token)
    if (text === 'math' && peek() === '.') {
      const member = stream[cursor + 1]?.text
      if (Object.hasOwn(mathConstants, member) && stream[cursor + 2]?.text !== '(') {
        cursor += 2
        return () => mathConstants[member]
      }
      if (validMathCall(member, compose, composeLengthAlias) && stream[cursor + 2]?.text === '(') {
        cursor += 3
        return call(composeLengthAlias && member === 'length' ? composeLength : functions[member])
      }
    }
    if (take('(')) {
      if (text === 'rand01' && names?.has('rand01')) {
        const channel = stream[cursor++]
        const value = Number(channel?.text)
        if (!channel || !/^\d+$/.test(channel.text) || value > 2147483647) fail(channel)
        expect(')')
        return vars => {
          const sample = vars[builtinRoots]?.sample ?? vars.sample
          const ordinal = memberValue(sample, 'ordinal') ?? vars.i
          const hash = Math.sin((Number(ordinal) + 1) * 12.9898 + (value + 1) * 78.233) * 43758.5453
          return hash - Math.floor(hash)
        }
      }
      if (!Object.hasOwn(functions, text)) fail(token)
      return call(composeLengthAlias && text === 'length' ? composeLength : functions[text])
    }
    if (Object.hasOwn(constants, text)) {
      const value = constants[text]
      return () => value
    }
    if (names && !names.has(text)) fail(token)
    return vars => Object.hasOwn(vars, text) ? vars[text] : NaN
  }

  function call(implementation: (...args: never[]) => Value): Formula {
    const argumentsList: Formula[] = []
    if (peek() !== ')') {
      do argumentsList.push(expression())
      while (take(','))
    }
    if (implementation === composeLength && argumentsList.length !== 1) fail()
    expect(')')
    const fn = implementation as (...args: Value[]) => Value
    const [a, b, c, d] = argumentsList
    // Common math calls can evaluate arguments without allocating an array for each particle.
    switch (argumentsList.length) {
      case 0: return () => fn()
      case 1: return vars => fn(a(vars))
      case 2: return vars => fn(a(vars), b(vars))
      case 3: return vars => fn(a(vars), b(vars), c(vars))
      case 4: return vars => fn(a(vars), b(vars), c(vars), d(vars))
      default: return vars => fn(...argumentsList.map(argument => argument(vars)))
    }
  }

  function expression(min = 0): Formula {
    const start = cursor
    let left = primary()
    const root = cursor === start + 1 && identifier.test(stream[start]?.text) ? stream[start].text : undefined
    let qualified = root === undefined ? undefined : [root]
    while (take('.')) {
      const member = stream[cursor++]
      if (!member || !identifier.test(member.text) || ['constructor', 'prototype', '__proto__'].includes(member.text)) fail(member)
      const base = left
      if (take('(')) {
        qualified = undefined
        const args: Formula[] = []
        if (peek() !== ')') {
          do args.push(expression())
          while (take(','))
        }
        if (composeLengthAlias && ['length', 'len'].includes(member.text) && args.length) fail()
        expect(')')
        const name = ({ len: 'length' } as Record<string, string>)[member.text] ?? member.text
        if (!formulaMethods.includes(member.text)) fail(member)
        if (['rotateX', 'rotateY', 'rotateZ'].includes(name) && args.length !== 1) fail(member)
        const fn = composeLengthAlias && name === 'length' ? composeLength : functions[name]
        left = vars => fn(...[base(vars), ...args.map(arg => arg(vars))] as never[])
        continue
      }
      qualified = qualified === undefined ? undefined : [...qualified, member.text]
      const parts = qualified
      const path = compose ? parts?.join('.') : undefined
      left = vars => {
        if (path !== undefined && Object.hasOwn(vars, path)) return vars[path]
        const builtin = root === undefined ? undefined : vars[builtinRoots]?.[root]
        if (parts && builtin !== undefined) {
          let value: Value | undefined = builtin
          for (let i = 1; i < parts.length; i++) value = memberValue(value, parts[i])
          if (value !== undefined) return value
        }
        const value = base(vars)
        return memberValue(value, member.text) ?? NaN
      }
    }
    while (take('[')) {
      const index = expression()
      expect(']')
      const base = left
      left = vars => {
        const value = base(vars)
        return Array.isArray(value) ? value[Math.trunc(Number(index(vars)))] : NaN
      }
    }
    while (Object.hasOwn(operators, peek() ?? '') && operators[peek()!][0] >= min) {
      const op = stream[cursor++].text
      const [priority, fn] = operators[op]
      const right = expression(priority + Number(priority !== 7))
      const previous = left
      left = vars => {
        const a = previous(vars)
        if (op === '&&') return a && right(vars)
        if (op === '||') return a || right(vars)
        const b = right(vars)
        if (typeof a === 'string' || typeof b === 'string') {
          if (op === '==') return a === b
          if (op === '!=') return a !== b
          return NaN
        }
        return combine(a, b, fn!)
      }
    }
    if (min === 0 && take('?')) {
      const whenTrue = expression()
      expect(':')
      const whenFalse = expression()
      const condition = left
      left = vars => condition(vars) ? whenTrue(vars) : whenFalse(vars)
    }
    return left
  }

  const evaluate = expression()
  if (cursor !== stream.length) fail()
  evaluate.inputs = inputNames(stream)
  if (names?.has('rand01') && stream.some((token, i) => token.text === 'rand01' && stream[i + 1]?.text === '(')) {
    evaluate.inputs = [...new Set([...evaluate.inputs, 'sample.ordinal'])]
  }
  if (stream.some((token, i) => stream[i + 1]?.text === '(' &&
    (token.text === 'random' || composeLengthAlias && token.text === 'rand' && stream[i + 2]?.text === ')'))) evaluate.usesRandom = true
  return evaluate
}

function memberValue(value: Value | undefined, member: string): Value | undefined {
  return Array.isArray(value) ? value[formulaComponents[member]]
    : typeof value === 'object' && Object.hasOwn(value, member) ? value[member] : undefined
}

export function evaluateFormula(formula: Formula, vars: Variables, type: 'vector'): [number, number, number]
export function evaluateFormula(formula: Formula, vars: Variables, type: 'rgba'): [number, number, number] | [number, number, number, number]
export function evaluateFormula(formula: Formula, vars: Variables, type: 'value'): Value
export function evaluateFormula(formula: Formula, vars: Variables, type: 'boolean'): boolean
export function evaluateFormula(formula: Formula, vars: Variables, type: 'scalar'): number
export function evaluateFormula(formula: Formula, vars: Variables, type: 'vector' | 'rgba' | 'value' | 'boolean' | 'scalar'): Value {
  let result: Value | undefined
  try { result = formula(vars) } catch { /* Report runtime failures at the formula argument. */ }
  const components = Array.isArray(result) && result.every(Number.isFinite) ? result.length : 0
  const valid = type === 'vector' ? components === 3
    : type === 'rgba' ? components === 3 || components === 4
      : type === 'boolean' ? typeof result === 'boolean'
        : type === 'value' ? Number.isFinite(result) || typeof result === 'boolean' || components >= 2 && components <= 4
          : Number.isFinite(result)
  const label = type === 'rgba' ? 'vector' : type === 'value' ? 'formula' : type
  if (!valid) throw new CommandIssue('issue.formulaResult', formula.offset ?? 0, { label: 'arg.' + label })
  return result!
}
