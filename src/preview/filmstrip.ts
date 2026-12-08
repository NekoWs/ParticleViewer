import { decimal } from '../command/input.ts'

export const DEFAULT_FILMSTRIP_SAMPLES = 8
export const MAX_FILMSTRIP_SAMPLES = 30

export type FilmstripSampling = { mode: 'count'; count: number } | { mode: 'interval'; interval: number }
  | { mode: 'times'; times: number[] }

type FilmstripProblem = 'count' | 'interval' | 'times' | 'limit' | 'outside'

export class FilmstripIssue extends Error {
  readonly kind: FilmstripProblem

  constructor(kind: FilmstripProblem, message: string) {
    super(message)
    this.kind = kind
  }
}

export function parseFilmstripTimes(value: string) {
  const items = value.split(/[,，]/)
  if (items.length > MAX_FILMSTRIP_SAMPLES) throw sampleLimit()
  return items.map(item => {
    const text = item.trim()
    const time = Number(text)
    if (!decimal.test(text) || !Number.isFinite(time)) {
      throw new FilmstripIssue('times', 'Enter a comma-separated list of timestamps in seconds.')
    }
    return time
  })
}

function sampleLimit() {
  return new FilmstripIssue('limit', `A filmstrip can contain at most ${MAX_FILMSTRIP_SAMPLES} frames.`)
}

// Callers supply a validated timeline range in seconds.
export function filmstripTimes(start: number, end: number, sampling: FilmstripSampling): number[] {
  const span = end - start
  switch (sampling.mode) {
    case 'count': {
      const { count } = sampling
      if (!Number.isInteger(count) || count < 1 || count > MAX_FILMSTRIP_SAMPLES) {
        throw new FilmstripIssue('count', `Choose a frame count from 1 to ${MAX_FILMSTRIP_SAMPLES}.`)
      }
      return Array.from({ length: count }, (_, index) => start + index * span / count)
    }
    case 'interval': {
      const { interval } = sampling
      if (!Number.isFinite(interval) || interval <= 0) {
        throw new FilmstripIssue('interval', 'Choose a positive filmstrip interval in seconds.')
      }
      const steps = span / interval
      const nearest = Math.round(steps)
      // Compare on the timeline because subtracting a large start can lose precision.
      const onStep = nearest > 0 && Math.abs(start + nearest * interval - end) <= 4 * Number.EPSILON * end
      const last = onStep ? nearest : Math.floor(steps)
      if (last >= MAX_FILMSTRIP_SAMPLES) throw sampleLimit()
      return Array.from({ length: last + 1 }, (_, index) => index === last && onStep ? end : start + index * interval)
    }
    case 'times': {
      if (sampling.times.length > MAX_FILMSTRIP_SAMPLES) throw sampleLimit()
      if (!sampling.times.length) throw new FilmstripIssue('times', 'Enter at least one timestamp.')
      const lower = start - 4 * Number.EPSILON * start
      const upper = end + 4 * Number.EPSILON * end
      return sampling.times.map(time => {
        if (!Number.isFinite(time) || time < lower || time > upper) {
          throw new FilmstripIssue('outside', `Choose timestamps between ${start} and ${end} seconds.`)
        }
        return Math.max(start, Math.min(time, end))
      })
    }
  }
}
