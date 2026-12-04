import { CommandInput, CommandIssue, type Span } from './input.ts'
import { parseDraw, type DrawCommand } from './draw.ts'
import { parseEmitter, type EmitterCommand } from './emitter.ts'

export type ParsedCommand = DrawCommand | EmitterCommand
export interface ParseResult {
  command?: ParsedCommand
  issue?: CommandIssue
  spans: Span[]
  warnings: string[]
}

export function parseCommand(source: string): ParseResult {
  const input = new CommandInput(source)
  const warnings = new Set<string>()
  try {
    if (input.done) input.fail('issue.empty', {}, 0, 'incomplete')
    if (!input.take('/pdraw') && !input.take('pdraw')) {
      if (['/pdraw', 'pdraw'].some(word => word.startsWith(source.trim()))) input.fail('issue.root', {}, source.length, 'incomplete')
      input.fail('issue.root', {}, input.cursor)
    }
    if (input.take('animation')) input.fail('issue.animation', {}, input.last, 'unsupported')
    let command: ParsedCommand
    if (input.take('draw')) command = parseDraw(input, true, warnings)
    else if (input.take('particle')) {
      if (input.take('draw')) command = parseDraw(input, false, warnings)
      else if (input.take('emitter')) {
        if (['edit', 'list', 'inspect'].includes(input.peek())) input.fail('issue.worldCommand', { token: 'emitter ' + input.peek() }, input.cursor, 'unsupported')
        command = parseEmitter(input, warnings)
      } else if (input.done) return input.expectMore('draw | emitter')
      else return input.fail('issue.worldCommand', { token: input.peek() }, input.cursor, 'unsupported')
    } else if (input.done) return { spans: input.spans, warnings: [], issue: new CommandIssue('issue.empty', source.length, {}, 'incomplete') }
    else return input.fail('issue.worldCommand', { token: input.peek() }, input.cursor, 'unsupported')
    return { command, spans: input.spans, warnings: [...warnings] }
  } catch (error) {
    if (!(error instanceof CommandIssue)) throw error
    return { issue: error, spans: input.spans, warnings: [...warnings] }
  }
}
