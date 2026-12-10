import type { Field } from '../command/fields.ts'
import type { Vec3 } from '../command/input.ts'
import { noise3D } from '../command/noise.ts'
import { add, multiply, subtract } from './geometry.ts'

export type ForceQuery = (world: Vec3, tick: number) => Vec3
const zero: Vec3 = [0, 0, 0]
export function forceFields(fields: Field[]): ForceQuery {
  const definitions = fields.map(field => ({ ...field, seed: field.seed ?? hash(field.name) }))
  return (position, tick) => {
    let total = zero
    for (const { position: center, direction, kind, radius, strength, falloff, seed } of definitions) {
      const offset = subtract(position, center)
      const distance = Math.hypot(...offset)
      if (distance >= radius || !strength) continue
      const weight = (1 - distance / radius) ** falloff * strength
      const unit = distance > 1e-8 ? multiply(offset, 1 / distance) : zero
      let movement: Vec3
      if (kind === 'wind') movement = normalize(direction)
      else if (kind === 'attract') movement = multiply(unit, -1)
      else if (kind === 'vortex') {
        const [x, y, z] = direction, [a, b, c] = unit
        movement = normalize([y * c - z * b, z * a - x * c, x * b - y * a])
      } else {
        const t = (tick % 100000) * .035
        const [x, y, z] = multiply(offset, .45)
        movement = [noise3D(x + t, y, z, seed), noise3D(x, y + t, z, seed ^ 0x631a2), noise3D(x, y, z + t, seed ^ 0x362ce)]
      }
      total = add(total, multiply(movement, weight))
    }
    return total
  }
}

const normalize = (vector: Vec3) => multiply(vector, 1 / (Math.hypot(...vector) || 1))
function hash(text: string) {
  let value = 0
  for (let i = 0; i < text.length; i++) value = (Math.imul(31, value) + text.charCodeAt(i)) | 0
  return value
}
