import { MAX_POINTSET_POINTS, type CommandInput, type Vec3 } from './input.ts'

export type Coverage = {
  shape: 'line' | 'box' | 'sphere' | 'disc'; center: Vec3; to?: Vec3; radius?: number
  footprint: number; gap?: number; boundary: 'none' | 'include' | 'exclude'; limit: number; offset: number
}

export function readCoverage(input: CommandInput): Coverage {
  input.expect('coverage')
  const shape = input.choice(['line', 'box', 'sphere', 'disc'] as const)
  const offset = input.last
  const center = input.position()
  const options: Coverage = { shape, offset, center, footprint: .2, boundary: 'none', limit: 4096 }
  if (shape === 'line' || shape === 'box') {
    input.expect('to')
    options.to = input.position()
  } else {
    input.expect('radius')
    options.radius = input.number('radius', Number.MIN_VALUE)
  }
  while (!input.done) {
    if (input.take('footprint')) options.footprint = input.number('footprint', Number.MIN_VALUE)
    else if (input.take('max_gap')) options.gap = input.number('max_gap', Number.MIN_VALUE)
    else if (input.take('boundary')) options.boundary = input.choice(['none', 'include', 'exclude'] as const)
    else if (input.take('limit')) options.limit = input.integer('limit', 1, MAX_POINTSET_POINTS)
    else break
  }
  return options
}
