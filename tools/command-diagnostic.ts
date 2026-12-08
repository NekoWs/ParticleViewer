import type { CommandIssue } from '../src/command/input.ts'
import { diagnosticText } from '../src/i18n/diagnostics.ts'

export function commandDiagnostic(issue: CommandIssue, source: string) {
  const message = diagnosticText(issue, 'en')
  const offset = Math.max(0, Math.min(issue.offset, source.length))
  const before = source.slice(0, offset).split(/\r\n|\n/)
  const line = before.length
  const column = before.at(-1)!.replace(/\r$/, '').length + 1
  const lines = source.split(/\r\n|\n/)
  const last = Math.min(line + 1, lines.length)
  const width = String(last).length
  const excerpt: string[] = []
  for (let number = Math.max(1, line - 1); number <= last; number++) {
    const content = lines[number - 1]
    excerpt.push(`${String(number).padStart(width)} | ${content}`)
    if (number === line) {
      const indent = content.slice(0, column - 1).replace(/[^\t]/g, ' ')
      excerpt.push(`${' '.repeat(width)} | ${indent}^`)
    }
  }
  return { key: issue.key, kind: issue.kind, message, offset, line, column, excerpt: excerpt.join('\n') }
}

export function formatDiagnostic(issue: CommandIssue, source: string) {
  const { line, column, message, excerpt } = commandDiagnostic(issue, source)
  return `Line ${line}:${column} ${message}\n${excerpt}`
}
