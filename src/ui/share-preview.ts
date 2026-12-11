import { t } from '../i18n/locale.ts'
import type { Frame } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { previewIframe, previewLink } from './preview-location.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'
import { captureShareImage, downloadBlob, encodeSharePng, renderShareImage } from './share-image.ts'
import { writeShareImageToClipboard } from './share-clipboard.ts'
import { encodeSharePayload, prepareVisualSharePayload, type ShareState } from './share-payload.ts'

export function sharePreview(trigger: HTMLButtonElement, dialog: HTMLDialogElement, state: () => ShareState,
  scene: () => { viewport: Viewport; frame: Frame } | undefined) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const timeline = get<HTMLInputElement>('share-timeline')
  const includeView = get<HTMLInputElement>('share-view')
  const visualCode = get<HTMLInputElement>('share-visual-code')
  const png = get<HTMLButtonElement>('share-png')
  const copyImageButton = get<HTMLButtonElement>('share-image-copy')
  const preview = get<HTMLImageElement>('share-image-preview')
  const imageStatus = get('share-image-status')
  const value = get<HTMLTextAreaElement>('share-value')
  const status = get('share-status')
  let captured: { shot: HTMLCanvasElement; state: ShareState } | undefined
  let image: { blob: Blob; url: string; omittedVisualCode: boolean } | undefined
  let waitingForScene = false
  let imageVersion = 0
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

  const open = () => dialog.open && dialog.dataset.closing === undefined
  const isCurrent = (request: number) => request === attempt && open()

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

  function showImage(key?: string) {
    const messages = key ? [t(key)] : []
    if (image?.omittedVisualCode) messages.push(t('share.visualCodeTooLarge'))
    imageStatus.textContent = messages.join(' ')
    imageStatus.hidden = messages.length === 0
  }

  function releaseImage() {
    preview.hidden = true
    preview.removeAttribute('src')
    if (image) URL.revokeObjectURL(image.url)
    image = undefined
    png.disabled = copyImageButton.disabled = true
  }

  async function refreshImage() {
    const version = ++imageVersion
    const current = () => version === imageVersion && open()
    releaseImage()
    waitingForScene = false
    try {
      if (!captured) {
        const live = scene()
        if (!live) {
          waitingForScene = true
          showImage('share.imageUnavailable')
          return
        }
        captured = { state: state(), shot: captureShareImage(live.viewport, live.frame) }
      }
      const snapshot = captured
      showImage('share.imagePreparing')
      await new Promise<void>(resolve => { window.setTimeout(resolve, 0) })
      if (!current()) return
      const payload = encodeSharePayload(snapshot.state)
      const visual = visualCode.checked ? prepareVisualSharePayload(snapshot.state) : undefined
      const { canvas, omittedVisualCode } = renderShareImage(snapshot.shot, visual)
      const blob = await encodeSharePng(canvas, payload)
      if (!current()) return
      image = { blob, url: URL.createObjectURL(blob), omittedVisualCode }
      preview.src = image.url
      preview.hidden = false
      png.disabled = copyImageButton.disabled = false
      showImage()
    } catch (error) {
      console.error(error)
      if (current()) showImage('share.imageError')
    }
  }

  async function copyImage() {
    const selected = image
    if (!selected) return
    copyImageButton.disabled = true
    try {
      await writeShareImageToClipboard(selected.blob)
      if (image === selected && open()) showImage('share.imageCopied')
    } catch {
      if (image === selected && open()) showImage('share.imageCopyFallback')
    } finally {
      if (image === selected) copyImageButton.disabled = false
    }
  }

  trigger.addEventListener('click', () => {
    clear()
    captured = undefined
    openDialog(dialog)
    timeline.focus()
    void refreshImage()
  })
  get('share-close').addEventListener('click', () => void closeDialog(dialog))
  get('share-link').addEventListener('click', () => void copy(false))
  get('share-iframe').addEventListener('click', () => void copy(true))
  png.addEventListener('click', () => {
    if (!image) return
    downloadBlob(dialog, image.blob, 'particle-viewer-share.png')
    showImage('share.imageSaved')
  })
  copyImageButton.addEventListener('click', () => void copyImage())
  for (const option of [timeline, includeView]) option.addEventListener('change', clear)
  visualCode.addEventListener('change', () => void refreshImage())
  dialog.addEventListener('click', event => { if (event.target === dialog) void closeDialog(dialog) })
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    imageVersion++
    captured = undefined
    waitingForScene = false
    releaseImage()
  })

  return () => {
    // A command can still be rebuilding when the share dialog is opened.
    if (waitingForScene && open() && scene()) requestAnimationFrame(() => {
      if (waitingForScene && open()) void refreshImage()
    })
  }
}
