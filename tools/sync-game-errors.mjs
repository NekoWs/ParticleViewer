import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const checkout = process.argv[2]
if (!checkout) throw new Error('Pass the ParticleDrawing checkout path')
const source = resolve(checkout, 'shared/core/src/main/resources/assets/particledrawing/lang')
const keys = [
  'command.preview.expected', 'command.preview.number', 'command.preview.integer',
  'command.preview.range', 'command.preview.trailing', 'command.preview.invalid_name',
  'error.command.v2.draw_life', 'error.command.v2.color_range', 'error.command.v2.group_programmed',
  'error.command.v2.timeline_limit', 'error.command.v2.live_cursor', 'error.command.curve_format',
  'error.command.color_format', 'error.command.color_digits', 'error.group.morph_position',
  'error.texture.fps', 'error.texture.frame_nonnegative',
  'error.command.exact_components', 'error.command.finite', 'error.visual.trail_profile_count',
  'error.visual.trail_profile_coordinate', 'error.visual.trail_profile_edge', 'error.visual.trail_twist',
  'error.visual.trail_length',
]
const locales = await Promise.all(Object.entries({ en: 'en_us', 'zh-CN': 'zh_cn' }).map(async ([language, filename]) => {
  const translations = JSON.parse(await readFile(resolve(source, filename + '.json'), 'utf8'))
  const entries = keys.map(key => {
    const value = translations['particledrawing.' + key]
    if (typeof value !== 'string') throw new Error(`Missing ${key} in ${filename}`)
    return [key, value]
  })
  return [language, Object.fromEntries(entries)]
}))
await writeFile(new URL('../src/i18n/game-errors.json', import.meta.url), JSON.stringify(Object.fromEntries(locales), null, 2) + '\n')
