import en from './en.json' with { type: 'json' }
import zhCN from './zh-CN.json' with { type: 'json' }
import type { MessageArgs } from '../command/input.ts'

type Messages = Record<keyof typeof en, string>
const dictionaries = { en, 'zh-CN': zhCN satisfies Messages }
export type Language = keyof typeof dictionaries
export const languages = { 'zh-CN': '简体中文', en: 'English' }
const storageKey = 'particle-viewer.language'
let current: Language = 'zh-CN'
try {
  const saved = localStorage.getItem(storageKey)
  if (saved && Object.hasOwn(dictionaries, saved)) current = saved as Language
} catch { /* Storage may be disabled in an embedded preview. */ }

export const language = () => current

export function setLanguage(value: string, persist = true) {
  if (!Object.hasOwn(dictionaries, value)) return
  current = value as Language
  document.documentElement.lang = current
  if (!persist) return
  try { localStorage.setItem(storageKey, current) } catch { /* The language remains active for this visit. */ }
}

export function t(key: string, args: MessageArgs = {}, locale = current): string {
  const messages = dictionaries[locale] as Record<string, string>
  const template = Object.hasOwn(messages, key) ? messages[key] : key
  return template.replace(/\{(\w+)\}/g, (raw, name: string) => {
    if (!Object.hasOwn(args, name)) return raw
    const value = args[name]
    return typeof value === 'string' && value.startsWith('arg.') ? t(value, {}, locale) : String(value)
  })
}

export function localize(root: ParentNode) {
  document.documentElement.lang = current
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach(element => { element.textContent = t(element.dataset.i18n!) })
  root.querySelectorAll<HTMLElement>('[data-label]').forEach(element => element.setAttribute('aria-label', t(element.dataset.label!)))
  root.querySelectorAll<HTMLElement>('[data-tip]').forEach(element => {
    const title = t(element.dataset.tip!)
    element.setAttribute('aria-label', title)
    element.title = title
  })
}
