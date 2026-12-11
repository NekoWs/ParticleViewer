import { composeSamplesAreStatic, composeSelectedSamples, useComposeSampleCache } from '../command/compose.ts'
import type { ParsedCommand } from '../command/parse.ts'
import { composeSamplingJobs, type ComposeSamplingRequest, type ComposeSamplingResult } from './compose-sampling.ts'

const sampleBudget = 65_536
const startupTicks = 5
const startupTimeout = 350

export function composePlayback(source: string, command: ParsedCommand, duration: number) {
  if (typeof Worker !== 'function' || duration <= 1) return
  const jobs = composeSamplingJobs(command).map((job, index) => {
    const selection = composeSelectedSamples(job.emitter)
    return { ...job, index, selection, count: selection?.length ?? job.count }
  }).filter(job => job.count && !composeSamplesAreStatic(job.emitter))
  const count = jobs.reduce((sum, job) => sum + job.count, 0)
  if (count < 2048 || count > sampleBudget) return
  const lookahead = Math.max(2, Math.min(8, Math.floor(sampleBudget / count)))
  const workerCount = jobs.length > 1 && count >= 4096 && navigator.hardwareConcurrency >= 4 ? 2 : 1
  const groups = Array.from({ length: workerCount }, () => ({ count: 0, jobs: [] as number[] }))
  for (const index of jobs.map((_, i) => i).sort((a, b) => jobs[b].count - jobs[a].count)) {
    const group = groups.reduce((lightest, next) => next.count < lightest.count ? next : lightest)
    group.jobs.push(index)
    group.count += jobs[index].count
  }
  let first = 1
  let last = 0
  let started = false
  let startDeadline: number | undefined
  const workers = groups.flatMap(group => {
    let worker: Worker
    try { worker = new Worker(new URL('./compose-sampling.worker.ts', import.meta.url), { type: 'module' }) }
    catch { return [] }
    const frames = new Map<number, ComposeSamplingResult['buffers']>()
    for (const [index, job] of group.jobs.entries()) useComposeSampleCache(jobs[job].emitter, tick => frames.get(tick)?.[index])
    let working = false
    let stopped = false
    const request = () => {
      if (working || stopped) return
      let tick = first
      while (tick <= last && frames.has(tick)) tick++
      if (tick > last) return
      working = true
      worker.postMessage({ tick } satisfies ComposeSamplingRequest)
    }
    const dispose = () => {
      stopped = true
      frames.clear()
      worker.terminate()
    }
    worker.onmessage = ({ data }: MessageEvent<ComposeSamplingResult>) => {
      working = false
      if (data.tick >= first - 2 && data.tick <= last) frames.set(data.tick, data.buffers)
      request()
    }
    worker.onerror = dispose
    worker.onmessageerror = dispose
    worker.postMessage({ source, jobs: group.jobs.map(i => {
      const { index, selection } = jobs[i]
      return { index, selection }
    }) } satisfies ComposeSamplingRequest)
    const ready = (through: number) => {
      if (stopped) return true
      for (let tick = first; tick <= through; tick++) if (!frames.has(tick)) return false
      return true
    }
    return [{ request, dispose, frames, ready }]
  })
  if (!workers.length) return
  const resetStart = () => {
    started = false
    startDeadline = undefined
  }
  return {
    prepare(tick: number) {
      const next = Math.floor(tick) + 1
      const end = Math.min(duration - 1, next + lookahead - 1)
      if (next === first && end === last) return
      if (next < first) resetStart()
      first = next
      last = end
      for (const worker of workers) {
        for (const tick of worker.frames.keys()) if (tick < first - 2 || tick > last) worker.frames.delete(tick)
        worker.request()
      }
    },
    ready(time: number) {
      if (!started) {
        startDeadline ??= time + startupTimeout
        const target = Math.min(last, first + startupTicks - 1)
        started = target < first || time >= startDeadline || workers.every(worker => worker.ready(target))
      }
      return started
    },
    resetStart,
    dispose() { for (const worker of workers) worker.dispose() },
  }
}
