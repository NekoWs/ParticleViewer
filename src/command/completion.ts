import { textureCandidates } from '../assets/texture-reference.ts'
import { type CommandIssue, type CompletionKind, type HintContext, type NameCatalog } from './input.ts'
import { parseSingle, splitCommands } from './parse.ts'

export type Candidate = { label: string; insert: string; kind: CompletionKind; frames?: number; hintContext?: HintContext }
export type CommandCompletion = { from: number; to: number; options: Candidate[] }

export function commandCompletion(source: string, caret: number, textures: ReadonlyMap<string, number> = new Map()): CommandCompletion | undefined {
  const lineStart = source.lastIndexOf('\n', caret - 1) + 1
  const line = source.slice(lineStart, source.indexOf('\n', caret) < 0 ? source.length : source.indexOf('\n', caret))
  if (/^\s*#/.test(line)) return
  const chunks = splitCommands(source)
  const chunk = chunks.findLast(chunk => chunk.start <= caret)
  if (!chunk) return
  const root = lineStart > chunk.start && !chunk.joinedLines.has(lineStart) && /^\s*\/?p(?:d(?:r(?:a(?:w)?)?)?)?$/i.test(line)
  const start = root ? lineStart : chunk.start
  const text = root ? line : chunk.source
  const cursor = caret - start
  const assignmentOptions = new Map<string, Candidate>()
  let assignmentFrom = cursor
  let assignmentTo = cursor
  if (text.slice(0, cursor).includes('{')) parseSingle(text.slice(0, cursor), (values, kind, _, from, hintContext) => {
    if (from === undefined) return
    assignmentFrom = from
    assignmentTo = cursor + (kind === 'formula' ? /^\w*/ : /^[\w.]*/).exec(text.slice(cursor))![0].length
    const prefix = text.slice(from, cursor).toLowerCase()
    for (const value of values) {
      if (value.toLowerCase().startsWith(prefix) && (value !== text.slice(from, cursor) || assignmentTo > cursor)) {
        assignmentOptions.set(value, { label: value, insert: value, kind, hintContext })
      }
    }
  })
  if (assignmentOptions.size) {
    return { from: start + assignmentFrom, to: start + assignmentTo, options: [...assignmentOptions.values()] }
  }
  const token = [...text.matchAll(/"(?:\\[\s\S]|[^"\\])*(?:"|$)|[^\s"]+/g)]
    .find(entry => entry.index <= cursor && entry.index + entry[0].length >= cursor)
  const from = token?.index ?? cursor
  const to = token ? from + token[0].length : cursor
  const prefix = text.slice(from, cursor)
  const options = new Map<string, Candidate>()
  let formula = false
  parseSingle(text.slice(0, from), (values, kind, names, explicitFrom, hintContext) => {
    if (explicitFrom !== undefined) return
    if (kind === 'texture') {
      for (const item of textureCandidates(prefix, textures)) {
        if (item.apply !== prefix || to > cursor) options.set(item.apply, { label: item.label, insert: item.apply, kind, frames: item.frames })
      }
      return
    }
    if (names) {
      for (const label of availableNames(chunks.filter(chunk => chunk.start < start), names)) {
        const insert = prefix.startsWith('"') || reservedNames[names].includes(label) ? '"' + label + '"' : label
        if (label.toLowerCase().startsWith(prefix.replace(/^"/, '').toLowerCase()) && (insert !== prefix || to > cursor)) {
          options.set(insert, { label, insert, kind })
        }
      }
      return
    }
    if (kind === 'formula') formula = true
    const fragment = kind === 'formula' ? formulaFragment(prefix) : prefix.toLowerCase()
    if (fragment === undefined) return
    for (const value of values) {
      if (!value.toLowerCase().startsWith(fragment.toLowerCase()) || value === fragment && to === cursor || options.has(value)) continue
      if (!prefix && value === 'pdraw' && options.has('/pdraw')) continue
      options.set(value, { label: value, insert: value, kind, hintContext })
    }
  })
  if (!options.size) return
  if (formula && [...options.values()].every(option => option.kind === 'formula')) {
    const fragment = formulaFragment(prefix) ?? ''
    const rest = /^\w*/.exec(text.slice(cursor))?.[0].length ?? 0
    return { from: caret - fragment.length, to: caret + rest, options: [...options.values()] }
  }
  return { from: start + from, to: start + to, options: [...options.values()] }
}

const reservedNames: Record<NameCatalog, string[]> = {
  group: ['list', 'clear_all'], pointset: [], template: ['list', 'inspect', 'delete'], program: [],
  emitter: ['apply', 'edit', 'inspect', 'list', 'motion', 'remove_selected'],
}

function availableNames(chunks: ReturnType<typeof splitCommands>, kind: NameCatalog) {
  const names = new Set<string>()
  for (const { source } of chunks) {
    const command = parseSingle(source).command
    if (!command || command.dryrun) continue
    if (kind === 'group' && command.kind === 'draw' && command.name) names.add(command.name)
    else if (kind === 'emitter' && command.kind === 'compose') command.emitters.forEach(emitter => names.add(emitter.name))
    else if (kind === 'emitter' && (command.kind === 'emitter' || command.kind === 'use')) names.add(command.name)
    else if (command.kind === kind && 'op' in command && 'name' in command && command.name) {
      if (command.op === 'define' || command.op === 'create' || command.op === 'reset' ||
        kind === 'pointset' && ['copy', 'transform', 'combine', 'filter', 'sort', 'shuffle'].includes(command.op)) names.add(command.name)
      else if (command.op === 'delete') names.delete(command.name)
    } else if (command.kind === 'control' && command.op === 'delete' && command.target === kind) names.delete(command.name)
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

function formulaFragment(prefix: string) {
  if (prefix.length > 1 && /[^\\]"$/.test(prefix)) return
  return /[A-Za-z_]\w*$/.exec(prefix)?.[0] ?? (prefix === '' || prefix === '"' ? '' : undefined)
}

export function isPendingCompletion(source: string, issue: CommandIssue) {
  if (issue.kind !== 'error' || issue.offset >= source.length) return false
  const token = source.slice(issue.offset)
  if (!token || /\s/.test(token)) return false
  return Boolean(commandCompletion(source, source.length)?.options.some(option =>
    option.kind !== 'formula' && option.insert.toLowerCase().startsWith(token.toLowerCase()) && option.insert.length > token.length))
}
