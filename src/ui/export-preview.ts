import { diagnosticText } from '../i18n/diagnostics.ts'
import { t } from '../i18n/locale.ts'
import { CommandIssue, type MessageArgs } from '../command/input.ts'
import { filmstripCanvas, filmstripFrameSize, sceneCanvas } from '../preview/export-canvas.ts'
import { FilmstripIssue, MAX_FILMSTRIP_SAMPLES, filmstripTimes, parseFilmstripTimes, type FilmstripSampling } from '../preview/filmstrip.ts'
import { TICKS_PER_SECOND, type Preview } from '../preview/model.ts'
import type { Viewport } from '../preview/viewport.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

type Format = 'mp4' | 'png'
type FilmstripPlan = { times: number[]; columns: number }
type ReportProgress = (fraction: number) => Promise<void>
const maxVideoSeconds = 60
const fps = 30

class ExportIssue extends Error {
  constructor(key: string, readonly args: MessageArgs = {}) { super(key) }
}

function renderingProgress(signal: AbortSignal, update?: (fraction: number) => void): ReportProgress {
  let lastYield = 0
  return async fraction => {
    signal.throwIfAborted()
    if (fraction === 1 || performance.now() - lastYield >= 40) {
      update?.(fraction)
      await new Promise<void>(resolve => window.setTimeout(resolve, 0))
      lastYield = performance.now()
      signal.throwIfAborted()
    }
  }
}

async function renderFilmstrip(preview: Preview, view: ReturnType<Viewport['captureView']>, { times, columns }: FilmstripPlan,
  report: ReportProgress) {
  const size = filmstripFrameSize(view.width, view.height)
  const output = sceneCanvas(size.width, size.height)
  const strip = filmstripCanvas(output.canvas, times.length, columns)
  for (const [index, time] of times.entries()) {
    await report(index / times.length)
    view.draw(preview.frame(time * TICKS_PER_SECOND), output.draw)
    strip.add(index, time)
  }
  await report(1)
  return strip.canvas
}

async function encodeMp4(canvas: HTMLCanvasElement, seconds: number, bitrate: number, draw: (time: number) => void,
  report: ReportProgress, signal: AbortSignal) {
  if (typeof VideoEncoder === 'undefined') throw new ExportIssue('export.unsupported')
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, canEncodeVideo } = await import('mediabunny')
  const quality = new Quality({ bitrate, bitrateMode: 'variable' })
  if (!await canEncodeVideo('avc', { width: canvas.width, height: canvas.height, quality, frameRate: fps })) {
    throw new ExportIssue('export.settingsUnsupported')
  }
  signal.throwIfAborted()
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const source = new CanvasSource(canvas, { codec: 'avc', quality, latencyMode: 'quality' })
  output.addVideoTrack(source, { frameRate: fps })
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
  const resolution = get<HTMLSelectElement>('export-resolution')
  const bitrate = get<HTMLInputElement>('export-bitrate')
  const advanced = get<HTMLDetailsElement>('export-advanced')
  const mode = get<HTMLSelectElement>('export-filmstrip-mode')
  const columns = get<HTMLInputElement>('export-filmstrip-columns')
  const fields = {
    count: get<HTMLInputElement>('export-filmstrip-count'),
    interval: get<HTMLInputElement>('export-filmstrip-interval'),
    times: get<HTMLInputElement>('export-filmstrip-times'),
  }
  const hint = get('export-filmstrip-hint')
  const filmstripStatus = get('export-filmstrip-status')
  const filmstripPreview = get('export-filmstrip-preview')
  const mp4 = get<HTMLButtonElement>('export-mp4')
  const png = get<HTMLButtonElement>('export-png')
  const cancel = get<HTMLButtonElement>('export-cancel')
  const progress = get<HTMLProgressElement>('export-progress')
  const status = get('export-status')
  let active: AbortController | undefined
  let previewJob: AbortController | undefined
  let previewTimer: number | undefined
  let opened = false

  function videoSettings() {
    const [width, height] = resolution.value.split('x').map(Number)
    const automatic = Math.max(.5, Math.round(4 * ((width * height) / (1280 * 720)) ** .9))
    return { width, height, automatic }
  }

  function updateBitrateHint() {
    bitrate.placeholder = t('export.autoBitrate', { rate: videoSettings().automatic })
  }

  function show(text = '') {
    status.textContent = text
    status.hidden = !text
  }

  function range(preview: Preview) {
    const duration = preview.duration / TICKS_PER_SECOND
    const from = start.valueAsNumber, to = end.valueAsNumber
    if (!(from >= 0 && from < to && to <= duration)) throw new ExportIssue('export.rangeError', { duration })
    return { from, to }
  }

  function filmstripPlan(from: number, to: number): FilmstripPlan {
    let sampling: FilmstripSampling
    if (mode.value === 'times') sampling = { mode: 'times', times: parseFilmstripTimes(fields.times.value) }
    else if (mode.value === 'interval') sampling = { mode: 'interval', interval: fields.interval.valueAsNumber }
    else sampling = { mode: 'count', count: fields.count.valueAsNumber }
    const times = filmstripTimes(from, to, sampling)
    const count = columns.value === '' ? times.length : columns.valueAsNumber
    if (!columns.validity.valid || count > times.length) {
      throw new ExportIssue('export.filmstripError.columns', { max: times.length })
    }
    return { times, columns: count }
  }

  function errorText(error: unknown) {
    if (error instanceof ExportIssue) return t(error.message, error.args)
    if (error instanceof FilmstripIssue) {
      return t(`export.filmstripError.${error.kind}`, { max: MAX_FILMSTRIP_SAMPLES, start: start.valueAsNumber, end: end.valueAsNumber })
    }
    if (error instanceof CommandIssue) return diagnosticText(error)
    console.error(error)
    return t('export.failed')
  }

  async function requireAssets(signal: AbortSignal) {
    const missing = await new Promise<string[]>((resolve, reject) => {
      const abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      void prepareAssets().then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
    })
    signal.throwIfAborted()
    if (missing.length) throw new ExportIssue('textures.missing', { name: missing.join(', ') })
  }

  function stopFilmstripPreview() {
    window.clearTimeout(previewTimer)
    previewJob?.abort()
    previewJob = undefined
  }

  function showFilmstripStatus(text: string, error = false) {
    filmstripStatus.textContent = text
    filmstripStatus.toggleAttribute('data-error', error)
  }

  function refreshFilmstripPreview() {
    stopFilmstripPreview()
    for (const [name, field] of Object.entries(fields)) field.closest('label')!.hidden = name !== mode.value
    hint.textContent = t(`export.filmstripHint.${mode.value}`)
    if (!dialog.open || !advanced.open || active) return
    filmstripPreview.replaceChildren()
    filmstripPreview.hidden = true
    const current = scene()
    if (!current) return
    let plan: FilmstripPlan
    try {
      const { from, to } = range(current.preview)
      plan = filmstripPlan(from, to)
    } catch (error) {
      showFilmstripStatus(errorText(error), true)
      return
    }
    const job = new AbortController()
    previewJob = job
    showFilmstripStatus(t('export.filmstripLoading'))
    previewTimer = window.setTimeout(async () => {
      const { signal } = job
      try {
        await requireAssets(signal)
        const canvas = await renderFilmstrip(current.preview, current.viewport.captureView(), plan, renderingProgress(signal))
        signal.throwIfAborted()
        const rows = Math.ceil(plan.times.length / plan.columns)
        const scale = Math.min(1, 240 * plan.columns / canvas.width, 200 * rows / canvas.height)
        canvas.style.width = `${Math.round(canvas.width * scale)}px`
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', t('export.filmstripPreviewTimes', { times: plan.times.map(time => Number(time.toPrecision(15))).join(', ') }))
        filmstripPreview.replaceChildren(canvas)
        filmstripPreview.hidden = false
        showFilmstripStatus(t('export.filmstripSummary', { frames: plan.times.length, columns: plan.columns }))
      } catch (error) {
        if (!signal.aborted) showFilmstripStatus(errorText(error), true)
      } finally {
        if (previewJob === job) previewJob = undefined
      }
    }, 180)
  }

  function busy(value: boolean) {
    for (const control of [start, end, resolution, bitrate, mode, columns, ...Object.values(fields), mp4, png]) control.disabled = value
    cancel.hidden = progress.hidden = !value
  }

  async function download(format: Format) {
    const current = scene()
    if (active || !current) return
    const { preview, viewport } = current
    let from: number, to: number, plan: FilmstripPlan | undefined
    try {
      ({ from, to } = range(preview))
      if (format === 'png') plan = filmstripPlan(from, to)
    } catch (error) {
      show(errorText(error))
      return
    }
    const seconds = to - from
    if (format === 'mp4' && seconds > maxVideoSeconds + 1e-9) {
      show(t('export.videoLimit', { seconds: maxVideoSeconds }))
      return
    }
    const settings = videoSettings()
    const rate = bitrate.value === '' ? settings.automatic : bitrate.valueAsNumber
    if (format === 'mp4' && (!bitrate.validity.valid || !(rate >= .5 && rate <= 50))) {
      show(t('export.bitrateError'))
      return
    }
    if (format === 'mp4' && !viewport.supportsCaptureSize(settings)) {
      show(t('export.resolutionUnsupported'))
      return
    }
    const controller = new AbortController()
    active = controller
    stopFilmstripPreview()
    const { signal } = controller
    let disposeView: (() => void) | undefined
    progress.removeAttribute('value')
    busy(true)
    cancel.focus()
    show(t('export.preparing'))
    const report = renderingProgress(signal, fraction => {
      progress.value = fraction
      show(t(fraction < 1 ? 'export.rendering' : 'export.saving', { percent: Math.floor(fraction * 100) }))
    })

    try {
      const view = viewport.captureView(format === 'mp4' ? settings : undefined)
      if ('dispose' in view) disposeView = view.dispose
      await requireAssets(signal)
      let blob: Blob
      if (plan) {
        const canvas = await renderFilmstrip(preview, view, plan, report)
        blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png')
        })
      } else {
        const output = sceneCanvas(view.width, view.height)
        const draw = (time: number) => view.draw(preview.frame((from + time) * TICKS_PER_SECOND), output.draw)
        blob = await encodeMp4(output.canvas, seconds, Math.round(rate * 1_000_000), draw, report, signal)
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
      show(t('export.downloaded'))
    } catch (error) {
      if (dialog.open && dialog.dataset.closing === undefined) {
        show(signal.aborted ? t('export.cancelled') : errorText(error))
      }
    } finally {
      disposeView?.()
      active = undefined
      if (dialog.open && dialog.dataset.closing === undefined) {
        const restoreFocus = document.activeElement === cancel
        busy(false)
        if (restoreFocus) (format === 'mp4' ? mp4 : png).focus()
        if (filmstripPreview.hidden) refreshFilmstripPreview()
      }
    }
  }

  trigger.addEventListener('click', () => {
    const current = scene()
    if (active || !current) return
    start.value = '0'
    start.max = end.max = end.value = String(current.preview.duration / TICKS_PER_SECOND)
    busy(false)
    show()
    if (!opened) {
      resolution.value = current.viewport.aspect < 1 ? '720x1280' : '1280x720'
      opened = true
    }
    updateBitrateHint()
    columns.placeholder = t('export.filmstripColumnsAuto')
    openDialog(dialog)
    refreshFilmstripPreview()
  })
  for (const field of [start, end, columns, ...Object.values(fields)]) {
    field.addEventListener('input', () => { show(); refreshFilmstripPreview() })
  }
  mode.addEventListener('change', () => { show(); refreshFilmstripPreview() })
  advanced.addEventListener('toggle', refreshFilmstripPreview)
  window.addEventListener('resize', () => { if (dialog.open && advanced.open && !active) refreshFilmstripPreview() })
  bitrate.addEventListener('input', () => show())
  resolution.addEventListener('change', () => { updateBitrateHint(); show() })
  mp4.addEventListener('click', () => void download('mp4'))
  png.addEventListener('click', () => void download('png'))
  cancel.addEventListener('click', () => active?.abort())
  function close() {
    stopFilmstripPreview()
    active?.abort()
    void closeDialog(dialog)
  }
  get('export-close').addEventListener('click', close)
  dialog.addEventListener('click', event => { if (event.target === dialog) close() })
  dialog.addEventListener('cancel', event => { event.preventDefault(); close() })
  dialog.addEventListener('close', async () => {
    if (dialog.open) return
    stopFilmstripPreview()
    active?.abort()
    await Promise.allSettled(dialog.getAnimations().map(animation => animation.finished))
    if (dialog.open) return
    filmstripPreview.replaceChildren()
    filmstripPreview.hidden = true
  })
}
