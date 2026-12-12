import { compileFormula, formulaColor, FormulaSlotLayout, formulaTokens, readFormulaText, reservedFormulaConstant,
  type Formula, type FormulaToken, type Value, type Variables } from './formula.ts'
import { CommandIssue, type CommandInput, type Vec3 } from './input.ts'
import type { RGBA } from './appearance.ts'

type Assignment = {
  targets: string[]
  program: Formula[]
  operator: string
  from: number
}
export interface ExpressionProgram {
  (variables: Variables): { position: Vec3; color: RGBA; scale: number }
}

const targetGroups: Record<string, string[]> = { pos: ['pos.x', 'pos.y', 'pos.z'], color: ['color.r', 'color.g', 'color.b', 'color.a'] }
const components: Record<string, number> = { x: 0, y: 1, z: 2, r: 0, g: 1, b: 2, a: 3 }
const forbidden = new Set(['x', 'y', 'z', 'r', 'g', 'b', 'a', 'vx', 'vy', 'vz', 'sc', 'position',
  'velocity', 'acceleration', 'glow', 'light', 'world', 'entity', '__proto__', 'constructor', 'prototype'])
const assignment = /^(?:[+\-*/%^])?=$/
const binary: Record<string, (a: number, b: number) => number> = {
  '+=': (a, b) => a + b, '-=': (a, b) => a - b, '*=': (a, b) => a * b,
  '/=': (a, b) => a / b, '%=': (a, b) => a % b, '^=': (a, b) => a ** b,
}

const expressionInputs = ['i', 'n', 't', 'pos', 'color', 'scale', 'velocity', 'glow', 'light',
  'sample', 'time']

export function readExpression(input: CommandInput, variables: Iterable<string> = []): ExpressionProgram {
  const text = readFormulaText(input, 'arg.formula', new Set([...expressionInputs, ...variables]))
  const offset = (i: number) => text.offsets[i] ?? text.from
  const tokens = text.tokens.filter(token => !token.text.startsWith('//') && !token.text.startsWith('/*'))
  const uses = (root: string) => tokens.some((token, i) => token.text === root && tokens[i + 1]?.text === '.')
  const readsSample = uses('sample')
  const readsTime = uses('time')
  const slots = new FormulaSlotLayout(new Set(['i', 'n', 't', 'scale', 'light', 'sample.index', 'sample.ordinal', 'sample.count',
    'sample.u', 'time.ms', 'time.s', ...targetGroups.pos, ...targetGroups.color]))
  const statements: Assignment[] = []
  for (const { tokens: statement } of expressionStatements(text.value, tokens)) {
    const compiled = compile(statement, text.value, offset)
    statements.push({ ...compiled, program: compiled.program.map(formula => slots.bind(formula)) })
  }
  const frame = slots.frame()
  if (!statements.length) input.fail('issue.formula', { token: '…' }, text.from)
  const assigned = [...new Set(statements.flatMap(statement => statement.targets))]
  text.inspection.assigned = assigned
  text.inspection.evaluate = variables => {
    const state = evaluateScope(variables)
    const channels: Variables = {}
    if (assigned.some(target => target.startsWith('pos.'))) channels.pos = state.position
    if (assigned.some(target => target.startsWith('color.'))) channels.color = state.color
    for (const target of assigned) if (!target.includes('.')) channels[target] = state.scope[target]
    return channels
  }
  return variables => {
    const { position, color, scope } = evaluateScope(variables)
    return { position, color, scale: Number(scope.scale) }
  }

  function evaluateScope(variables: Variables) {
    const position: Vec3 = [0, 0, 0]
    const color = formulaColor<RGBA>([1, 1, 1, 1])
    const scope: Variables = { ...variables, pos: position, color, scale: 1, velocity: [0, 0, 0], glow: 0, light: 0 }
    if (readsSample) scope.sample = {
      get index() { return Number(scope.i) },
      get ordinal() { return Number(scope.i) },
      get count() { return Number(scope.n) },
      get u() { return Number(scope.i) / Math.max(1, Number(scope.n) - 1) },
    }
    if (readsTime) scope.time = {
      get ms() { return Number(scope.t) },
      get s() { return Number(scope.t) / 1000 },
    }
    slots.attach(scope, frame)
    for (const { targets, program, operator, from } of statements) {
      const evaluate = (formula: Formula) => {
        try { return formula(scope) } catch { throw new CommandIssue('issue.formulaResult', from, { label: 'arg.scalar' }) }
      }
      const assign = (name: string, value: Value) => {
        write(name, value, operator, from, scope)
        slots.refresh(scope, name.split('.')[0])
        if (name === 'i' || name === 'n') slots.refresh(scope, 'sample')
        if (name === 't') slots.refresh(scope, 'time')
      }
      if (program.length > 1) {
        program.forEach((formula, i) => assign(targets[i], evaluate(formula)))
        continue
      }
      const value = evaluate(program[0])
      if (targets.length > 1 && !Array.isArray(value)) throw new CommandIssue('issue.formulaResult', from, { label: 'arg.vector' })
      // A three-channel color (e.g. hsv) leaves the current alpha intact in PD.
      const count = targets === targetGroups.color && Array.isArray(value) && value.length === 3 ? 3 : targets.length
      for (let i = 0; i < count; i++) assign(targets[i], targets.length > 1 ? (value as number[])[i] : value)
    }
    return { position, color, scope }
  }
}

function* expressionStatements(source: string, tokens: FormulaToken[]) {
  let start = 0
  let depth = 0
  for (let i = 0; i <= tokens.length; i++) {
    const token = tokens[i]
    const next = token?.text
    const last = tokens[i - 1]
    const newline = last && token && source.slice(last.to, token.from).includes('\n')
    if (!token || depth === 0 && (next === ';' || newline && beginsAssignment(tokens, i))) {
      if (i > start) yield { tokens: tokens.slice(start, i), next: next === ';' ? token.to : token?.from }
      start = next === ';' ? i + 1 : i
    }
    if (next === '(' || next === '[') depth++
    if (next === ')' || next === ']') depth--
  }
}

export function expressionDraftNames(source: string, from: number) {
  const tokens = formulaTokens(source).filter(token => !token.text.startsWith('//') && !token.text.startsWith('/*'))
  const names = new Set<string>()
  for (const { tokens: statement, next } of expressionStatements(source, tokens)) {
    if (next === undefined || next > from) break
    const op = statement.findIndex(token => assignment.test(token.text))
    if (op < 1 || op === statement.length - 1) continue
    const { targets } = assignmentTargets(statement.slice(0, op))
    for (const name of targets) if (/^[A-Za-z_]\w*$/.test(name) && !forbidden.has(name) && !reservedFormulaConstant(name)) names.add(name)
  }
  return [...names]
}

function beginsAssignment(tokens: FormulaToken[], start: number) {
  let i = start
  if (tokens[i]?.text === '[') {
    while (tokens[i] && tokens[i].text !== ']') i++
    return Boolean(tokens[i + 1] && assignment.test(tokens[i + 1].text))
  }
  if (!/^[A-Za-z_]\w*$/.test(tokens[i]?.text ?? '')) return false
  i++
  if (tokens[i]?.text === '.') i += 2
  return assignment.test(tokens[i]?.text ?? '')
}

function compile(tokens: FormulaToken[], source: string, offset: (position: number) => number): Assignment {
  const opIndex = tokens.findIndex(token => assignment.test(token.text))
  const first = tokens[0]
  const operator = tokens[opIndex]?.text
  const rhs = tokens.slice(opIndex + 1)
  if (opIndex < 1 || !rhs.length) throw new CommandIssue('issue.formula', offset(first.from), { token: first.text })
  const { targets, unpack } = assignmentTargets(tokens.slice(0, opIndex))
  for (const name of targets) {
    if (!/^(?:[A-Za-z_]\w*|pos\.[xyz]|color\.[rgba])$/.test(name) || forbidden.has(name) || reservedFormulaConstant(name) || unpack && Object.hasOwn(targetGroups, name)) {
      throw new CommandIssue('issue.output', offset(first.from), { token: name })
    }
  }
  const gameContext = rhs.find((token, i) => ['world', 'entity'].includes(token.text) && rhs[i + 1]?.text === '.')
  if (gameContext) throw new CommandIssue('issue.worldCommand', offset(gameContext.from), { token: gameContext.text }, 'unsupported')
  const from = rhs[0].from
  const argumentsList = unpack && rhs[0].text === '[' && rhs.at(-1)?.text === ']' ? unpackValues(rhs.slice(1, -1)) : [rhs]
  const program = argumentsList.map(list => compileFormula(source, undefined, offset, list))
  if (argumentsList.length > 1 && program.length !== targets.length) {
    throw new CommandIssue('issue.formulaResult', offset(from), { label: 'arg.vector' })
  }
  return { targets, program, operator, from: offset(from) }
}

function assignmentTargets(tokens: FormulaToken[]) {
  const lhs = tokens.map(token => token.text).join('')
  const unpack = /^\[[A-Za-z_]\w*(?:,[A-Za-z_]\w*)+\]$/.test(lhs)
  const targets = unpack ? lhs.slice(1, -1).split(',') : Object.hasOwn(targetGroups, lhs) ? targetGroups[lhs] : [lhs]
  return { targets, unpack }
}

function unpackValues(tokens: FormulaToken[]) {
  const result: FormulaToken[][] = []
  let depth = 0
  let start = 0
  tokens.forEach((token, i) => {
    if (token.text === ',' && depth === 0) {
      result.push(tokens.slice(start, i))
      start = i + 1
    }
    if (['(', '['].includes(token.text)) depth++
    if ([')', ']'].includes(token.text)) depth--
  })
  result.push(tokens.slice(start))
  return result
}

function write(name: string, value: Value, operator: string, from: number, scope: Variables) {
  const [group, component] = name.split('.')
  const vector = component ? scope[group] as number[] : undefined
  if (typeof value !== 'boolean' && typeof value !== 'number') {
    throw new CommandIssue('issue.formulaResult', from, { label: 'arg.scalar' })
  }
  let next = Number(value)
  if (operator !== '=') next = binary[operator](Number(vector ? vector[components[component]] : scope[name]), next)
  if (vector) vector[components[component]] = next
  else scope[name] = next
}
