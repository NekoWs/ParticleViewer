import { chatCommand, CommandInput, CommandIssue, type ArgumentSink, type CompletionSink, type Span } from './input.ts'
import { parseDraw, type DrawCommand, type ProgramTemplate } from './draw.ts'
import { parseEmitter, type EmitterCommand } from './emitter.ts'
import { parseCompose, type ComposeCommand } from './compose.ts'
import { assignmentStart, type FormulaInspection } from './formula.ts'
import { emitterControls, localVerbs, parseCamera, parseEmitterControl, parseLocal, parseRuntime, type LocalOperation, type LocalVerb } from './local.ts'

export type Command = DrawCommand | EmitterCommand | ComposeCommand | LocalOperation
export type ParsedCommand = Command | { kind: 'sequence'; commands: CommandEntry[] }
export type CommandEntry = { command: Command; start: number }
export interface ParseResult {
  command?: ParsedCommand
  issue?: CommandIssue
  spans: Span[]
  formulas: FormulaInspection[]
  warnings: string[]
  statementEnds?: number[]
}

export function parseCommand(source: string): ParseResult {
  const chunks = splitCommands(source)
  if (chunks.length === 1) return parseSingle(chunks[0].source)
  const spans: Span[] = []
  const formulas: FormulaInspection[] = []
  const warnings = new Set<string>()
  const commands: CommandEntry[] = []
  const templateParameters = new Map<string, ProgramTemplate['parameters']>()
  for (const chunk of chunks) {
    const parsed = parseSingle(chunk.source, undefined, templateParameters, undefined, undefined, chunk.start)
    for (const span of parsed.spans) spans.push({ ...span, from: span.from + chunk.start, to: span.to + chunk.start })
    for (const formula of parsed.formulas) formulas.push({ ...formula, from: formula.from + chunk.start, to: formula.to + chunk.start })
    parsed.warnings.forEach(warning => warnings.add(warning))
    if (parsed.issue) {
      const issue = new CommandIssue(parsed.issue.key, parsed.issue.offset + chunk.start, parsed.issue.args, parsed.issue.kind)
      return { spans, formulas, issue, warnings: [...warnings] }
    }
    if (parsed.command) {
      commands.push({ command: parsed.command, start: chunk.start })
      rememberTemplate(parsed.command, templateParameters)
    }
  }
  return { spans, formulas, warnings: [...warnings], command: { kind: 'sequence', commands } }
}

export function rememberTemplate(command: Command, parameters: Map<string, ProgramTemplate['parameters']>) {
  if (command.kind === 'template' && command.op === 'define' && !command.dryrun) {
    parameters.set(command.name, command.template.parameters)
  }
}

type BlockRange = { from: number; to: number }
export function splitCommands(source: string, forChat = false, structure?: { blocks: BlockRange[]; comments: BlockRange[] }) {
  const starts = [{ start: 0, joinedLines: new Set<number>() }]
  let quoted = false
  let line = 0
  let continuation = -1
  let blockDepth = 0
  let structured = false
  let commentEnd = 0
  const comment = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*/y
  const input = source.split('')
  const openBlocks: BlockRange[] = []
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (i === line) {
      const joined = quoted || blockDepth > 0 || continuation === i
      if (joined) starts.at(-1)!.joinedLines.add(i)
      if (!quoted && !blockDepth) {
        const newline = source.indexOf('\n', i)
        const end = newline < 0 ? source.length : newline
        const text = source.slice(i, end)
        if (/^\s*#/.test(text)) {
          for (let j = i; j < end; j++) input[j] = ' '
          i = end - 1
          continue
        }
        if (i > 0 && !joined && /^\s*\/?(?:pdraw|execute)(?:\s|$)/.test(text)) {
          starts.push({ start: i, joinedLines: new Set<number>() })
        }
        if (/^\s*\/?pdraw\s+particle\s+compose(?:\s|$)/.test(text)) structured = true
        else if (/^\s*\/?pdraw\s+particle\s+emitter\s+(?:"[A-Za-z0-9_.:-]+"|[A-Za-z0-9_.:-]+)\s+at\s+[^\s{}]+\s+[^\s{}]+\s+[^\s{}]+\s+\{/.test(source.slice(i))) structured = true
        else if (!joined && /^\s*\/?(?:pdraw|execute)(?:\s|$)/.test(text)) structured = false
      }
    }
    if (blockDepth && !quoted && char === '/' && i >= commentEnd) {
      comment.lastIndex = i
      if (comment.test(source)) {
        commentEnd = comment.lastIndex
        if (source[i + 1] === '*') structure?.comments.push({ from: i, to: commentEnd })
      }
    }
    if (i < commentEnd) {
      if (char === '\n') line = i + 1
      else if (forChat) input[i] = ' '
    } else if (!quoted && char === '{' && (blockDepth || structured || assignmentStart.test(source.slice(i)))) {
      blockDepth++
      if (structure) {
        const block = { from: i + 1, to: source.length }
        structure.blocks.push(block)
        openBlocks.push(block)
      }
    } else if (!quoted && char === '}' && blockDepth) {
      const block = openBlocks.pop()
      if (block) block.to = i
      blockDepth--
    }
    else if (char === '\\' && quoted && i + 1 < source.length && source[i + 1] !== '\n') i++
    else if (char === '\\' && !quoted) {
      const newline = /^[\t ]*\r?\n/.exec(source.slice(i + 1))?.[0]
      if (newline) {
        continuation = i + 1 + newline.length
        input[i] = ' ' // Keep offsets aligned with the editor.
      }
    } else if (char === '"') quoted = !quoted
    else if (char === '\n') line = i + 1
  }
  const masked = input.join('')
  if (starts.length > 1 && !masked.slice(0, starts[1].start).trim()) {
    starts[1].start = 0
    starts.shift()
  }
  return starts.map(({ start, joinedLines }, i) => ({ start, joinedLines, source: masked.slice(start, starts[i + 1]?.start) }))
}

export function copyCommands(source: string) {
  const templateParameters = new Map<string, ProgramTemplate['parameters']>()
  const chunks = splitCommands(source)
  return splitCommands(source, true).map((chunk, index) => {
    const blocks: CommandInput['blockBreaks'] = []
    const { command } = parseSingle(chunks[index].source, undefined, templateParameters, blocks)
    if (!command) return chatCommand(chunk.source)
    rememberTemplate(command, templateParameters)
    const parts: string[] = []
    let cursor = 0
    for (const { from, to, text } of blocks) {
      parts.push(chunk.source.slice(cursor, from), text)
      cursor = to
    }
    parts.push(chunk.source.slice(cursor))
    return chatCommand(parts.join(''))
  }).filter(Boolean).join('\n')
}

const roots = ['draw', 'particle', 'camera', 'runtime', 'texture', 'help', 'animation', 'light']
const particleRoots = ['draw', 'emitter', 'compose', ...localVerbs, 'help', 'bind', 'unbind']

export function parseSingle(source: string, completions?: CompletionSink,
  templateParameters?: ReadonlyMap<string, ProgramTemplate['parameters']>,
  blockBreaks?: CommandInput['blockBreaks'], reportArgument?: ArgumentSink, documentOffset = 0): Omit<ParseResult, 'command'> & { command?: Command } {
  const input = new CommandInput(source, {}, completions, blockBreaks, reportArgument)
  input.documentOffset = documentOffset
  const warnings = new Set<string>()
  try {
    input.suggest(['/pdraw', 'pdraw'])
    if (input.done) input.fail('issue.empty', {}, 0, 'incomplete')
    if (input.take('/execute') || input.take('execute')) {
      const offset = input.last
      if (!input.take('as')) input.fail('issue.worldCommand', { token: 'execute' }, offset, 'unsupported')
      input.value('arg.name')
      if (!input.take('run') || !input.take('pdraw') || !input.take('camera')) {
        input.fail('issue.worldCommand', { token: 'execute' }, offset, 'unsupported')
      }
      return { command: parseCamera(input), spans: input.spans, formulas: input.formulas, warnings: [] }
    }
    if (!input.take('/pdraw') && !input.take('pdraw')) {
      if (['/pdraw', 'pdraw'].some(word => word.startsWith(source.trim()))) input.fail('issue.root', {}, source.length, 'incomplete')
      input.fail('issue.root', {}, input.cursor)
    }
    input.suggest(roots)
    if (input.take('animation')) input.fail('issue.animation', {}, input.last, 'unsupported')
    let command: Command
    if (input.take('draw')) command = parseDraw(input, true, warnings)
    else if (input.take('camera')) command = parseCamera(input)
    else if (input.take('runtime')) command = parseRuntime(input)
    else if (input.take('texture')) {
      input.expect('reload')
      command = { kind: 'textureReload', offset: input.last, dryrun: input.finish() }
    } else if (input.take('help')) {
      const offset = input.last
      while (!input.done) input.value('arg.name')
      command = { kind: 'help', offset, dryrun: false }
    }
    else if (input.take('particle')) {
      input.suggest(particleRoots)
      if (input.take('draw')) command = parseDraw(input, false, warnings)
      else if (input.take('compose')) command = parseCompose(input, warnings)
      else if (input.take('emitter')) {
        input.suggest(emitterControls)
        command = emitterControls.some(control => control === input.peek()) ? parseEmitterControl(input) : parseEmitter(input, warnings)
      } else if (localVerbs.includes(input.peek() as LocalVerb)) {
        command = parseLocal(input, input.choice(localVerbs), warnings, templateParameters)
      } else if (input.done) return input.expectMore('draw/emitter/compose')
      else if (input.take('help')) {
        command = { kind: 'help', offset: input.last, dryrun: input.finish() }
      } else if (particleRoots.includes(input.peek())) return input.fail('issue.worldCommand', { token: input.peek() }, input.cursor, 'unsupported')
      else return input.fail('issue.unknownCommand', {}, input.cursor)
    } else if (input.done) return { spans: input.spans, formulas: input.formulas, warnings: [], issue: new CommandIssue('issue.empty', source.length, {}, 'incomplete') }
    else if (input.peek() === 'light') return input.fail('issue.worldCommand', { token: input.peek() }, input.cursor, 'unsupported')
    else return input.fail('issue.unknownCommand', {}, input.cursor)
    return { command, spans: input.spans, formulas: input.formulas, warnings: [...warnings], statementEnds: input.statementEnds }
  } catch (error) {
    if (!(error instanceof CommandIssue)) throw error
    return { issue: error, spans: input.spans, formulas: input.formulas, warnings: [...warnings], statementEnds: input.statementEnds }
  }
}

export function formulaAt(source: string, position: number) {
  return parsedFormulaAt(source, position)?.formula
}

export function parseCommandAt(source: string, position: number, reportArgument?: ArgumentSink) {
  const chunks = splitCommands(source)
  const index = chunks.findLastIndex(command => command.start <= position)
  const chunk = chunks[index]
  if (!chunk) return
  const templateParameters = new Map<string, ProgramTemplate['parameters']>()
  if (/^\s*\/?pdraw\s+particle\s+use\b/.test(chunk.source)) {
    for (const previous of chunks.slice(0, index)) {
      if (!/^\s*\/?pdraw\s+particle\s+template\b/.test(previous.source)) continue
      const { command } = parseSingle(previous.source)
      if (command) rememberTemplate(command, templateParameters)
    }
  }
  const offsetArgument: ArgumentSink | undefined = reportArgument &&
    ((label, from, to) => reportArgument(label, from + chunk.start, to + chunk.start))
  return { ...chunk, parsed: parseSingle(chunk.source, undefined, templateParameters, undefined, offsetArgument) }
}

function parsedFormulaAt(source: string, position: number) {
  const chunk = parseCommandAt(source, position)
  if (!chunk) return
  const positionInChunk = position - chunk.start
  const formula = chunk.parsed.formulas.find(formula => formula.from <= positionInChunk && formula.to > positionInChunk)
  return {
    formula: formula && { ...formula, from: formula.from + chunk.start, to: formula.to + chunk.start },
    issue: chunk.parsed.issue,
  }
}

export type FormulaDraft = { insert: string; formula?: FormulaInspection; issue?: CommandIssue }

export function compileFormulaDraft(source: string, target: FormulaInspection, draft: string): FormulaDraft {
  const escapes: Record<string, string> = { '"': '\\"', '\\': '\\\\', '\n': '\\n', '\t': '\\t' }
  const quote = source[target.from] === '"' || !draft || /[\s"\\]/.test(draft)
  const insert = target.inBlock ? draft.trim() : quote ? '"' + draft.replace(/["\\\n\t]/g, char => escapes[char]) + '"' : draft
  const parsed = parsedFormulaAt(source.slice(0, target.from) + insert + source.slice(target.to), target.from)
  if (target.inBlock && parsed?.formula && parsed.formula.to !== target.from + insert.length) {
    return { insert, issue: new CommandIssue('issue.formula', parsed.formula.to, { token: '…' }) }
  }
  return { insert, formula: parsed?.formula, issue: parsed?.issue }
}
