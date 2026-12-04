export type MessageArgs = Record<string, string | number>
export type IssueKind = 'error' | 'incomplete' | 'unsupported'
export type SyntaxKind = 'keyword' | 'value' | 'number' | 'string' | 'function' | 'variable' | 'operator' | 'error'
export interface Span { from: number; to: number; kind: SyntaxKind }
export type Vec3 = [number, number, number]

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
export const MAX_TICK = 2147483647
export const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

export function chatCommand(source: string) {
  const command = source.trim().replace(/"(?:\\[\s\S]|[^"\\])*"|\s+/g, token =>
    token.startsWith('"') ? token.replace(/\r\n?|\n/g, '\\n') : ' ')
  return command && !command.startsWith('/') ? '/' + command : command
}

export class CommandInput {
  spans: Span[] = []
  cursor = 0
  last = 0
  readonly source: string
  substitutions: Readonly<Record<string, string>>

  constructor(source: string, substitutions: Readonly<Record<string, string>> = {}) {
    this.source = source
    this.substitutions = substitutions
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
    if (to > from) this.spans.push({ from, to, kind })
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
    const value = this.peek() as T
    if (!choices.includes(value)) this.want(choices.join(' | '))
    return this.read(choices.join(' | '), kind).value as T
  }

  read(label: string, kind: SyntaxKind | null = 'value') {
    const from = this.skip()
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
        if (!['"', '\\', 'n', 't'].includes(next)) this.fail('issue.escape', {}, this.cursor - 2)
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
    }
    if (kind) this.mark(from, this.cursor, quoted && kind === 'value' ? 'string' : kind)
    return { value: substitute(value, this.substitutions), from, to: this.cursor, offsets }
  }

  value(label: string, kind: SyntaxKind = 'value') {
    return this.read(label, kind).value
  }

  name() {
    const name = this.value('arg.name')
    if (!/^[A-Za-z0-9_.:-]{1,64}$/.test(name)) this.fail('issue.name')
    return name
  }

  number(label: string, min = -Infinity, max = Infinity, kind: SyntaxKind = 'number') {
    return this.numeric(label, decimal, min, max, kind)
  }

  integer(label: string, min = 0, max = MAX_TICK, kind: SyntaxKind = 'number') {
    return this.numeric(label, /^[+-]?\d+$/, min, max, kind)
  }

  private numeric(label: string, pattern: RegExp, min: number, max: number, kind: SyntaxKind) {
    const raw = this.value(label, kind)
    const number = Number(raw)
    if (!pattern.test(raw) || !Number.isFinite(number)) this.fail('issue.number', { label })
    if (number < min || number > max) this.fail('issue.range', { label, min, max })
    return number
  }

  vector(label: string): Vec3 {
    return [this.number(label), this.number(label), this.number(label)]
  }

  position(): Vec3 {
    const first = this.skip()
    const values = [0, 1, 2].map(() => this.read('arg.position', 'number'))
    const local = values[0].value.startsWith('^')
    return values.map(({ value, from }, axis) => {
      const prefix = value[0]
      const relative = prefix === '~' || prefix === '^'
      if (local !== (prefix === '^')) this.fail('issue.coordinates', {}, first)
      const raw = relative ? value.slice(1) : value
      if (raw !== '' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(Number(raw))) {
        this.fail('issue.number', { label: 'arg.position' }, from)
      }
      return Number(raw) + (!relative && axis !== 1 && !raw.includes('.') ? 0.5 : 0)
    }) as Vec3
  }

  flag() {
    const value = this.peek()
    return ['true', 'false'].includes(value) ? this.choice(['true', 'false']) === 'true' : true
  }

  finish() {
    const dryrun = this.take('dryrun')
    if (!this.done) this.fail('issue.unexpected', { token: this.peek() || this.source[this.cursor] }, this.cursor)
    return dryrun
  }
}

export function substitute(text: string, parameters: Readonly<Record<string, string>>) {
  return text.replace(/\{([A-Za-z0-9_.:-]+)\}/g, (raw, key: string) =>
    Object.hasOwn(parameters, key) ? parameters[key] : raw)
}
