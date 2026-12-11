import { isSceneMaterialField, readLook, type Look } from './appearance.ts'
import { formulaTokens, readInlineFormula, type Formula } from './formula.ts'
import { CommandInput, CommandIssue } from './input.ts'

const separators = /[;\r\n]/
const formulaDelimiters = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[()\[\]{};\r\n]/g
const lookValue = /^(?:"(?:\\[\s\S]|[^"\\])*(?:"|$)|[^\s;}]+)/

// Unlike the legacy token reader, block statements also end at punctuation or a newline.
export class BlockInput {
  readonly input: CommandInput
  private formulaStatement = false
  private requiresSeparator = false
  constructor(input: CommandInput) { this.input = input }

  private get source() { return this.input.source }

  peek() {
    return /^[^\s{}();,=]+/.exec(this.source.slice(this.input.skip()))?.[0] ?? ''
  }

  at(token: string) {
    const previous = this.input.cursor
    const offset = this.input.skip()
    const matches = token.length === 1 && '{}();,='.includes(token) ? this.source[offset] === token : this.peek() === token
    this.input.cursor = previous
    return matches
  }

  word(label: string, kind: 'keyword' | 'value' | 'variable' | 'number' = 'keyword') {
    const value = this.peek()
    if (kind !== 'keyword') this.input.argument(label, this.input.cursor, this.input.cursor + value.length)
    if (!value) this.input.want(label)
    this.input.last = this.input.cursor
    this.input.cursor += value.length
    this.input.mark(this.input.last, this.input.cursor, kind)
    return value
  }

  choice<T extends string>(choices: readonly T[], issueKey?: string): T {
    this.input.suggest(choices)
    const label = choices.join('/')
    if (!choices.includes(this.peek() as T)) {
      if (issueKey) this.input.fail(issueKey, { label }, this.input.cursor, this.input.done ? 'incomplete' : 'error')
      this.input.want(label)
    }
    return this.word(label) as T
  }

  expect(value: string) { this.choice([value]) }

  integer(label: string, min: number, max: number) {
    const raw = this.word(label, 'number')
    if (!/^\+?\d+$/.test(raw)) this.input.fail('issue.integer', { label })
    const value = Number(raw)
    if (!Number.isSafeInteger(value) || value < min || value > max) this.input.fail('issue.range', { label, min, max })
    return value
  }

  accept(symbol: string) {
    if (!this.at(symbol)) return false
    this.input.last = this.input.skip()
    this.input.cursor++
    this.input.mark(this.input.last, this.input.cursor, 'operator')
    return true
  }

  symbol(value: string) {
    this.input.suggest([value])
    if (!this.accept(value)) this.input.want(value)
  }

  private spaces() {
    while (/[ \t]/.test(this.source[this.input.cursor] ?? '')) this.input.cursor++
  }

  breaks() {
    let from = this.input.cursor
    while (/[ \t]/.test(this.source[from - 1] ?? '')) from--
    for (;;) {
      this.spaces()
      const char = this.source[this.input.cursor] ?? ''
      if (separators.test(char)) {
        this.input.cursor++
      } else if (this.source.startsWith('//', this.input.cursor)) {
        const newline = this.source.indexOf('\n', this.input.cursor)
        this.input.cursor = newline < 0 ? this.source.length : newline
      } else if (this.source.startsWith('/*', this.input.cursor)) {
        const closure = this.source.indexOf('*/', this.input.cursor + 2)
        if (closure < 0) this.input.expectMore('*/')
        this.input.cursor = closure + 2
      } else {
        const to = this.input.cursor
        const previous = this.source[from - 1]
        if (from < to) {
          const text = char === '}' ? '' : this.requiresSeparator ? ';' : previous === '{' || previous === '}' ? '' : ' '
          this.input.blockBreaks.push({ from, to, text })
        }
        this.requiresSeparator = false
        return
      }
    }
  }

  endStatement() {
    let end = this.input.cursor
    while (/[ \t]/.test(this.source[end - 1] ?? '')) end--
    this.input.statementEnds.push(end)
    this.requiresSeparator = this.formulaStatement
    this.formulaStatement = false
    this.spaces()
    const char = this.source[this.input.cursor] ?? ''
    if (!char) this.input.expectMore('}')
    if (!this.requiresSeparator || char === '}' || separators.test(char) || this.source.startsWith('//', this.input.cursor) ||
        this.source.startsWith('/*', this.input.cursor)) return
    this.input.fail('issue.expected', { label: '; or }' }, this.input.cursor)
  }

  limit(start: number, closing = false) {
    let depth = 0
    for (const match of this.source.slice(start).matchAll(formulaDelimiters)) {
      const token = match[0]
      if (token.startsWith('//') || token.startsWith('/*') || token.startsWith('"')) continue
      if (!depth && (closing ? token === ')' : token === ';' || token === '}' || token === '\n' || token === '\r')) return start + match.index
      if ('([{'.includes(token)) depth++
      else if (')]}'.includes(token)) depth--
    }
    return this.source.length
  }

  formula(names: ReadonlySet<string>, label: string): Formula {
    this.spaces()
    const start = this.input.cursor
    this.input.cursor = this.limit(start)
    this.formulaStatement = true
    return readInlineFormula(this.input, start, this.input.cursor, label, names)
  }

  parens(names: ReadonlySet<string>, label = 'arg.formula'): Formula {
    this.symbol('(')
    const from = this.input.cursor
    const to = this.limit(from, true)
    this.input.cursor = to
    const formula = readInlineFormula(this.input, from, to, label, names)
    this.symbol(')')
    return formula
  }

  drawFormula(names: ReadonlySet<string>, terminators: ReadonlySet<string>): Formula {
    const start = this.input.skip()
    let end = this.limit(start)
    const tokens = formulaTokens(this.source.slice(start, end))
      .filter(token => !token.text.startsWith('//') && !token.text.startsWith('/*'))
    let depth = 0
    let closing = -1
    for (const [i, token] of tokens.entries()) {
      const previous = tokens[i - 1]
      if (!depth && previous && /[\w"\])]$/.test(previous.text) &&
        (previous.text === ')' || /\s/.test(this.source[start + token.from - 1]))) {
        const atEnd = start + token.to === end && end === this.source.length
        if (terminators.has(token.text) || atEnd && [...terminators].some(word => word.startsWith(token.text))) {
          end = start + token.from
          break
        }
      }
      if (token.text === '(' || token.text === '[' || token.text === '{') depth++
      if (token.text === ')' || token.text === ']' || token.text === '}') {
        if (--depth === 0 && closing < 0) closing = token.to
      }
    }
    if (this.source[start] === '(' && (closing < 0 || !this.source.slice(start + closing, end).trim())) return this.parens(names)
    this.input.cursor = end
    return readInlineFormula(this.input, start, end, 'arg.formula', names)
  }

  /** A single static look option through the normal look parser, retaining its source span. */
  lookOption(key: string, warnings: Set<string>): Look {
    const at = this.input.last
    const from = this.input.cursor
    this.spaces()
    if (isSceneMaterialField(key) && this.source[this.input.cursor] === '"') {
      this.input.fail('issue.number', { label: key }, this.input.cursor)
    }
    const to = this.input.cursor + (lookValue.exec(this.source.slice(this.input.cursor))?.[0].length ?? 0)
    this.input.cursor = to
    const base = from - key.length - 1
    const option = new CommandInput(key + ' ' + this.source.slice(from, to), {},
      (tokens, kind, names, offset) => this.input.suggest(tokens, kind, names, offset === undefined ? undefined : base + offset), undefined,
      (label, start, end) => this.input.argument(label, base + start, base + end))
    option.hintContext = this.input.hintContext
    try {
      const result = readLook(option, warnings, 'emitter')
      if (!option.done) throw new CommandIssue('issue.unexpected', option.cursor, { token: option.peek() })
      this.input.spans.push(...option.spans.filter(span => span.from > key.length).map(span =>
        ({ ...span, from: span.from - key.length - 1 + from, to: span.to - key.length - 1 + from })))
      this.input.cursor = to
      return result
    } catch (error) {
      if (error instanceof CommandIssue) throw new CommandIssue(error.key,
        Math.max(at, from + error.offset - key.length - 1), error.args, error.kind)
      throw error
    }
  }
}

export function setOnce(input: CommandInput, seen: Set<string>, key: string, at = input.last) {
  if (seen.has(key)) input.fail('issue.duplicate', { label: key }, at)
  seen.add(key)
}
