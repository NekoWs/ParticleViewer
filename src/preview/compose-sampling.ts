import { composeScratchSampleProgram } from '../command/compose.ts'
import type { ParsedCommand } from '../command/parse.ts'

export function composeSamplingJobs(parsed: ParsedCommand) {
  const commands = parsed.kind === 'sequence' ? parsed.commands.map(entry => entry.command) : [parsed]
  return commands.flatMap(command => command.kind === 'compose' && !command.dryrun ? command.emitters.flatMap(emitter => {
    const evaluate = composeScratchSampleProgram(emitter)
    if (!evaluate || emitter.sample.kind !== 'count' || [...emitter.lets.values()].some(formula => formula.usesRandom)) return []
    return [{ emitter, evaluate, count: emitter.sample.count }]
  }) : [])
}

export type ComposeSamplingRequest = { source: string; jobs: { index: number; selection?: Uint32Array }[] } | { tick: number }
export type ComposeSamplingResult = { tick: number; buffers: (Float64Array | undefined)[] }
