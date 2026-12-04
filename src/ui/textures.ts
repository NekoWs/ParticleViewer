import type { ParticleAssets, TexturePreview } from '../assets/particle-assets.ts'
import { normalizeRef, textureCandidates, textureFrameRect } from '../assets/texture-reference.ts'
import { t } from '../i18n/locale.ts'
import { icon } from './layout.ts'
import { touchActivation } from './touch.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

type Choice = ReturnType<typeof textureCandidates>[number]

export function textureLibrary(assets: ParticleAssets, changed: () => void, toast: (key: string) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#textures-dialog')!
  const search = dialog.querySelector<HTMLInputElement>('#texture-search')!
  const files = dialog.querySelector<HTMLInputElement>('#texture-files')!
  const list = dialog.querySelector<HTMLElement>('#texture-list')!
  const status = dialog.querySelector<HTMLElement>('#texture-import-status')!
  const canvas = dialog.querySelector<HTMLCanvasElement>('#texture-preview-image')!
  const name = dialog.querySelector<HTMLElement>('#texture-preview-name')!
  const size = dialog.querySelector<HTMLElement>('#texture-preview-size')!
  const index = dialog.querySelector<HTMLElement>('#texture-frame-index')!
  const message = dialog.querySelector<HTMLElement>('#texture-preview-message')!
  const slider = dialog.querySelector<HTMLInputElement>('#texture-frame')!
  const copySelected = dialog.querySelector<HTMLButtonElement>('#texture-copy')!
  const previous = dialog.querySelector<HTMLButtonElement>('#texture-previous')!
  const play = dialog.querySelector<HTMLButtonElement>('#texture-play')!
  const next = dialog.querySelector<HTMLButtonElement>('#texture-next')!
  let importKey = ''
  let selected: Choice | undefined
  let preview: TexturePreview | undefined
  let previewKey = 'textures.noSelection'
  let frame = 0
  let playing = false
  let animation = 0
  let generation = 0
  let visibility: IntersectionObserver | undefined
  const thumbnails = new WeakMap<HTMLCanvasElement, string>()
  let rows: { label: string; element: HTMLButtonElement }[] = []

  async function copy(choice: Choice) {
    try {
      await navigator.clipboard.writeText(choice.apply)
      status.textContent = t('textures.copied', { name: choice.label })
    } catch { status.textContent = t('editor.copyError'); toast('editor.copyError') }
  }

  function render() {
    search.placeholder = t('textures.search')
    status.textContent = importKey ? t(importKey) : assets.status.sources ? t('textures.imported', { count: assets.status.sources }) : ''
    const options = textureCandidates(search.value.trim(), assets.catalog)
    visibility?.disconnect()
    visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const thumb = entry.target as HTMLCanvasElement
        const texture = thumbnails.get(thumb)!
        visibility?.unobserve(thumb)
        void assets.preview(texture).then(preview => { if (preview && thumb.isConnected) paintTexture(thumb, preview, 0) }).catch(() => {})
      }
    }, { root: list, rootMargin: '55px 0px' })
    rows = []
    const items = options.map(choice => {
      const { label, frames } = choice
      const row = document.createElement('div')
      row.className = 'texture-row'
      const item = document.createElement('button')
      item.type = 'button'
      item.className = 'texture-choice'
      const thumb = document.createElement('canvas')
      thumb.width = 60; thumb.height = 60
      thumb.className = 'texture-thumb'
      thumb.setAttribute('aria-hidden', 'true')
      thumbnails.set(thumb, label)
      visibility?.observe(thumb)
      const title = document.createElement('code')
      title.textContent = label
      const frameCount = document.createElement('span')
      const fixed = normalizeRef(label)?.frame
      frameCount.textContent = fixed === undefined ? t('textures.frames', { count: frames }) : '#' + fixed
      frameCount.className = 'texture-frame-count'
      item.append(thumb, title, frameCount)
      item.title = t('textures.previewName', { name: label })
      item.setAttribute('aria-label', item.title)
      item.addEventListener('click', () => select(choice))
      rows.push({ label, element: item })
      const copyButton = document.createElement('button')
      copyButton.type = 'button'
      copyButton.className = 'icon-button texture-copy-choice'
      copyButton.title = t('textures.copy', { name: label })
      copyButton.setAttribute('aria-label', copyButton.title)
      copyButton.append(icon('copy'))
      copyButton.addEventListener('click', () => void copy(choice))
      row.append(item, copyButton)
      return row
    })
    if (!items.length) {
      const none = document.createElement('p')
      none.textContent = t('textures.noResults')
      list.replaceChildren(none)
    } else list.replaceChildren(...items)
    const preserved = options.find(option => option.label === selected?.label)
    if (preserved) { selected = preserved; showSelection() }
    else select(options.find(option => option.label === 'particledrawing:builtin/soft_dot') ?? options[0])
  }

  function select(choice?: Choice) {
    const ticket = ++generation
    stop()
    selected = choice
    preview = undefined
    frame = 0
    previewKey = choice ? 'textures.previewLoading' : 'textures.noSelection'
    showSelection()
    if (!choice) return
    void assets.preview(choice.label).then(result => {
      if (ticket !== generation) return
      preview = result
      previewKey = result ? '' : 'textures.previewError'
      showSelection()
    }).catch(() => {
      if (ticket !== generation) return
      previewKey = 'textures.previewError'
      showSelection()
    })
  }

  function showSelection() {
    for (const row of rows) row.element.setAttribute('aria-pressed', String(row.label === selected?.label))
    name.textContent = selected?.label ?? ''
    copySelected.disabled = !selected
    draw()
  }

  function draw() {
    message.textContent = previewKey ? t(previewKey) : ''
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    canvas.parentElement!.dataset.state = preview ? 'ready' : previewKey === 'textures.previewLoading' ? 'loading' : 'idle'
    size.textContent = preview ? `${preview.width} × ${preview.height}` : ''
    index.textContent = preview ? t(preview.frames === 1 ? 'textures.fixedFrame' : 'textures.frame',
      { current: frame + preview.firstFrame, count: preview.frames }) : ''
    if (preview) paintTexture(canvas, preview, frame)
    const disabled = !preview || preview.frames <= 1
    previous.disabled = disabled
    play.disabled = disabled
    next.disabled = disabled
    slider.disabled = disabled
    slider.max = String(Math.max(1, (preview?.frames ?? 0) - 1))
    slider.value = String(frame)
    slider.setAttribute('aria-valuetext', index.textContent)
    const key = playing ? 'textures.pauseFrames' : 'textures.playFrames'
    if (play.dataset.tip !== key || play.getAttribute('aria-pressed') !== String(playing)) {
      play.dataset.tip = key
      play.replaceChildren(icon(playing ? 'pause' : 'play'))
      play.setAttribute('aria-pressed', String(playing))
    }
    play.title = t(key)
    play.setAttribute('aria-label', play.title)
  }

  function stop() {
    playing = false
    cancelAnimationFrame(animation)
  }

  function step(delta: number) {
    if (!preview) return
    stop()
    frame = (frame + preview.frames + delta) % preview.frames
    draw()
  }

  document.getElementById('textures')!.addEventListener('click', event => {
    openDialog(dialog)
    render()
    if (!touchActivation(event)) search.focus()
  })
  document.getElementById('texture-close')!.addEventListener('click', () => void closeDialog(dialog))
  dialog.addEventListener('click', event => { if (event.target === dialog) void closeDialog(dialog) })
  dialog.addEventListener('close', () => { stop(); visibility?.disconnect() })
  search.addEventListener('input', render)
  copySelected.addEventListener('click', () => { if (selected) void copy(selected) })
  previous.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  slider.addEventListener('input', () => { stop(); frame = slider.valueAsNumber; draw() })
  play.addEventListener('click', () => {
    if (!preview || preview.frames < 2) return
    if (playing) { stop(); draw(); return }
    playing = true
    const count = preview.frames, fps = preview.fps ?? 10, first = frame, start = performance.now()
    draw()
    const update = (now: number) => {
      if (!playing) return
      const next = (first + Math.floor((now - start) * fps / 1000)) % count
      if (next !== frame) { frame = next; draw() }
      animation = requestAnimationFrame(update)
    }
    animation = requestAnimationFrame(update)
  })
  dialog.querySelector('#texture-import')!.addEventListener('click', () => files.click())
  files.addEventListener('change', async () => {
    if (!files.files?.length) return
    const picked = Array.from(files.files)
    files.value = ''
    importKey = 'textures.importing'
    render()
    try {
      await assets.importFiles(picked)
      importKey = ''
      changed()
      if (selected) select(selected)
    } catch { importKey = 'textures.importError' }
    render()
  })
  return { refreshLocale() { if (dialog.open) render() } }
}

function paintTexture(canvas: HTMLCanvasElement, preview: TexturePreview, frame: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { x, y, width, height } = textureFrameRect(preview, frame)
  const scale = Math.min(canvas.width / width, canvas.height / height) * .88
  const fit = scale >= 1 ? Math.max(1, Math.floor(scale)) : scale
  const w = Math.max(1, Math.round(width * fit)), h = Math.max(1, Math.round(height * fit))
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(preview.source, x, y, width, height, Math.floor((canvas.width - w) / 2), Math.floor((canvas.height - h) / 2), w, h)
}
