import { resourceId } from '../assets/texture-reference.ts'
import { decimal, type CommandInput, type Vec3 } from './input.ts'

export type Field = {
  kind: 'wind' | 'attract' | 'vortex' | 'turbulence'
  name: string
  radius: number
  strength: number
  position: Vec3
  direction: Vec3
  falloff: number
  seed?: number
}
export type FieldOp = { op: 'define'; field: Field } | { op: 'anchor'; name: string; position: Vec3 }
  | { op: 'list' } | { op: 'remove'; name: string }

export function readField(input: CommandInput): FieldOp {
  const op = input.choice(['wind', 'attract', 'vortex', 'turbulence', 'anchor', 'list', 'remove'] as const)
  if (op === 'list') return { op }
  if (op === 'remove') {
    const name = input.value('arg.name')
    if (!/^[a-z0-9_.:/?*-]{1,160}$/.test(name)) input.fail('issue.name')
    return { op, name: resourceId(name) ?? name }
  }
  const raw = input.value('arg.name')
  const name = resourceId(raw)
  if (!name) return input.fail('issue.name')
  if (op === 'anchor') {
    if (input.take('entity')) return input.fail('issue.worldCommand', { token: 'field anchor entity' }, input.last, 'unsupported')
    input.expect('fixed')
    return { op, name, position: input.position() }
  }
  const radius = input.number('radius', .05, 128)
  const strength = input.number('strength', -4, 4)
  let direction: Vec3 = [0, 0, 0]
  if (op === 'wind' || op === 'vortex') {
    const parts = input.value('arg.vector').split(',')
    direction = parts.map(Number) as Vec3
    if (parts.length !== 3 || parts.some(part => !decimal.test(part)) || !(Math.hypot(...direction) >= .0001 && Number.isFinite(Math.hypot(...direction)))) {
      input.fail('issue.geometry', { token: op })
    }
  }
  const falloff = input.take('falloff') ? input.number('falloff', 0, 8) : 1
  const seed = input.take('seed') ? input.integer('seed', -2147483648, 2147483647) : undefined
  return { op: 'define', field: { kind: op, name, radius, strength, position: [0, 0, 0], direction, falloff, seed } }
}
