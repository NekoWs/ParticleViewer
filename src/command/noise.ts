export function mulberry(seed: number) {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ state >>> 15, state | 1)
    t ^= t + Math.imul(t ^ t >>> 7, t | 61)
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

const gradients = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1],
  [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]]
const permutations = new Map<number, Uint8Array>()

function permutation(seed: number) {
  const id = seed | 0
  const cached = permutations.get(id)
  if (cached) return cached
  const random = mulberry(id)
  const result = Uint8Array.from({ length: 512 }, (_, i) => i & 255)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const value = result[i]; result[i] = result[j]; result[j] = value
  }
  result.copyWithin(256, 0, 256)
  if (permutations.size < 64) permutations.set(id, result)
  return result
}

export function noise3D(x: number, y: number, z: number, seed = 0) {
  const p = permutation(seed)
  const skew = (x + y + z) * (1 / 3)
  const i = Math.floor(x + skew), j = Math.floor(y + skew), k = Math.floor(z + skew)
  const unskew = (i + j + k) * (1 / 6)
  const a = x - (i - unskew), b = y - (j - unskew), c = z - (k - unskew)
  const first = a >= b ? b >= c ? [1, 0, 0] : a >= c ? [1, 0, 0] : [0, 0, 1]
    : b < c ? [0, 0, 1] : [0, 1, 0]
  const second = a >= b ? b >= c ? [1, 1, 0] : [1, 0, 1] : a < c ? [0, 1, 1] : [1, 1, 0]
  const at = (dx: number, dy: number, dz: number, step: number) => {
    const shift = step * (1 / 6)
    const x = a - dx + shift, y = b - dy + shift, z = c - dz + shift
    let w = .6 - x * x - y * y - z * z
    if (w < 0) return 0
    w *= w
    const g = gradients[p[(i & 255) + dx + p[(j & 255) + dy + p[(k & 255) + dz]]] % 12]
    return w * w * (g[0] * x + g[1] * y + g[2] * z)
  }
  const value = 32 * (at(0, 0, 0, 0) + at(first[0], first[1], first[2], 1) + at(second[0], second[1], second[2], 2) + at(1, 1, 1, 3))
  return Math.max(-1, Math.min(1, value))
}

export function fbm(x: number, y: number, z: number, octaves: number, seed = 0) {
  if (!Number.isInteger(octaves) || octaves < 1 || octaves > 64) return NaN
  let sum = 0, scale = 1, weight = 0
  for (let i = 0; i < octaves; i++) {
    sum += scale * noise3D(x, y, z, seed)
    weight += scale
    x *= 2; y *= 2; z *= 2; scale *= .5
  }
  return sum / weight
}
