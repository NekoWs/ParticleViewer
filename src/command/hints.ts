import game from '../i18n/game-tooltips.json' with { type: 'json' }
import { language, type Language } from '../i18n/locale.ts'
import type { Candidate } from './completion.ts'
import { formulaNameKind } from './formula.ts'
import { parseSingle, splitCommands } from './parse.ts'

type Key = keyof typeof game.en
type Hint = { label: string; key: Key; argument?: string }

function keyword(label: string): Hint {
  const word = label === '/pdraw' || label === 'pdraw' ? 'particle' : label
  const key = 'keyword.' + word
  return Object.hasOwn(game.en, key) ? { label, key: key as Key } : { label, key: 'keyword', argument: label }
}

export function completionHint(candidate: Candidate): Hint | undefined {
  if (candidate.kind === 'keyword') return keyword(candidate.label)
  if (candidate.kind === 'formula') return {
    label: candidate.label, key: `formula.${formulaNameKind(candidate.label)}`, argument: candidate.label,
  }
}

export function commandHintAt(source: string, position: number, side: -1 | 1) {
  const offset = position + (side < 0 ? -1 : 0)
  const chunk = splitCommands(source).findLast(command => command.start <= offset)
  if (!chunk) return
  const { spans } = parseSingle(chunk.source)
  const local = offset - chunk.start
  const span = spans.find(item => item.from <= local && local < item.to)
  if (!span) return
  const label = chunk.source.slice(span.from, span.to)
  const range = { from: span.from + chunk.start, to: span.to + chunk.start }
  if (span.kind === 'keyword') return { ...range, ...keyword(label) }
  if (span.kind === 'function' || span.kind === 'variable' || span.kind === 'number' && /^[A-Za-z_]\w*$/.test(label)) {
    const kind = span.kind === 'number' ? 'constant' : span.kind
    return { ...range, label, key: `formula.${kind}` as const, argument: label }
  }
}

export function hintText(hint: Hint, locale: Language = language()) {
  return game[locale][hint.key].replace('%1$s', () => hint.argument ?? hint.label)
}
