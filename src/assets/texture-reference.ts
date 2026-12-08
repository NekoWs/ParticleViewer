import minecraft from './minecraft-particles.json' with { type: 'json' }

export type ParticleTextureReference = { id: string; kind: 'particle' | 'sheet'; frame?: number; fps?: number }
export const softDotHdTexture = 'particledrawing:builtin/soft_dot_hd'
export const builtinTextures = ['particledrawing:builtin/soft_dot', softDotHdTexture,
  'particledrawing:builtin/line', 'particledrawing:builtin/keyframe_glow'] as const
export const minecraftClient = minecraft
export const vanillaTextureCounts = new Map(Object.entries(minecraft.particles).map(([id, count]) => ['particle:minecraft:' + id, count]))
export const spriteRates = [8, 12, 20, 30, 60]
const identifiers = /^([a-z0-9_.-]+:)?[a-z0-9_./-]+$/

export function resourceId(text: string) {
  if (!identifiers.test(text)) return undefined
  return text.includes(':') ? text : 'minecraft:' + text
}

export function normalizeRef(name: string): ParticleTextureReference | undefined {
  const kind = name.startsWith('particle:') ? 'particle' : name.startsWith('sheet:') ? 'sheet' : undefined
  if (!kind) return undefined
  const body = name.slice(kind.length + 1)
  const match = /^([^#@]+)(?:([#@])([^#@]+))?$/.exec(body)
  if (!match || kind === 'sheet' && match[2]) return undefined
  const id = resourceId(match[1])
  if (!id) return undefined
  const result: ParticleTextureReference = { kind, id }
  if (match[2] === '#') {
    if (!/^\+?\d+$/.test(match[3]) || Number(match[3]) > 2147483647) return undefined
    result.frame = Number(match[3])
  } else if (match[2] === '@') {
    const fps = Number(match[3])
    if (!Number.isFinite(fps) || fps <= 0 || fps > 120) return undefined
    result.fps = fps
  }
  return result
}

export function textureFrame(age: number, life: number, frames: number, fps?: number) {
  const time = Math.max(age, 0)
  if (fps !== undefined) return Math.floor(time * fps / 20) % frames
  if (life > 0) return Math.min(frames - 1, Math.floor(time / life * (frames - 1)))
  return Math.floor(time / 60 * frames) % frames
}

export function textureFrameRect(grid: { width: number; height: number; columns: number; frames: number }, frame: number) {
  const index = Math.max(0, Math.min(grid.frames - 1, Math.floor(frame)))
  return { x: index % grid.columns * grid.width, y: Math.floor(index / grid.columns) * grid.height,
    width: grid.width, height: grid.height }
}

export function textureCandidates(prefix: string, imported: ReadonlyMap<string, number> = new Map()) {
  const quoted = prefix.startsWith('"')
  const fragment = (quoted ? prefix.slice(1) : prefix).toLowerCase()
  const catalog = new Map([...vanillaTextureCounts, ...builtinTextures.map(name => [name, 1] as const), ...imported])
  const format = (name: string) => quoted || /[\s"]/.test(name) ? '"' + name.replace(/["\\]/g, '\\$&') + '"' : name
  const modifier = fragment.search(/[#@]/)
  if (modifier >= 0) {
    const ref = normalizeRef(fragment.slice(0, modifier))
    if (ref?.kind !== 'particle') return []
    const base = 'particle:' + ref.id
    const frames = catalog.get(base)
    if (!frames) return []
    const values = fragment[modifier] === '#' ? Array.from({ length: frames }, (_, i) => '#' + i) : spriteRates.map(rate => '@' + rate)
    return values.filter(value => value.startsWith(fragment.slice(modifier))).map(value => ({
      label: base + value, apply: format(base + value), frames,
    }))
  }
  return [...catalog].sort(([a], [b]) => a.localeCompare(b)).filter(([name]) => {
    const match = /^(particle|sheet):([^:]+):(.+)$/.exec(name)
    return name.toLowerCase().startsWith(fragment) || Boolean(match &&
      [match[3], match[2] + ':' + match[3], match[1] + ':' + match[3]].some(alias => alias.startsWith(fragment)))
  }).map(([label, frames]) => ({ label, apply: format(label), frames }))
}
