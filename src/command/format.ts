import type { ProgramTemplate } from './draw.ts'
import { parseSingle, rememberTemplate, splitCommands } from './parse.ts'

type Edit = { from: number; to: number; insert: string }
const emitterSections = new Set(['sample', 'let', 'update', 'spawn', 'move', 'both', 'filter', 'kill',
  'orbit', 'look', 'window', 'with', 'without', 'start', 'burst'])

export function formatCommands(source: string) {
  const changes: Edit[] = []
  const parameters = new Map<string, ProgramTemplate['parameters']>()
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  let skipped = false
  for (const chunk of splitCommands(source)) {
    if (!chunk.source.trim()) continue
    const parsed = parseSingle(chunk.source, undefined, parameters)
    if (!parsed.command || parsed.issue) {
      skipped = true
      continue
    }
    rememberTemplate(parsed.command, parameters)
    const raw = source.slice(chunk.start, chunk.start + chunk.source.length)
    for (const edit of formatChunk(raw, chunk.source, parsed, newline)) {
      changes.push({ ...edit, from: edit.from + chunk.start, to: edit.to + chunk.start })
    }
  }
  return { changes, skipped }
}

function formatChunk(raw: string, masked: string, parsed: ReturnType<typeof parseSingle>, newline: string): Edit[] {
  const spans = parsed.spans.toSorted((a, b) => a.from - b.from)
  const first = spans[0]?.from
  if (first === undefined) return []
  const last = spans.reduce((end, span) => Math.max(end, span.to), first)
  const formulas = parsed.formulas.toSorted((a, b) => a.from - b.from)
  const edits = new Map<number, Edit & { priority: number }>()
  const continuation = [...raw.matchAll(/\\[ \t]*\r?\n/g)].some(match => masked[match.index] === ' ')
  const lineStarts = new Set([...raw.matchAll(/^[ \t]*(?=\S)/gm)].map(match => match.index + match[0].length))
  const command = parsed.command
  const structured = command?.kind === 'compose' || command?.kind === 'emitter' && Boolean(command.phased)
  const actions = command?.kind === 'draw' || command?.kind === 'program' || command?.kind === 'group'
  const emitter = command?.kind === 'emitter' || command?.kind === 'template' || command?.kind === 'use'
  let blocks = 0
  let branches = 0
  let clauseIndent = 0
  let formulaIndex = 0
  let previousEnd = first
  const positions = [...new Set([...spans.map(span => span.from), ...(parsed.statementEnds ?? [])])].sort((a, b) => a - b)
  const starts = new Map(spans.map(span => [span.from, span]))
  const statements = new Set(parsed.statementEnds)

  for (const at of positions) {
    if (statements.has(at)) breakAfter(at, blocks)
    const span = starts.get(at)
    if (!span) continue
    while (formulas[formulaIndex]?.to <= at) formulaIndex++
    const formula = formulas[formulaIndex]
    if (formula && formula.from <= at) {
      if (at === formula.from && /^[ \t]+$/.test(raw.slice(previousEnd, at))) write(previousEnd, at, ' ')
      previousEnd = Math.max(previousEnd, formula.to)
      continue
    }
    const word = raw.slice(at, span.to)
    if (at >= previousEnd && /^[ \t]+$/.test(raw.slice(previousEnd, at))) write(previousEnd, at, ' ')
    previousEnd = Math.max(previousEnd, span.to)
    if (blocks && lineStarts.has(at)) lineBefore(at, blocks + clauseIndent)
    if (span.kind === 'operator' && (structured || !actions)) {
      if (word === '{') {
        if (!lineStarts.has(at)) spaceBefore(at)
        blocks++
        breakAfter(span.to, blocks)
      } else if (word === '}') {
        blocks--
        lineBefore(at, blocks + clauseIndent)
      } else if (word === ';' && blocks) {
        breakAfter(span.to, blocks)
      } else if (word === '=' && blocks) {
        if (!lineStarts.has(at)) spaceBefore(at)
        write(span.to, horizontalEnd(span.to), ' ')
      }
    } else if (!structured && !blocks && span.kind === 'keyword') {
      if (actions && word === 'then') {
        clauseIndent = 1 + branches
        lineBefore(at, clauseIndent)
        if (/^\s+(?:if|repeat)(?:\s|$)/.test(masked.slice(span.to))) branches++
      } else if (actions && (word === 'else' || word === 'end') && branches) {
        clauseIndent = branches
        lineBefore(at, clauseIndent)
        if (word === 'end') branches--
      } else if ((actions && (word === 'also' || word === 'look')) || (emitter && emitterSections.has(word))) {
        clauseIndent = 1
        lineBefore(at, clauseIndent)
      }
    }
  }
  return [...edits.values()].sort((a, b) => a.from - b.from)
    .filter(({ from, to, insert }) => raw.slice(from, to) !== insert)
    .map(({ from, to, insert }) => ({ from, to, insert }))

  function isSpace(at: number) {
    return /\s/.test(raw[at] ?? '') || raw[at] === '\\' && masked[at] === ' '
  }

  function horizontalEnd(from: number) {
    while (/[ \t]/.test(raw[from] ?? '')) from++
    return from
  }

  function spaceBefore(at: number) {
    let from = at
    while (from > first! && /[ \t]/.test(raw[from - 1])) from--
    write(from, at, ' ')
  }

  function lineBefore(at: number, depth: number) {
    let from = at
    while (from > first! && isSpace(from - 1)) from--
    if (from === first) return
    const gap = raw.slice(from, at)
    const marker = continuation && (!gap.includes('\n') || gap.includes('\\')) ? ' \\' : ''
    write(from, at, marker + newline + '  '.repeat(Math.max(depth, 0)), 1)
  }

  function breakAfter(at: number, depth: number) {
    let next = horizontalEnd(at)
    while (raw[next] === ';') next = horizontalEnd(next + 1)
    // Keep a comment attached to its statement when they share a line.
    const comment = /^(?:\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)/.exec(raw.slice(next))
    if (comment) next += comment[0].length
    while (next < last && isSpace(next)) next++
    if (next < last) lineBefore(next, depth + clauseIndent)
  }

  function write(from: number, to: number, insert: string, priority = 0) {
    if ((edits.get(from)?.priority ?? 0) <= priority) edits.set(from, { from, to, insert, priority })
  }
}
