import type { Vec3 } from './input.ts'

type Interval = { lo: number; hi: number; midpoint: number; length: number }
const probeFraction = 0.3819660112501051

function precedes(a: Interval, b: Interval) {
  return a.length === b.length ? a.lo < b.lo : a.length > b.length
}

export function sampleAdaptiveCurve(position: (u: number) => Vec3, maxGap: number, limit: number) {
  return sampleAdaptiveIntervals(curveLengths(position), maxGap, limit)
}

export function sampleAdaptiveCurveEnvelope(position: (copy: number, u: number) => Vec3,
  copies: number, maxGap: number, limit: number) {
  const lengths = Array.from({ length: copies }, (_, copy) => curveLengths(u => position(copy, u)))
  return sampleAdaptiveIntervals((lo, hi, midpoint) => {
    let longest = 0
    for (const length of lengths) longest = Math.max(longest, length(lo, hi, midpoint))
    return longest
  }, maxGap, limit)
}

function curveLengths(position: (u: number) => Vec3) {
  const positions = new Map<number, Vec3>()
  function point(u: number) {
    let value = positions.get(u)
    if (!value) {
      value = position(u)
      positions.set(u, value)
    }
    return value
  }
  function distance(a: Vec3, b: Vec3) {
    const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]
    return Math.sqrt(x * x + y * y + z * z)
  }
  return (lo: number, hi: number, midpoint: number) => {
    const width = hi - lo
    const a = point(lo), b = point(lo + width * probeFraction), c = point(midpoint)
    const d = point(hi - width * probeFraction), e = point(hi)
    return distance(a, b) + distance(b, c) + distance(c, d) + distance(d, e)
  }
}

/** Start with a coarse grid and split the largest estimated arc lengths first. */
function sampleAdaptiveIntervals(estimate: (lo: number, hi: number, midpoint: number) => number,
  maxGap: number, limit: number) {
  const initial = Math.min(33, limit)
  const parameters = Array.from({ length: initial }, (_, i) => i / (initial - 1))
  const gaps: Interval[] = []
  function enqueue(lo: number, hi: number) {
    const midpoint = lo + (hi - lo) * 0.5
    const length = estimate(lo, hi, midpoint)
    if (length <= maxGap) return
    const next = { lo, hi, midpoint, length }
    let index = gaps.length
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (!precedes(next, gaps[parent])) break
      gaps[index] = gaps[parent]
      index = parent
    }
    gaps[index] = next
  }
  function takeLargest() {
    const largest = gaps[0]
    const last = gaps.pop()!
    if (!gaps.length) return largest
    let index = 0
    for (let left = 1; left < gaps.length; left = index * 2 + 1) {
      const right = left + 1
      const child = right < gaps.length && precedes(gaps[right], gaps[left]) ? right : left
      if (!precedes(gaps[child], last)) break
      gaps[index] = gaps[child]
      index = child
    }
    gaps[index] = last
    return largest
  }
  for (let i = 1; i < initial; i++) enqueue(parameters[i - 1], parameters[i])
  let resolutionLimited = false
  while (gaps.length && parameters.length < limit) {
    const { lo, hi, midpoint } = takeLargest()
    if (midpoint <= lo || midpoint >= hi) {
      resolutionLimited = true
      continue
    }
    parameters.push(midpoint)
    enqueue(lo, midpoint)
    enqueue(midpoint, hi)
  }
  return { parameters, limited: resolutionLimited || gaps.length > 0 }
}
