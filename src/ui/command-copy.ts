import { copyCommands } from '../command/parse.ts'
import { t } from '../i18n/locale.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'
import { icon } from './layout.ts'

export function commandCopy(trigger: HTMLButtonElement, dialog: HTMLDialogElement, source: () => string) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#copy-commands-' + id)!
  const list = get<HTMLOListElement>('list')
  const empty = get('empty')
  const all = get<HTMLButtonElement>('all')
  const fallback = get<HTMLTextAreaElement>('fallback')
  const status = get('status')
  let compact = ''
  let attempt = 0
  let backdropPressed = false

  function clearFeedback() {
    attempt++
    status.textContent = ''
    fallback.hidden = true
    fallback.value = ''
  }

  async function copy(text: string, line?: number) {
    clearFeedback()
    const request = attempt
    const current = () => request === attempt && dialog.open && dialog.dataset.closing === undefined
    try {
      await navigator.clipboard.writeText(text)
      if (current()) status.textContent = line === undefined ? t('copyCommands.copiedAll') : t('copyCommands.copiedLine', { line })
    } catch {
      if (!current()) return
      status.textContent = t('copyCommands.manual')
      fallback.value = text
      fallback.hidden = false
      fallback.focus()
      fallback.select()
    }
  }

  trigger.addEventListener('click', () => {
    compact = copyCommands(source())
    clearFeedback()
    const commands = compact ? compact.split('\n') : []
    const rows = document.createDocumentFragment()
    commands.forEach((text, index) => {
      const line = index + 1
      const row = document.createElement('li')
      const entry = document.createElement('div')
      entry.className = 'copy-command-entry'
      const code = document.createElement('code')
      code.className = 'copy-command-text'
      code.id = `copy-command-text-${line}`
      code.textContent = text
      code.hidden = true
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className = 'copy-command-toggle'
      toggle.setAttribute('aria-label', t('copyCommands.details', { line }))
      toggle.setAttribute('aria-controls', code.id)
      toggle.setAttribute('aria-expanded', 'false')
      const preview = document.createElement('code')
      preview.textContent = text
      toggle.append(icon('down'), preview)
      toggle.addEventListener('click', () => {
        const expanded = code.hidden
        toggle.setAttribute('aria-expanded', String(expanded))
        code.hidden = !expanded
      })
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'copy-command-button'
      button.setAttribute('aria-label', t('copyCommands.line', { line }))
      button.append(icon('copy'), t('copyCommands.copy'))
      button.addEventListener('click', () => void copy(text, line))
      entry.append(toggle, button, code)
      row.append(entry)
      rows.append(row)
    })
    list.replaceChildren(rows)
    list.hidden = commands.length === 0
    empty.hidden = commands.length > 0
    all.disabled = commands.length === 0
    openDialog(dialog)
    list.scrollTop = 0
  })

  all.addEventListener('click', () => void copy(compact))
  get('close').addEventListener('click', () => void closeDialog(dialog))
  dialog.addEventListener('pointerdown', event => { backdropPressed = event.target === dialog }, true)
  dialog.addEventListener('click', event => {
    if (backdropPressed && event.target === dialog) void closeDialog(dialog)
  })
}
