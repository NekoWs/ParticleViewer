import type { ParsedCommand } from '../command/parse.ts'
import { drawing } from './drawing.ts'
import { emission } from './emission.ts'

export const createPreview = (command: ParsedCommand) => command.kind === 'draw' ? drawing(command) : emission(command)
