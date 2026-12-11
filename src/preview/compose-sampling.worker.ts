import { COMPOSE_SAMPLE_STRIDE, writeComposeSamples } from '../command/compose.ts'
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
      values.fill(NaN)
      writeComposeSamples(job.emitter, job.count, tick * 50, values, job.selection)
      return values
    } catch { /* The preview reports errors at the requested tick using its synchronous evaluator. */ }
  })
  self.postMessage({ tick, buffers } satisfies ComposeSamplingResult,
    { transfer: buffers.flatMap(values => values ? [values.buffer] : []) })
}
