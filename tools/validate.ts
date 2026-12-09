import { CommandIssue, MAX_DRAW_MEMBERS, MAX_PROGRAM_MEMBERS, type Vec3 } from '../src/command/input.ts'
import type { LocalOperation } from '../src/command/local.ts'
import type { PointResolver } from '../src/command/morph.ts'
import type { ParsedCommand } from '../src/command/parse.ts'
import { composeDrawSampleCount } from '../src/preview/emission.ts'
import { sampleFigure } from '../src/preview/geometry.ts'
import { TICKS_PER_SECOND } from '../src/preview/model.ts'
import { pointSetOperation } from '../src/preview/pointsets.ts'
import { QueryStorage } from '../src/preview/query-storage.ts'

export function drawStats(parsed: ParsedCommand) {
  const entries = parsed.kind === 'sequence' ? parsed.commands : [{ command: parsed, start: 0 }]
  const pointSets = new Map<string, Vec3[]>()
  const storage = new QueryStorage()
  const unresolved = new Set<string>()
  const missingResource = Symbol()
  const resolve: PointResolver = target => {
    if (target.kind !== 'pointset' || unresolved.has(target.name)) throw missingResource
    const points = pointSets.get(target.name)
    if (!points) throw new CommandIssue('issue.localName', 0, { name: target.name })
    return points
  }
  let drawCount = 0
  let knownPoints = 0
  let pointCountComplete = true
  let maxLife = 0
  let unboundedLife = false

  for (const { command, start } of entries) {
    try {
      if (command.kind === 'pointset') updatePointSet(command)
      if (command.kind === 'compose') {
        for (const emitter of command.emitters) {
          let count: number | undefined
          try { count = composeDrawSampleCount(emitter, resolve) }
          catch (error) { if (error !== missingResource) throw error }
          record(count, emitter.life)
        }
        drawCount += command.emitters.length
      }
      if (command.kind !== 'draw') continue
      drawCount++
      const limit = command.actions.length ? MAX_PROGRAM_MEMBERS : MAX_DRAW_MEMBERS
      let count = 0
      for (const figure of command.figures) {
        let points: number | undefined
        try {
          if (figure.shape !== 'text') points = sampleFigure(figure, command.pivot, resolve, limit - count).length
        } catch (error) {
          if (error !== missingResource) throw error
        }
        record(points, figure.life)
        count += points ?? 0
      }
    } catch (error) {
      if (!(error instanceof CommandIssue)) throw error
      throw new CommandIssue(error.key, start + error.offset, error.args, error.kind)
    }
  }

  return {
    drawCount,
    expandedPoints: pointCountComplete ? knownPoints : null,
    maxLifeSeconds: drawCount && !unboundedLife ? maxLife / TICKS_PER_SECOND : null,
    unboundedLife,
  }

  function record(points: number | undefined, life: number) {
    if (points === undefined) pointCountComplete = false
    else knownPoints += points
    if (life < 0) unboundedLife = true
    else maxLife = Math.max(maxLife, life)
  }

  function updatePointSet(command: Extract<LocalOperation, { kind: 'pointset' }>) {
    if (command.op === 'list' || command.op === 'inspect') return
    if (command.op === 'query_segment') {
      if (!pointSets.has(command.source) && !unresolved.has(command.source)) {
        throw new CommandIssue('issue.localName', command.offset, { name: command.source })
      }
      storage.write(command.storage, command.path, [], command.offset)
      return
    }
    if (command.op === 'delete') {
      if (!command.dryrun) { pointSets.delete(command.name); unresolved.delete(command.name) }
      return
    }
    try {
      if (command.op === 'define' && command.target.kind === 'text' ||
        'source' in command && unresolved.has(command.source) ||
        'other' in command && unresolved.has(command.other)) throw missingResource
      pointSetOperation(command, pointSets, resolve)
      if (!command.dryrun) unresolved.delete(command.name)
    } catch (error) {
      if (error !== missingResource) throw error
      if (!command.dryrun) { pointSets.delete(command.name); unresolved.add(command.name) }
    }
  }
}
