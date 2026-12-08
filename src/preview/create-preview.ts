import type { ParsedCommand } from '../command/parse.ts'
import { drawing } from './drawing.ts'
import { emission } from './emission.ts'
import { scenario } from './scenario.ts'
import type { PointResolver } from '../command/morph.ts'

export function createPreview(command: ParsedCommand, resolver?: PointResolver) {
  if (command.kind === 'draw') return drawing(command, resolver)
  if (command.kind === 'emitter' && !command.parent && !command.replacement) return emission(command, resolver)
  return scenario(command.kind === 'sequence' ? command.commands : [{ command, start: 0 }], resolver)
}
