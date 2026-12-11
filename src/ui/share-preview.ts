import { t } from '../i18n/locale.ts'
import type { Frame } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { previewIframe, previewLink } from './preview-location.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'
import { downloadBlob, encodeSharePng, renderShareImage } from './share-image.ts'
import { encodeSharePayload, prepareVisualSharePayload, type ShareState } from './share-payload.ts'

export function sharePreview(trigger: HTMLButtonElement, dialog: HTMLDialogElement, state: () => ShareState,
  scene: () => { viewport: Viewport; frame: Frame } | undefined) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const timeline = get<HTMLInputElement>('share-timeline')
  const includeView = get<HTMLInputElement>('share-view')
  const visualCode = get<HTMLInputElement>('share-visual-code')
  const png = get<HTMLButtonElement>('share-png')
  const value = get<HTMLTextAreaElement>('share-value')
  const status = get('share-status')
  let attempt = 0

  function clear() {
    attempt++
    value.hidden = true
    status.hidden = true
  }

  function show(key: string) {
    status.textContent = t(key)
    status.hidden = false
  }

  const isCurrent = (request: number) => request === attempt && dialog.open && dialog.dataset.closing === undefined

  async function copy(iframe: boolean) {
    clear()
    const request = attempt
    const current = state()
    let url: string
    try {
      url = previewLink(location.href, includeView.checked ? current : { source: current.source }, timeline.checked)
    } catch {
      show('share.linkError')
      return
    }
    const text = iframe ? previewIframe(url, t('viewport.title')) : url
    try {
      await navigator.clipboard.writeText(text)
      if (isCurrent(request)) show(iframe ? 'share.iframeCopied' : 'share.linkCopied')
    } catch {
      if (!isCurrent(request)) return
      show('share.manual')
      value.value = text
      value.hidden = false
      value.focus()
      value.select()
    }
  }

  async function saveImage() {
    if (png.disabled) return
    clear()
    const request = attempt
    const current = scene()
    if (!current) {
      show('share.imageUnavailable')
      return
    }
    png.disabled = true
    show('share.imageSaving')
    try {
      const snapshot = state()
      const payload = encodeSharePayload(snapshot)
      const visualPayload = visualCode.checked ? prepareVisualSharePayload(snapshot) : undefined
      const { canvas, omittedVisualCode } = renderShareImage(current.viewport, current.frame, visualPayload)
      const blob = await encodeSharePng(canvas, payload)
      downloadBlob(dialog, blob, 'particle-viewer-share.png')
      if (isCurrent(request)) show(omittedVisualCode ? 'share.visualCodeTooLarge' : 'share.imageSaved')
    } catch (error) {
      console.error(error)
      if (isCurrent(request)) show('share.imageError')
    } finally {
      png.disabled = false
    }
  }

  trigger.addEventListener('click', () => { clear(); openDialog(dialog); timeline.focus() })
  get('share-close').addEventListener('click', () => void closeDialog(dialog))
  get('share-link').addEventListener('click', () => void copy(false))
  get('share-iframe').addEventListener('click', () => void copy(true))
  png.addEventListener('click', () => void saveImage())
  for (const option of [timeline, includeView, visualCode]) option.addEventListener('change', clear)
  dialog.addEventListener('click', event => { if (event.target === dialog) void closeDialog(dialog) })
}
