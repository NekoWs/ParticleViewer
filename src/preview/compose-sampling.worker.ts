import { COMPOSE_SAMPLE_STRIDE } from '../command/compose.ts'
import type { Vec3 } from '../command/input.ts'
import { parseCommand } from '../command/parse.ts'
import { composeSamplingJobs, type ComposeSamplingRequest, type ComposeSamplingResult } from './compose-sampling.ts'

type Job = ReturnType<typeof composeSamplingJobs>[number]
let jobs: ((Job & { selection?: Uint32Array }) | undefined)[] = []

self.onmessage = ({ data }: MessageEvent<ComposeSamplingRequest>) => {
  if ('source' in data) {
    const command = parseCommand(data.source).command
    const available = command ? composeSamplingJobs(command) : []
    jobs = data.jobs.map(({ index, selection }) => {
      const job = available[index]
      return job && { ...job, selection, count: selection?.length ?? job.count }
    })
    return
  }
  const { tick } = data
  const buffers = jobs.map(job => {
    if (!job || tick >= job.emitter.life) return
    try {
      const values = new Float64Array(job.count * COMPOSE_SAMPLE_STRIDE)
      for (let i = 0; i < job.count; i++) {
        const sample = job.evaluate(job.selection?.[i] ?? i, tick * 50)
        const position = sample.pos as Vec3
        const color = sample.color as Vec3 | undefined
        const offset = i * COMPOSE_SAMPLE_STRIDE
        values[offset] = position[0]
        values[offset + 1] = position[1]
        values[offset + 2] = position[2]
        values[offset + 3] = color?.[0] ?? NaN
        values[offset + 4] = color?.[1] ?? NaN
        values[offset + 5] = color?.[2] ?? NaN
        values[offset + 6] = (sample.alpha as number | undefined) ?? NaN
        values[offset + 7] = (sample.scale as number | undefined) ?? NaN
      }
      return values
    } catch { /* The preview reports errors at the requested tick using its synchronous evaluator. */ }
  })
  self.postMessage({ tick, buffers } satisfies ComposeSamplingResult,
    { transfer: buffers.flatMap(values => values ? [values.buffer] : []) })
}
