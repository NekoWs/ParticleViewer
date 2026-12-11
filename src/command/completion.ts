import { textureCandidates } from '../assets/texture-reference.ts'
import { inheritedEmitterCompletion } from './emitter-completion.ts'
import { expressionDraftNames } from './expression.ts'
import { formulaCompletionNames, formulaComponents, formulaMathMembers, formulaMethods, formulaTokens,
  type FormulaInspection } from './formula.ts'
import { type CommandIssue, type CompletionKind, type HintContext, type NameCatalog } from './input.ts'
import { formulaAt, parseSingle, splitCommands } from './parse.ts'

export type Candidate = { label: string; insert: string; kind: CompletionKind; frames?: number; hintContext?: HintContext; replacement?: string }
export type CommandCompletion = { from: number; to: number; options: Candidate[] }

const formulaIdentifier = /^[A-Za-z_]\w*$/
const vectorMembers = [...Object.keys(formulaComponents), ...formulaMethods]
const sampleMembers = ['localIndex', 'normal', 'uv', 'hasUv', 'face', 'area']
const indexedMembers = ['index', 'u', 'count']
const indexedSampleMembers = [...indexedMembers, 'ordinal']
const oldInputs: Readonly<Record<string, string>> = {
  i: 'sample.ordinal', n: 'sample.count', u: 'sample.u', t: 'time.ms', dt: 'time.deltaTicks',
  age: 'particle.ageTicks', life: 'particle.lifeTicks', progress: 'particle.progress',
  scale: 'particle.scale', glow: 'particle.glow', light: 'particle.light',
  PI: 'math.pi', E: 'math.e', TAU: 'math.tau', HALF_PI: 'math.halfPi', QUARTER_PI: 'math.quarterPi',
  DEG2RAD: 'math.deg2rad', RAD2DEG: 'math.rad2deg',
}

export function formulaDraftCompletion(source: string, target: FormulaInspection, draft: string, caret: number,
  explicit = false): CommandCompletion | undefined {
  const context = inheritedEmitterCompletion(source, target, target.completion ?? formulaAt(source, target.from)?.completion)
  const tokens = formulaTokens(draft)
  const current = tokens.find(token => token.from < caret && token.to >= caret)
  if (current?.text.startsWith('//') ||
      current?.text.startsWith('/*') && (current.to > caret || !current.text.endsWith('*/')) ||
      current?.text.startsWith('"') && (current.to > caret || !validString(current.text))) return

  const before = draft.slice(0, caret)
  const locals = new Set([
    ...(target.curveContext?.bindings ?? []).map(([name]) => name),
    ...target.curveContext?.unavailable ?? [],
    ...context?.repeatAliases ?? [],
    ...target.assigned ? expressionDraftNames(draft, caret) : [],
  ])
  const placeholder = /\{([A-Za-z0-9_.:-]*)$/.exec(before)
  const finish = (from: number, to: number, fragment: string, names: readonly string[], namespace = '') => {
    const prefix = fragment.toLowerCase()
    const options = [...new Set(names)].filter(name => name.toLowerCase().startsWith(prefix) &&
      (name !== fragment || to > caret))
      .map(insert => ({ label: namespace ? namespace + '.' + insert : insert, insert, kind: 'formula' as const,
        hintContext: context?.hintContext,
        replacement: namespace || target.completion && context !== target.completion || locals.has(insert)
          ? undefined : deprecatedReplacement(insert, context) }))
    return options.length ? { from, to, options } : undefined
  }
  if (placeholder && context?.placeholders.length) {
    const tail = /^[A-Za-z0-9_.:-]*\}?/.exec(draft.slice(caret))![0]
    return finish(placeholder.index, caret + tail.length, placeholder[0], context.placeholders.map(name => '{' + name + '}'))
  }

  const identifier = current && formulaIdentifier.test(current.text) ? current :
    tokens.find(token => token.from === caret && formulaIdentifier.test(token.text))
  const from = identifier?.from ?? caret
  const to = identifier?.to ?? caret
  const fragment = draft.slice(from, caret)
  const prior = tokens.filter(token => token.to <= from && !token.text.startsWith('//') && !token.text.startsWith('/*'))
  const names = context?.names ?? []
  if (prior.at(-1)?.text === '.') {
    const parts: string[] = []
    for (let i = prior.length - 2; i >= 0 && formulaIdentifier.test(prior[i].text); i -= 2) {
      parts.unshift(prior[i].text)
      if (prior[i - 1]?.text !== '.') break
    }
    const namespace = parts.join('.')
    const members = formulaMemberNames(namespace, names, context, target.label)
    return finish(from, to, fragment, members, namespace)
  }
  if (!fragment && (!explicit || current && current.to > caret)) return
  return finish(from, to, fragment, formulaCompletionNames([
    ...names, ...(target.assigned ? expressionDraftNames(draft, from) : []),
  ]))
}

function validString(token: string) {
  try { JSON.parse(token); return true } catch { return false }
}

function formulaMemberNames(namespace: string, names: readonly string[], context: FormulaInspection['completion'], label?: string): readonly string[] {
  if (namespace === 'math') return formulaMathMembers()
  const root = namespace.split('.')[0]
  if (!names.includes(root)) return []
  if (context?.repeatAliases?.includes(namespace)) return indexedMembers
  switch (namespace) {
    case 'time': return ['ms', 's', ...(names.includes('dt') ? ['deltaTicks'] : [])]
    case 'particle': return ['ageTicks', 'lifeTicks', 'progress', 'scale', 'glow', 'light']
    case 'path': return ['u']
    case 'sample':
      if (context?.hintContext === 'compose' && label === 'where') return [...indexedSampleMembers, 'pos']
      if (context?.hintContext === 'compose' || context?.hintContext === 'draw') return indexedSampleMembers
      if (names.includes('t') && !names.includes('i')) return ['u']
      return names.includes('particle') ? [...indexedSampleMembers, ...sampleMembers] : indexedSampleMembers
    case 'pos': case 'color': case 'velocity': case 'acceleration':
    case 'initial.pos': case 'seed.pos': case 'world.pos': case 'field.acceleration': case 'sample.normal':
      return vectorMembers
    case 'initial': case 'seed': case 'world': return ['pos']
    case 'field': return ['acceleration']
    case 'sample.pos': return label === 'where' ? ['x', 'y', 'z', ...formulaMethods] : []
    case 'sample.uv': return ['u', 'v']
    default: return []
  }
}

function deprecatedReplacement(name: string, context: FormulaInspection['completion']) {
  if (!Object.hasOwn(oldInputs, name)) return undefined
  const replacement = oldInputs[name]
  const split = replacement.indexOf('.')
  return formulaMemberNames(replacement.slice(0, split), context?.names ?? [], context).includes(replacement.slice(split + 1))
    ? replacement : undefined
}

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
  const before = text.slice(0, cursor)
  if (before.includes('{') || /\bcurve\b/.test(before)) parseSingle(before, (values, kind, _, from, hintContext) => {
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
  const formulaNamespace = /(?:^|[^\w.])math\s*\.\s*\w*$/.test(prefix) ? 'math.' : ''
  const fragmentInFormula = formulaFragment(prefix, Boolean(formulaNamespace))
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
    const formulaCandidate = kind === 'formula'
    if (formulaCandidate) formula = true
    const fragment = formulaCandidate ? fragmentInFormula : prefix.toLowerCase()
    if (fragment === undefined) return
    let candidates = values
    if (formulaCandidate) candidates = formulaNamespace ? formulaMathMembers() : [...values, 'math']
    for (const value of candidates) {
      if (!value.toLowerCase().startsWith(fragment.toLowerCase()) || value === fragment && to === cursor || options.has(value)) continue
      if (!prefix && value === 'pdraw' && options.has('/pdraw')) continue
      options.set(value, { label: formulaCandidate ? formulaNamespace + value : value, insert: value, kind, hintContext })
    }
  })
  if (!options.size) return
  if (formula && [...options.values()].every(option => option.kind === 'formula')) {
    const fragment = fragmentInFormula ?? ''
    const rest = /^\w*/.exec(text.slice(cursor))?.[0].length ?? 0
    return { from: caret - fragment.length, to: caret + rest, options: [...options.values()] }
  }
  return { from: start + from, to: start + to, options: [...options.values()] }
}

const reservedNames: Record<NameCatalog, string[]> = {
  group: ['list', 'clear_all'], pointset: [], template: ['list', 'inspect', 'delete'], program: [],
  emitterGroup: [],
  emitter: ['apply', 'edit', 'impulse', 'inspect', 'list', 'motion', 'remove_selected'],
}

function availableNames(chunks: ReturnType<typeof splitCommands>, kind: NameCatalog) {
  const names = new Set<string>()
  for (const { source } of chunks) {
    const command = parseSingle(source).command
    if (!command || command.dryrun) continue
    if (kind === 'group' && command.kind === 'draw' && command.name) names.add(command.name)
    else if (kind === 'emitterGroup' && command.kind === 'emitter') command.groups.forEach(group => names.add(group))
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

function formulaFragment(prefix: string, member: boolean) {
  if (prefix.length > 1 && /[^\\]"$/.test(prefix)) return
  return /[A-Za-z_]\w*$/.exec(prefix)?.[0] ?? (prefix === '' || prefix === '"' || member ? '' : undefined)
}

export function isPendingCompletion(source: string, issue: CommandIssue) {
  if (issue.kind !== 'error' || issue.offset >= source.length) return false
  const token = source.slice(issue.offset)
  if (!token || /\s/.test(token)) return false
  return Boolean(commandCompletion(source, source.length)?.options.some(option =>
    option.kind !== 'formula' && option.insert.toLowerCase().startsWith(token.toLowerCase()) && option.insert.length > token.length))
}
