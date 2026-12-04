import { namedColors, parseCommandColor, parseHexColor, type RGBA } from './colors.ts'
import { decimal } from './input.ts'
import { parseSingle, splitCommands } from './parse.ts'

export type ColorTarget = {
  from: number
  to: number
  rgba: RGBA
  format: 'literal' | 'quoted' | 'formula'
  alpha: boolean
}
export type HSVA = { h: number; s: number; v: number; a: number }

const fraction = (n: number) => Math.min(1, Math.max(0, n))

export function rgbaToHsv([r, g, b, a]: RGBA, hue = 0): HSVA {
  const v = Math.max(r, g, b)
  const delta = v - Math.min(r, g, b)
  const s = v ? delta / v : 0
  if (!delta) return { h: hue, s, v, a }
  const sector = v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return { h: (sector * 60 + 360) % 360, s, v, a }
}

export function hsvToRgba({ h, s, v, a }: HSVA): RGBA {
  const sector = (h % 360 + 360) % 360 / 60
  const chroma = v * s
  const middle = chroma * (1 - Math.abs(sector % 2 - 1))
  const low = v - chroma
  const rgb = [[chroma, middle, 0], [middle, chroma, 0], [0, chroma, middle],
    [0, middle, chroma], [middle, 0, chroma], [chroma, 0, middle]][Math.floor(sector)]
  return [rgb[0] + low, rgb[1] + low, rgb[2] + low, a]
}

export function hexColor(color: RGBA, includeAlpha = color[3] < 1) {
  return '#' + color.slice(0, includeAlpha ? 4 : 3).map(n =>
    Math.round(fraction(n) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function pickerHex(source: string) {
  const hex = source.trim().replace(/^#/, '')
  return parseHexColor(hex.length === 3 || hex.length === 4 ? [...hex].map(n => n.repeat(2)).join('') : hex)
}

export function commandColorAt(source: string, position: number): ColorTarget | undefined {
  const chunk = splitCommands(source).findLast(item => item.start <= position)
  if (!chunk) return
  const local = position - chunk.start
  const { spans } = parseSingle(chunk.source)
  const literal = spans.find(span => span.kind === 'color' && span.from <= local && local <= span.to)
  if (literal) {
    const token = chunk.source.slice(literal.from, literal.to)
    const quoted = token.startsWith('"')
    const raw = quoted ? token.slice(1, -1) : token
    const rgba = parseCommandColor(raw)
    if (rgba) return {
      from: literal.from + chunk.start, to: literal.to + chunk.start, rgba,
      format: quoted ? 'quoted' : 'literal',
      alpha: !Object.hasOwn(namedColors, raw.trim().toLowerCase()) && raw.replace(/^#/, '').length === 8,
    }
  }
  for (const name of spans) {
    if (name.from > local) break
    if (name.kind !== 'function' || chunk.source.slice(name.from, name.to) !== 'color') continue
    const argument = /^\s*\(([^()]*)\)/.exec(chunk.source.slice(name.to))
    if (!argument) continue
    const until = name.to + argument[0].length
    if (until < local) continue
    const components = argument[1].split(',').map(value => value.trim())
    if (components.length !== 3 && components.length !== 4 || !components.every(value => decimal.test(value))) continue
    const [r, g, b, a = 1] = components.map(Number)
    if ([r, g, b, a].some(value => value < 0 || value > 1)) continue
    return { from: name.from + chunk.start, to: until + chunk.start, rgba: [r, g, b, a], format: 'formula', alpha: components.length === 4 }
  }
}

export function replaceColor(target: ColorTarget, value: RGBA) {
  const alpha = target.alpha || value[3] < 1
  if (target.format === 'formula') {
    return 'color(' + value.slice(0, alpha ? 4 : 3).map(n => Number(fraction(n).toFixed(5))).join(',') + ')'
  }
  const hex = hexColor(value, alpha)
  return target.format === 'quoted' ? '"' + hex + '"' : hex
}
