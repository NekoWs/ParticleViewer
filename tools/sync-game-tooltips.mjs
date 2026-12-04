import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const checkout = process.argv[2]
if (!checkout) throw new Error('Pass the ParticleDrawing checkout path')
const source = resolve(checkout, 'shared/core/src/main/resources/assets/particledrawing/lang')
const prefix = 'particledrawing.command.suggest.'
const locales = await Promise.all(Object.entries({ en: 'en_us', 'zh-CN': 'zh_cn' }).map(async ([language, filename]) => {
  const translations = JSON.parse(await readFile(resolve(source, filename + '.json'), 'utf8'))
  const entries = Object.entries(translations).filter(([key]) => key.startsWith(prefix))
    .map(([key, message]) => [key.slice(prefix.length), message])
  return [language, Object.fromEntries(entries)]
}))
const dictionaries = Object.fromEntries(locales)
if (!Object.keys(dictionaries.en).length || Object.keys(dictionaries.en).sort().join() !== Object.keys(dictionaries['zh-CN']).sort().join()) {
  throw new Error('ParticleDrawing suggestion translations are missing or do not share the same keys')
}
await writeFile(new URL('../src/i18n/game-tooltips.json', import.meta.url), JSON.stringify(dictionaries, null, 2) + '\n')
