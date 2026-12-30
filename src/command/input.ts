import type { FormulaInspection } from './formula.ts'

export type MessageArgs = Record<string, string | number>
export type IssueKind = 'error' | 'incomplete' | 'unsupported'
export type SyntaxKind = 'keyword' | 'value' | 'color' | 'number' | 'string' | 'function' | 'variable' | 'operator' | 'error'
export type HintContext = 'compose' | 'phased' | 'draw'
export interface SourceRange { from: number; to: number }
export interface Span extends SourceRange { kind: SyntaxKind; hintContext?: HintContext }
export type Vec3 = [number, number, number]
export type CompletionKind = 'keyword' | 'value' | 'number' | 'texture' | 'formula'
export type NameCatalog = 'pointset' | 'emitter' | 'emitterGroup' | 'group' | 'template' | 'program'
export type CompletionSink = (values: Iterable<string>, kind: CompletionKind, names?: NameCatalog, from?: number,
  hintContext?: HintContext) => void
export type ArgumentSink = (label: string, from: number, to: number) => void

export class CommandIssue extends Error {
  declare key: string
  declare offset: number
  declare args: MessageArgs
  declare kind: IssueKind

  constructor(key: string, offset: number, args: MessageArgs = {}, kind: IssueKind = 'error') {
    super(key)
    Object.assign(this, { key, offset, args, kind })
  }
}

export const MAX_PARTICLES = 8192
export const MAX_COMPOSE_SAMPLES = 1_048_576
export const MAX_RECIPE_SEEDS = 65_536
export const MAX_POINTSET_POINTS = 65_536
export const MAX_PROGRAM_MEMBERS = 65_536
export const MAX_PROGRAM_REPEAT = 65_536
export const MAX_PROGRAM_EXPANSION = 65_536
export const MAX_PROGRAM_CALL_DEPTH = 32
export const MAX_TEMPLATE_PARAMETERS = 128
export const MAX_EMISSION_RATE = 1_048_576
export const MAX_DRAW_MEMBERS = 1_000_000
export const MAX_TICK = 2147483647
export const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

export function chatCommand(source: string) {
  const command = source.trim().replace(/"(?:\\[\s\S]|[^"\\])*"|\s+/g, token =>
    token.startsWith('"') ? token.replace(/\r\n?|\n/g, '\\n') : ' ')
  return command && !command.startsWith('/') ? '/' + command : command
}

export class CommandInput {
  spans: Span[] = []
  formulas: FormulaInspection[] = []
  readonly statementEnds: number[] = []
  readonly blockBreaks: { from: number; to: number; text: string }[]
  cursor = 0
  last = 0
  // Parsed fragments keep their position in the editor document.
  documentOffset = 0

  range(word: string, start = this.last): SourceRange {
    const from = this.documentOffset + start
    return { from, to: from + word.length }
  }
  readonly source: string
  substitutions: Readonly<Record<string, string>>
  hintContext?: HintContext
  private completions?: CompletionSink
  private arguments?: ArgumentSink

  constructor(source: string, substitutions: Readonly<Record<string, string>> = {}, completions?: CompletionSink,
    blockBreaks: CommandInput['blockBreaks'] = [], reportArgument?: ArgumentSink) {
    this.source = source
    this.substitutions = substitutions
    this.completions = completions
    this.blockBreaks = blockBreaks
    this.arguments = reportArgument
  }

  suggest(values: Iterable<string>, kind: CompletionKind = 'keyword', names?: NameCatalog, from?: number) {
    if (this.completions && this.done) this.completions(values, kind, names, from, this.hintContext)
  }

  fork(substitutions: Readonly<Record<string, string>>, end = this.source.length) {
    const input = new CommandInput(this.source.slice(0, end), substitutions, this.completions, this.blockBreaks, this.arguments)
    input.documentOffset = this.documentOffset
    input.cursor = this.cursor
    input.hintContext = this.hintContext
    return input
  }

  skip() {
    while (/\s/.test(this.source[this.cursor] ?? '')) this.cursor++
    return this.cursor
  }

  peek() {
    return /^[^\s"]+/.exec(this.source.slice(this.skip()))?.[0] ?? ''
  }

  get done() {
    return this.skip() === this.source.length
  }

  mark(from: number, to: number, kind: SyntaxKind) {
    if (to <= from) return
    const span: Span = { from, to, kind }
    if (this.hintContext && (kind === 'keyword' || kind === 'variable')) span.hintContext = this.hintContext
    this.spans.push(span)
  }

  argument(label: string, from: number, to: number) {
    this.arguments?.(label, from, to)
  }

  fail(key: string, args: MessageArgs = {}, offset = this.last, kind?: IssueKind): never {
    throw new CommandIssue(key, offset, args, kind)
  }

  expectMore(label: string): never {
    this.fail('issue.expected', { label }, this.skip(), 'incomplete')
  }

  want(label: string): never {
    if (this.done) this.expectMore(label)
    this.fail('issue.expected', { label }, this.cursor)
  }

  take(word: string) {
    this.suggest([word])
    if (this.peek() !== word) return false
    this.last = this.cursor
    this.cursor += word.length
    this.mark(this.last, this.cursor, 'keyword')
    return true
  }

  expect(word: string) {
    if (!this.take(word)) this.want(word)
  }

  choice<T extends string>(choices: readonly T[], kind: SyntaxKind = 'keyword'): T {
    this.suggest(choices, kind === 'keyword' ? 'keyword' : 'value')
    const value = this.peek() as T
    if (!choices.includes(value)) this.want(choices.join('/'))
    return this.read(choices.join('/'), kind).value as T
  }

  read(label: string, kind: SyntaxKind | null = 'value', hintLabel = label) {
    const from = this.skip()
    if (!this.arguments || kind === 'keyword') return this.readToken(label, kind, from)
    try {
      return this.readToken(label, kind, from)
    } finally {
      this.argument(hintLabel, from, Math.min(this.cursor, this.source.length))
    }
  }

  private readToken(label: string, kind: SyntaxKind | null, from: number) {
    if (this.done) this.expectMore(label)
    const quoted = this.source[from] === '"'
    let value = ''
    const offsets = []
    while (this.cursor < this.source.length) {
      if (quoted && this.cursor === from) this.cursor++
      const char = this.source[this.cursor]
      if (!quoted && /\s/.test(char ?? '')) break
      if (quoted && char === '"') break
      if (char === undefined) break
      offsets.push(this.cursor++)
      if (quoted && char === '\\') {
        const next = this.source[this.cursor++]
        if (next === undefined) break
        if (!['"', '\\', 'n', 't'].includes(next)) this.fail('issue.escape', { token: next }, this.cursor)
        value += { n: '\n', t: '\t' }[next] ?? next
      } else {
        value += char
      }
    }
    offsets.push(Math.min(this.cursor, this.source.length))
    this.last = from
    if (quoted) {
      if (this.source[this.cursor] !== '"') {
        this.mark(from, this.source.length, 'string')
        this.fail('issue.quote', {}, this.source.length, 'incomplete')
      }
      this.cursor++
      if (this.cursor < this.source.length && !/\s/.test(this.source[this.cursor])) {
        this.fail('issue.expected', { label }, this.cursor)
      }
    }
    if (kind) this.mark(from, this.cursor, quoted && kind === 'value' ? 'string' : kind)
    return { value: substitute(value, this.substitutions), rawValue: value, from, to: this.cursor, offsets }
  }

  value(label: string, kind: SyntaxKind = 'value') {
    return this.read(label, kind).value
  }

  name(catalog?: NameCatalog) {
    if (catalog) this.suggest([], 'value', catalog)
    const name = this.value('arg.name')
    if (!/^[A-Za-z0-9_.:-]{1,64}$/.test(name)) this.fail('issue.name')
    return name
  }

  number(label: string, min = -Infinity, max = Infinity, kind: SyntaxKind = 'number') {
    return this.numeric(label, decimal, min, max, kind)
  }

  integer(label: string, min = 0, max = MAX_TICK, kind: SyntaxKind = 'number') {
    return this.numeric(label, /^[+-]?\d+$/, min, max, kind, true)
  }

  private numeric(label: string, pattern: RegExp, min: number, max: number, kind: SyntaxKind, integer = false) {
    const raw = this.value(label, kind)
    const number = Number(raw)
    if (!pattern.test(raw) || !Number.isFinite(number)) {
      const pending = integer ? /^[+-]$/ : /^(?:[+-]|[+-]?\.|[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?)$/
      this.fail(integer ? 'issue.integer' : 'issue.number', { label }, this.last,
        this.cursor === this.source.length && pending.test(raw) ? 'incomplete' : 'error')
    }
    if (number < min || number > max) this.fail('issue.range', { label, min, max })
    return number
  }

  vector(label: string): Vec3 {
    return [this.number(label), this.number(label), this.number(label)]
  }

  position(): Vec3 {
    const first = this.skip()
    const values: Vec3 = [0, 0, 0]
    const labels = ['arg.positionX', 'arg.positionY', 'arg.positionZ']
    let marker: string | undefined
    for (let i = 0; i < 3; i++) {
      const left = 3 - i
      if (i === 0) this.suggest(['~ ~ ~', '^ ^ ^'], 'number')
      else if (marker === '~' || marker === '^') this.suggest([Array(left).fill(marker).join(' ')], 'number')
      const { value, from } = this.read('arg.position', 'number', labels[i])
      const prefix = value[0]
      if (i === 0) marker = prefix
      const relative = prefix === '~' || prefix === '^'
      if ((marker === '^') !== (prefix === '^')) this.fail('issue.coordinates', {}, first)
      const raw = relative ? value.slice(1) : value
      if (raw !== '' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(Number(raw))) {
        this.fail('issue.number', { label: 'arg.position' }, from,
          this.cursor === this.source.length && /^[+-]?\.?$/.test(raw) ? 'incomplete' : 'error')
      }
      values[i] = Number(raw) + (!relative && i !== 1 && !raw.includes('.') ? 0.5 : 0)
    }
    return values
  }

  flag() {
    this.suggest(['true', 'false'])
    const value = this.peek()
    return ['true', 'false'].includes(value) ? this.choice(['true', 'false']) === 'true' : true
  }

  finish(allowDryrun = true) {
    const dryrun = allowDryrun && this.take('dryrun')
    if (!this.done) this.fail('issue.unexpected', { token: this.peek() || this.source[this.cursor] }, this.cursor)
    return dryrun
  }
}

export function substitute(text: string, parameters: Readonly<Record<string, string>>) {
  return text.replace(/\{([A-Za-z0-9_.:-]+)\}/g, (raw, key: string) =>
    Object.hasOwn(parameters, key) ? parameters[key] : raw)
}
