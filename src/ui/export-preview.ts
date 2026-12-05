import { diagnosticText } from '../i18n/diagnostics.ts'
import { t } from '../i18n/locale.ts'
import { CommandIssue } from '../command/input.ts'
import { filmstripCanvas, sceneCanvas } from '../preview/export-canvas.ts'
import { TICKS_PER_SECOND, type Preview } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

type Format = 'mp4' | 'png'
const maxVideoSeconds = 60
const fps = 30
const shots = 8

class ExportIssue extends Error {}

async function encodeMp4(canvas: HTMLCanvasElement, seconds: number, draw: (time: number) => void,
  report: (progress: number) => Promise<void>, signal: AbortSignal) {
  if (typeof VideoEncoder === 'undefined') throw new ExportIssue('export.unsupported')
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, canEncodeVideo } = await import('mediabunny')
  const quality = new Quality('high')
  if (!await canEncodeVideo('avc', { width: canvas.width, height: canvas.height, quality, frameRate: fps })) {
    throw new ExportIssue('export.unsupported')
  }
  signal.throwIfAborted()
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const source = new CanvasSource(canvas, { codec: 'avc', quality, latencyMode: 'quality' })
  output.addVideoTrack(source)
  try {
    await output.start()
    const frames = Math.max(1, Math.ceil(seconds * fps - 1e-9))
    for (let index = 0; index < frames; index++) {
      const time = index / fps
      await report(index / frames)
      draw(time)
      await source.add(time, 1 / fps)
    }
    await report(1)
    source.close()
    await output.finalize()
    return new Blob([target.buffer!], { type: 'video/mp4' })
  } finally {
    if (output.state !== 'finalized') await output.cancel()
  }
}

export function exportPreview(trigger: HTMLButtonElement, dialog: HTMLDialogElement,
  scene: () => { preview: Preview; viewport: Viewport } | undefined, prepareAssets: () => Promise<string[]>) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const start = get<HTMLInputElement>('export-start')
  const end = get<HTMLInputElement>('export-end')
  const mp4 = get<HTMLButtonElement>('export-mp4')
  const png = get<HTMLButtonElement>('export-png')
  const cancel = get<HTMLButtonElement>('export-cancel')
  const progress = get<HTMLProgressElement>('export-progress')
  const status = get('export-status')
  let active: AbortController | undefined

  function show(key?: string, args: Record<string, string | number> = {}) {
    status.textContent = key ? t(key, args) : ''
    status.hidden = !key
  }

  function busy(value: boolean) {
    for (const control of [start, end, mp4, png]) control.disabled = value
    cancel.hidden = progress.hidden = !value
  }

  async function download(format: Format) {
    const current = scene()
    if (active || !current) return
    const { preview, viewport } = current
    const from = start.valueAsNumber, to = end.valueAsNumber
    if (!(from >= 0 && from < to && to <= preview.duration / TICKS_PER_SECOND)) {
      show('export.rangeError', { duration: preview.duration / TICKS_PER_SECOND })
      return
    }
    const seconds = to - from
    if (format === 'mp4' && seconds > maxVideoSeconds + 1e-9) {
      show('export.videoLimit', { seconds: maxVideoSeconds })
      return
    }
    const controller = new AbortController()
    active = controller
    const { signal } = controller
    const view = viewport.captureView()
    progress.removeAttribute('value')
    busy(true)
    cancel.focus()
    show('export.preparing')
    let lastYield = 0
    const report = async (fraction: number) => {
      if (fraction === 1 || performance.now() - lastYield >= 40) {
        progress.value = fraction
        show(fraction < 1 ? 'export.rendering' : 'export.saving', { percent: Math.floor(fraction * 100) })
        await new Promise<void>(resolve => window.setTimeout(resolve, 0))
        lastYield = performance.now()
      }
      signal.throwIfAborted()
    }

    try {
      const missing = await new Promise<string[]>((resolve, reject) => {
        const abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        void prepareAssets().then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
      })
      signal.throwIfAborted()
      if (missing.length) {
        show('textures.missing', { name: missing.join(', ') })
        return
      }
      const scale = format === 'mp4' ? Math.min(1, 1280 / view.width, 720 / view.height) : Math.min(1, 320 / view.width, 320 / view.height)
      const unit = format === 'mp4' ? 2 : 1
      const size = (pixels: number) => Math.max(unit, Math.floor(pixels * scale / unit) * unit)
      const output = sceneCanvas(size(view.width), size(view.height))
      const draw = (time: number) => view.draw(preview.frame((from + time) * TICKS_PER_SECOND), output.draw)
      let blob: Blob
      if (format === 'mp4') {
        blob = await encodeMp4(output.canvas, seconds, draw, report, signal)
      } else {
        const strip = filmstripCanvas(output.canvas, shots, shots)
        for (let index = 0; index < shots; index++) {
          const time = index * seconds / shots
          await report(index / shots)
          draw(time)
          strip.add(index, from + time)
        }
        await report(1)
        blob = await new Promise<Blob>((resolve, reject) => {
          strip.canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png')
        })
      }
      signal.throwIfAborted()
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.href = url
      link.download = format === 'mp4' ? 'particle-viewer.mp4' : 'particle-viewer-filmstrip.png'
      dialog.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      show('export.downloaded')
    } catch (error) {
      if (signal.aborted) show('export.cancelled')
      else if (error instanceof ExportIssue) show(error.message)
      else if (error instanceof CommandIssue) {
        status.textContent = diagnosticText(error)
        status.hidden = false
      } else {
        console.error(error)
        show('export.failed')
      }
    } finally {
      active = undefined
      const restoreFocus = dialog.open && document.activeElement === cancel
      busy(false)
      if (restoreFocus) (format === 'mp4' ? mp4 : png).focus()
    }
  }

  trigger.addEventListener('click', () => {
    const current = scene()
    if (active || !current) return
    start.value = '0'
    start.max = end.max = end.value = String(current.preview.duration / TICKS_PER_SECOND)
    show()
    openDialog(dialog)
  })
  for (const field of [start, end]) field.addEventListener('input', () => show())
  mp4.addEventListener('click', () => void download('mp4'))
  png.addEventListener('click', () => void download('png'))
  cancel.addEventListener('click', () => active?.abort())
  function close() {
    active?.abort()
    void closeDialog(dialog)
  }
  get('export-close').addEventListener('click', close)
  dialog.addEventListener('click', event => { if (event.target === dialog) close() })
  dialog.addEventListener('cancel', event => { event.preventDefault(); close() })
  dialog.addEventListener('close', () => { if (!dialog.open) active?.abort() })
}
