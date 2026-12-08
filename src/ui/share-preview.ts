import { t } from '../i18n/locale.ts'
import { previewIframe, previewLink } from './preview-location.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

export function sharePreview(trigger: HTMLButtonElement, dialog: HTMLDialogElement, source: () => string) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const timeline = get<HTMLInputElement>('share-timeline')
  const value = get<HTMLTextAreaElement>('share-value')
  const status = get('share-status')
  let copyAttempt = 0

  function clear() {
    copyAttempt++
    value.hidden = true
    status.hidden = true
  }

  async function copy(iframe: boolean) {
    clear()
    const attempt = copyAttempt
    const url = previewLink(location.href, source(), timeline.checked)
    const text = iframe ? previewIframe(url, t('viewport.title')) : url
    try {
      await navigator.clipboard.writeText(text)
      if (attempt !== copyAttempt || !dialog.open || dialog.dataset.closing !== undefined) return
      status.textContent = t(iframe ? 'share.iframeCopied' : 'share.linkCopied')
    } catch {
      if (attempt !== copyAttempt || !dialog.open || dialog.dataset.closing !== undefined) return
      status.textContent = t('share.manual')
      value.value = text
      value.hidden = false
      value.focus()
      value.select()
    }
    status.hidden = false
  }

  trigger.addEventListener('click', () => { clear(); openDialog(dialog); timeline.focus() })
  get('share-close').addEventListener('click', () => void closeDialog(dialog))
  get('share-link').addEventListener('click', () => void copy(false))
  get('share-iframe').addEventListener('click', () => void copy(true))
  timeline.addEventListener('change', clear)
  dialog.addEventListener('click', event => { if (event.target === dialog) void closeDialog(dialog) })
}
