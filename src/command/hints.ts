import editor from '../i18n/editor-hints.json' with { type: 'json' }
import game from '../i18n/game-tooltips.json' with { type: 'json' }
import { language, type Language } from '../i18n/locale.ts'
import type { Candidate } from './completion.ts'
import { formulaMathMembers, formulaNameKind } from './formula.ts'
import type { HintContext } from './input.ts'
import { parseCommandAt } from './parse.ts'

type Messages = Readonly<Record<Language, string>>
type Hint = { label: string; messages: Messages }
const descriptions: Readonly<Record<string, Messages>> = editor

function describe(label: string, kind: string, context?: HintContext): Hint | undefined {
  const word = kind === 'keyword' ? label.replace(/^\//, '') : label
  const key = kind + '.' + (word === 'pdraw' && kind === 'keyword' ? 'particle' : word)
  const messages = (context && descriptions[context + '.' + key]) || descriptions[key]
  if (messages) return { label, messages }
  if (Object.hasOwn(game.en, key)) {
    const gameKey = key as keyof typeof game.en
    return { label, messages: { en: game.en[gameKey], 'zh-CN': game['zh-CN'][gameKey] } }
  }
}

export function completionHint(candidate: Candidate): Hint | undefined {
  const { label, kind, hintContext } = candidate
  if (kind === 'keyword') return describe(label, kind, hintContext)
  if (kind === 'formula') return describeFormula(label, hintContext)
}

function describeFormula(label: string, context?: HintContext): Hint | undefined {
  const member = label.startsWith('math.') ? label.slice(5) : undefined
  if (member && formulaMathMembers().includes(member) && formulaNameKind(member) === 'function') {
    const hint = describe(member, 'formula.function', context)
    if (hint) return { ...hint, label }
  }
  return describe(label, `formula.${formulaNameKind(label)}`, context)
}

export function argumentHintAt(source: string, position: number) {
  const previous = source[position - 1] ?? ''
  const gapEnd = /\s/.test(previous) ? position + /^\s*/.exec(source.slice(position))![0].length : position
  let current: string | undefined
  let upcoming: string | undefined
  const chunk = parseCommandAt(source, position, (label, from, to) => {
    if (from <= position && position <= to && (from < to || /[\s({=;]/.test(previous))) current ??= label
    else if (position < from && from === gapEnd) upcoming ??= label
  })
  if (!chunk) return
  const lineStart = position === 0 ? 0 : source.lastIndexOf('\n', position - 1) + 1
  const comment = /^[\t ]*#/.exec(source.slice(lineStart))
  if (comment && chunk.source[lineStart + comment[0].length - 1 - chunk.start] === ' ') return
  return current ?? upcoming
}

export function commandHintAt(source: string, position: number, side: -1 | 1) {
  const offset = position + (side < 0 ? -1 : 0)
  const chunk = parseCommandAt(source, offset)
  if (!chunk) return
  const { spans, formulas } = chunk.parsed
  const local = offset - chunk.start
  const span = spans.find(item => item.from <= local && local < item.to)
  if (!span) return
  const label = chunk.source.slice(span.from, span.to)
  const { from, to } = span
  let hint: Hint | undefined
  if (span.kind === 'keyword') hint = describe(label, 'keyword', span.hintContext)
  else if (span.kind === 'variable' || span.kind === 'function' || span.kind === 'number' && /^[A-Za-z_]\w*$/.test(label)) {
    const formula = formulas.find(item => item.from <= from && to <= item.to)
    if (formula && /^[A-Za-z_]\w*$/.test(label) && span.kind !== 'function') {
      const prefix = /(?:[A-Za-z_]\w*\s*\.\s*)+$/.exec(chunk.source.slice(formula.from, from))?.[0] ?? ''
      const suffix = /^(?:\s*\.\s*[A-Za-z_]\w*)+/.exec(chunk.source.slice(to, formula.to))?.[0] ?? ''
      if (prefix || suffix) {
        const member = (prefix + label + suffix).replace(/\s+/g, '')
        hint = describeFormula(member, span.hintContext)
        if (hint) return { ...hint, from: from - prefix.length + chunk.start, to: to + suffix.length + chunk.start }
        return
      }
    }
    const kind = span.kind === 'number' || label === 'true' || label === 'false' ? 'constant' : span.kind
    hint = describe(label, `formula.${kind}`, span.hintContext)
  }
  if (hint) return { ...hint, from: from + chunk.start, to: to + chunk.start }
}

export function hintText(hint: Hint, locale: Language = language()) {
  return hint.messages[locale]
}
