import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './style.css'
import './mobile.css'
import { CommandIssue } from './command/input.ts'
import { isPendingCompletion } from './command/completion.ts'
import { commandColorAt, replaceColor } from './command/color-edit.ts'
import { ParticleAssets } from './assets/particle-assets.ts'
import { pointAssets } from './assets/point-assets.ts'
import { compileFormulaDraft, formulaAt, parseCommand } from './command/parse.ts'
import { formulaDraftCompletion } from './command/completion.ts'
import { language, localize, t } from './i18n/locale.ts'
import { locatedDiagnosticText } from './i18n/diagnostics.ts'
import { createPreview } from './preview/create-preview.ts'
import { composePlayback } from './preview/compose-playback.ts'
import { EMPTY_FRAME, TICKS_PER_SECOND, type Frame, type Preview } from './preview/model.ts'
import { Viewport } from './preview/viewport.ts'
import { makeEditor } from './ui/editor.ts'
import { examples, type ExampleId } from './ui/examples.ts'
import { exampleLibrary } from './ui/example-library.ts'
import { languagePicker } from './ui/language-picker.ts'
import { icon, mountLayout } from './ui/layout.ts'
import { Timeline, timecode } from './ui/timeline.ts'
import { editorLink, previewLocation } from './ui/preview-location.ts'
import { connectPreview } from './ui/preview-controller.ts'
import { playerControls } from './ui/player-controls.ts'
import { commandCopy } from './ui/command-copy.ts'
import { sharePreview } from './ui/share-preview.ts'
import { readShareImage } from './ui/share-image.ts'
import { readOriginalShareImage } from './ui/share-clipboard.ts'
import type { ShareState } from './ui/share-payload.ts'
import { exportPreview } from './ui/export-preview.ts'
import { textureLibrary } from './ui/textures.ts'
import { dockWorkspace } from './ui/workspace.ts'
import { formulaInspector } from './ui/formula-inspector.ts'
import { colorPicker } from './ui/color-picker.ts'
import { trackVisualViewport } from './ui/visual-viewport.ts'
import { touchActivation } from './ui/touch.ts'
import { phoneTools } from './ui/phone-tools.ts'
import { animateDialogEscapes } from './ui/dialog-motion.ts'

const root = document.querySelector<HTMLElement>('#app')!
const locationOptions = previewLocation(window.location.search, window.location.hash)
const initialCommand = locationOptions.command ?? examples[0].command
root.dataset.previewOnly = String(locationOptions.only)
mountLayout(root)
trackVisualViewport()
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
if (locationOptions.only && window.self === window.top) {
  const link = get<HTMLAnchorElement>('open-editor')
  link.href = editorLink(window.location.href)
  link.hidden = false
}
const slider = get<HTMLInputElement>('progress')
const panel = get('preview-panel')
const bar = get('timeline')
const docking = locationOptions.only ? undefined : dockWorkspace(get('workspace'))
bar.hidden = !locationOptions.timeline
const diagnostic = get('diagnostic-content')
const outputStatus = get<HTMLDetailsElement>('particle-output-status')
const outputFields = get('particle-output-fields')
const playButton = get<HTMLButtonElement>('play')
const replayButton = get<HTMLButtonElement>('replay')
const stopButton = get<HTMLButtonElement>('stop')
const gridButton = get<HTMLButtonElement>('grid')
const shareButton = get<HTMLButtonElement>('share-preview')
const exportButton = get<HTMLButtonElement>('export-preview')
const player = new Timeline()
const jumps = [
  { button: get<HTMLButtonElement>('previous-second'), by: -TICKS_PER_SECOND },
  { button: get<HTMLButtonElement>('previous-frame'), by: -1 },
  { button: get<HTMLButtonElement>('next-frame'), by: 1 },
  { button: get<HTMLButtonElement>('next-second'), by: TICKS_PER_SECOND },
]

let viewport: Viewport | undefined
const assets = new ParticleAssets(() => {
  viewport?.setFrame(frame)
  updateTextureState()
})
try {
  viewport = new Viewport(get('viewport'), get('axes'), assets, { background: locationOptions.background })
  if (viewport.mode === 'cpu') get('viewport-mode').dataset.i18n = 'viewport.perspectiveCpu'
  if (locationOptions.only) viewport.setGrid(false)
} catch (error) {
  console.error(error)
}
let preview: Preview | undefined
let composeBuffer: ReturnType<typeof composePlayback>
let frame = EMPTY_FRAME
let autoStart = locationOptions.autoplay
let previousTick = -1
let previousTime = performance.now()
let pendingCommand: { source: string; typing?: boolean; readyAt?: number } | undefined
let viewToRestore: ShareState | undefined
let preparingFrame = false
let pendingSeek = false
let selected: ExampleId | undefined
let issue: CommandIssue | undefined
let quietIssue = false
let lastReload = ''
let playShown: boolean | undefined
let toastKey = ''
let toastTimeout = 0
let previousOutputFields = ''
const formulaView = formulaInspector(get('formula-dialog'))
const colors = colorPicker(get('color-dialog'))
const editor = makeEditor(get('editor'), initialCommand, (source, typing) => {
  pendingCommand = { source, typing, readyAt: performance.now() + 100 }
},
  () => assets.catalog, frames => t('textures.frames', { count: frames }), (offset, pointer) => {
    let source = editor.source
    const keyboardFormula = pointer ? undefined : formulaAt(source, offset)
    const color = keyboardFormula ? undefined : commandColorAt(source, offset)
    if (color) {
      colors.open(color.rgba, value => {
        if (source !== editor.source) return false
        editor.replaceArgument(color.from, color.to, replaceColor(color, value))
        return true
      })
      return true
    }
    const initial = keyboardFormula ?? formulaAt(source, offset)
    if (!initial) return false
    let formula = initial
    const ms = 1000 / TICKS_PER_SECOND
    formulaView.open(initial, { time: player.frame * ms, duration: player.duration * ms, members: Math.max(1, frame.count) }, {
      compile: text => compileFormulaDraft(source, formula, text),
      complete: (text, caret, explicit) => formulaDraftCompletion(source, formula, text, caret, explicit),
      apply(draft) {
        if (!draft.formula || editor.source !== source) return false
        editor.replaceArgument(formula.from, formula.to, draft.insert)
        source = editor.source
        formula = draft.formula
        return true
      },
    })
    return true
  }, skipped => toast(skipped ? 'editor.formatPartial' : 'editor.formatted'))
if (locationOptions.camera || locationOptions.tick !== undefined) {
  viewToRestore = { source: editor.source, camera: locationOptions.camera, tick: locationOptions.tick }
}
const wrapButton = get<HTMLButtonElement>('wrap-lines')
const syncWrapButton = () => wrapButton.setAttribute('aria-pressed', String(editor.lineWrapping))
wrapButton.addEventListener('click', () => { editor.toggleLineWrapping(); syncWrapButton() })
syncWrapButton()
const loadPoints = pointAssets(assets, () => { pendingCommand ??= { source: editor.source } })
commandCopy(get('copy'), get('copy-commands-dialog'), () => editor.source)
const shareState = (): ShareState => ({ source: editor.source, camera: viewport?.cameraPose(), tick: player.frame })
const currentScene = () => viewport && preview && !issue && !pendingCommand && !preparingFrame
  ? { preview, viewport, frame } : undefined
const exportScene = () => {
  const current = currentScene()
  return current?.preview.duration ? current : undefined
}
const shareDialog = get<HTMLDialogElement>('share-dialog')
const refreshSharePreview = sharePreview(shareButton, shareDialog, shareState, currentScene)
exportPreview(exportButton, get('export-dialog'), exportScene, () => assets.prepareActive(), shareState)
if (locationOptions.timeline) playerControls(get('viewport'), bar, slider, player, updateFrame)
const library = textureLibrary(assets, () => { pendingCommand ??= { source: editor.source } }, toast)
const languages = languagePicker(get('language-control'), refreshLocale)
const compact = phoneTools(root)
const sampleLibrary = exampleLibrary(get('example-control'), get<HTMLDialogElement>('examples-sheet'), compact, assets, chooseExample)
animateDialogEscapes(root)
let formatter = new Intl.NumberFormat(language())
const number = (value: number) => formatter.format(value)
function write(id: string, value: string) {
  const element = get(id)
  if (element.textContent !== value) element.textContent = value
}

function refreshCommand(source: string, reset = false, typing = false) {
  if (viewToRestore?.source !== source) viewToRestore = undefined
  const shared = viewToRestore
  const example = examples.find(example => example.command === source)
  const parsed = parseCommand(source)
  issue = parsed.issue
  quietIssue = Boolean(typing && issue && (issue.kind === 'incomplete' || isPendingCompletion(source, issue)))
  if (parsed.command) {
    try {
      const model = createPreview(parsed.command, loadPoints)
      composeBuffer?.dispose()
      composeBuffer = composePlayback(source, parsed.command, model.duration)
      preview = model
      assets.setActive(model.textures ?? [])
      if (model.reloadTextures && source !== lastReload) {
        lastReload = source
        assets.reload()
      } else if (!model.reloadTextures) lastReload = ''
      player.replace(model.duration, reset)
      if (shared?.tick !== undefined) player.seek(shared.tick)
      if (autoStart && model.duration > 0) {
        if (player.frame < player.duration) player.toggle()
        autoStart = false
      }
      const framing = reset && example && !model.camera && !shared?.camera ? model.frame(example.poster) : undefined
      viewport?.setPreview(model, reset, framing, shared?.camera)
      viewToRestore = undefined
      preparingFrame = player.frame > 0 && Boolean(model.prepareFrame)
      previousTick = -1
    } catch (error) {
      issue = error instanceof CommandIssue ? error : new CommandIssue('issue.internal', source.length)
      if (!(error instanceof CommandIssue)) console.error(error)
    }
  }
  if (issue) {
    const clear = reset || !source.trim() || issue.key === 'issue.animation'
    if (clear) {
      composeBuffer?.dispose()
      composeBuffer = undefined
      preview = undefined
      preparingFrame = false
      player.replace(0, true)
      viewport?.setPreview(undefined)
      assets.setActive([])
      previousTick = -1
    }
  }
  selected = example?.id
  editor.highlight(parsed.spans, quietIssue ? undefined : issue, parsed.formulas)
  refreshReadouts()
  if (!preparingFrame) updateFrame()
}

function refreshReadouts() {
  const description = issue && !quietIssue && issue.key !== 'issue.empty' ? locatedDiagnosticText(issue, editor.source) : ''
  if (diagnostic.textContent !== description) diagnostic.textContent = description
  diagnostic.parentElement!.dataset.open = String(Boolean(description))
  sampleLibrary.select(selected)
  get<HTMLButtonElement>('copy').disabled = !editor.source
  get<HTMLButtonElement>('clear').disabled = !editor.source
  shareButton.disabled = !editor.source.trim()
  exportButton.disabled = !exportScene()
  refreshSharePreview()
  get('endcode').textContent = timecode(player.duration)
  slider.max = String(Math.max(1, player.duration))
}

function updateFrame() {
  pendingSeek = false
  if (previousTick !== player.frame) {
    const wasPreparing = preparingFrame
    let failed = false
    try {
      // Restore the playhead without replaying the entire edited timeline in one task.
      if (wasPreparing && (pendingCommand || preview?.prepareFrame?.(player.frame, performance.now() + 8) === false)) return
      frame = preview?.frame(player.frame) ?? EMPTY_FRAME
    } catch (error) {
      failed = true
      issue = error instanceof CommandIssue ? error : new CommandIssue('issue.internal', editor.source.length)
      quietIssue = false
      if (!(error instanceof CommandIssue)) console.error(error)
      player.playing = false
      const parsed = parseCommand(editor.source)
      editor.highlight(parsed.spans, issue, parsed.formulas)
    }
    previousTick = player.frame
    preparingFrame = false
    if (wasPreparing || failed) refreshReadouts()
    viewport?.setFrame(frame)
    composeBuffer?.prepare(player.frame)
  }
  const tick = Math.round(player.frame)
  const disabled = !player.duration
  const progress = disabled ? 0 : player.frame / player.duration
  slider.disabled = disabled
  if (slider.valueAsNumber !== tick) slider.value = String(tick)
  slider.style.setProperty('--progress', (progress * 100) + '%')
  const valueText = t('timeline.seconds', { value: (tick / TICKS_PER_SECOND).toFixed(2) })
  if (slider.getAttribute('aria-valuetext') !== valueText) slider.setAttribute('aria-valuetext', valueText)
  const now = timecode(player.frame)
  write('timecode', now)
  write('particle-count', t('viewport.particleCount', { count: number(frame.count) }))
  refreshParticleOutput()
  const empty = get('viewport-empty')
  const unavailable = issue?.kind === 'unsupported' ? issue : undefined
  const hasParticles = frame.count > 0 || frame.segments.length > 0 || Boolean(frame.trails?.length)
  const invalidScene = issue && !quietIssue && issue.key !== 'issue.empty' && (!preview || locationOptions.only && issue.kind === 'error')
  const shownIssue = invalidScene ? issue : unavailable
  empty.dataset.visible = String(!viewport || Boolean(shownIssue) || !hasParticles)
  write('viewport-message', viewport && shownIssue ? locatedDiagnosticText(shownIssue, editor.source) : t(viewport ? 'viewport.empty' : 'viewport.unavailable'))
  playButton.disabled = disabled
  replayButton.disabled = disabled
  stopButton.disabled = disabled || (!player.playing && player.frame === 0)
  if (playShown !== player.playing) {
    playShown = player.playing
    playButton.replaceChildren(icon(player.playing ? 'pause' : 'play'))
    playButton.dataset.tip = player.playing ? 'timeline.pause' : 'timeline.play'
    playButton.title = t(playButton.dataset.tip)
    playButton.setAttribute('aria-label', playButton.title)
  }
  for (const { button, by } of jumps) button.disabled = disabled || (by < 0 ? tick <= 0 : tick >= player.duration)
}

function refreshParticleOutput() {
  const result = frame.nonFinite
  outputStatus.hidden = !result
  if (!result) return
  const overflow = (value: number) => value ? t('viewport.particleOutputOverflow', { count: number(value) }) : ''
  write('particle-output-count', t('viewport.particleOutput', {
    nan: number(result.nan), inf: number(result.positiveInfinity + result.negativeInfinity),
  }) + overflow(result.floatOverflow))
  const fields = result.fields.map(value => t('viewport.particleOutputField', {
    layer: value.layer, field: value.field, nan: number(value.nan),
    plus: number(value.positiveInfinity), minus: number(value.negativeInfinity),
  }) + overflow(value.floatOverflow))
  const key = fields.join('\n')
  if (key === previousOutputFields) return
  previousOutputFields = key
  outputFields.replaceChildren(...fields.map(value => {
    const item = document.createElement('li')
    item.textContent = value
    return item
  }))
}

function toast(key: string) {
  toastKey = key
  get('viewport-toast').textContent = t(key)
  get('viewport-toast').dataset.show = 'true'
  clearTimeout(toastTimeout)
  toastTimeout = window.setTimeout(() => {
    toastKey = ''
    get('viewport-toast').dataset.show = 'false'
  }, 1800)
}

function chooseExample(id: string, touch: boolean) {
  const example = examples.find(example => example.id === id)
  if (!example) return
  if (editor.source !== example.command) editor.replace(example.command, !touch)
  pendingCommand = undefined
  viewToRestore = undefined
  refreshCommand(example.command, true)
}

function refreshLocale() {
  formatter = new Intl.NumberFormat(language())
  localize(root)
  document.title = t('app.title')
  languages.refresh()
  docking?.refresh()
  editor.setLanguage(t('editor.label'), t('editor.placeholder'))
  library.refreshLocale()
  formulaView.refreshLocale()
  updateTextureState()
  if (toastKey) get('viewport-toast').textContent = t(toastKey)
  refreshReadouts()
  updateFrame()
}

function updateTextureState() {
  const { state, missing } = assets.status
  const element = get('texture-state')
  element.dataset.assetState = state
  element.textContent = state === 'loading' ? t('textures.loading') : state === 'error'
    ? t('textures.missing', { name: missing.join(', ') }) : ''
}

get('clear').addEventListener('click', event => editor.replace('', !touchActivation(event)))
const commandFile = get<HTMLInputElement>('command-file')
const commandDrop = get('command-drop')
let latestCommandImport = 0
const isImageFile = (file: File) => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)
async function importCommand(file: File, image = isImageFile(file)) {
  const request = ++latestCommandImport
  try {
    const state = image ? await readShareImage(file) : { source: await file.text() }
    if (request !== latestCommandImport) return
    if (!state) {
      toast('editor.imageOpenError')
      return
    }
    editor.replace(state.source)
    pendingCommand = undefined
    viewToRestore = image ? { ...state, source: editor.source } : undefined
    refreshCommand(editor.source, true)
    toast(image ? 'editor.imageOpened' : 'editor.opened')
  } catch {
    if (request === latestCommandImport) toast(image ? 'editor.imageOpenError' : 'editor.openError')
  }
}
get('open-command').addEventListener('click', () => commandFile.click())
commandFile.addEventListener('change', () => {
  const file = commandFile.files?.[0]
  commandFile.value = ''
  if (file) void importCommand(file)
})
if (!locationOptions.only) {
  const dialogOpen = () => Boolean(root.querySelector('dialog[open]'))
  const allowFileDrop = (event: DragEvent) => {
    const transfer = event.dataTransfer
    if (!transfer?.types.includes('Files')) return
    event.preventDefault()
    commandDrop.hidden = dialogOpen()
    transfer.dropEffect = commandDrop.hidden ? 'none' : 'copy'
  }
  root.addEventListener('dragenter', allowFileDrop, true)
  root.addEventListener('dragover', allowFileDrop, true)
  root.addEventListener('dragleave', event => {
    const next = event.relatedTarget
    if (!(next instanceof Node && root.contains(next))) commandDrop.hidden = true
  })
  root.addEventListener('drop', event => {
    commandDrop.hidden = true
    const files = event.dataTransfer?.files
    if (!files?.length) return
    // Capture file drops before CodeMirror can insert them at the drop position.
    event.preventDefault()
    event.stopPropagation()
    if (dialogOpen()) return
    if (files.length !== 1) toast('editor.dropMultiple')
    else if (!isImageFile(files[0]) && !/\.mcfunction$/i.test(files[0].name)) toast('editor.dropUnsupported')
    else void importCommand(files[0])
  }, true)
  document.addEventListener('paste', event => {
    const clipboard = event.clipboardData
    if (!clipboard) return
    const image = readOriginalShareImage(clipboard)
      ?? Array.from(clipboard.files).find(isImageFile)
      ?? Array.from(clipboard.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
    if (!image) return
    event.preventDefault()
    event.stopPropagation()
    void importCommand(image, true)
  }, true)
}
get('inspect-command').addEventListener('click', () => {
  if (!editor.inspectSelection()) toast('editor.inspectHint')
})
get('format-command').addEventListener('click', event => editor.format(!touchActivation(event)))
gridButton.addEventListener('click', () => {
  const enabled = gridButton.getAttribute('aria-pressed') !== 'true'
  gridButton.setAttribute('aria-pressed', String(enabled))
  viewport?.setGrid(enabled)
})
get('fit').addEventListener('click', () => viewport?.fit(false))
get('reset-view').addEventListener('click', () => viewport?.fit(true))
const fullscreenControl = get('fullscreen')
fullscreenControl.addEventListener('click', async () => {
  if (document.fullscreenElement === panel) {
    await document.exitFullscreen().catch(() => toast('viewport.fullscreenError'))
  } else if (panel.hasAttribute('data-expanded')) {
    panel.removeAttribute('data-expanded')
  } else {
    if (document.fullscreenEnabled && panel.requestFullscreen) {
      try { await panel.requestFullscreen(); return } catch { /* Use the in-page fullscreen mode. */ }
    }
    panel.setAttribute('data-expanded', '')
  }
})
function syncFullscreen() {
  const expanded = panel.hasAttribute('data-expanded')
  const full = document.fullscreenElement === panel || expanded
  const control = fullscreenControl
  control.dataset.tip = full ? 'viewport.exitFullscreen' : 'viewport.fullscreen'
  control.replaceChildren(icon(full ? 'minimize' : 'maximize'))
  for (const element of root.querySelectorAll<HTMLElement>('.top-bar, .sidebar, #editor-splitter')) element.inert = expanded
  docking?.refresh()
  localize(root)
}
document.addEventListener('fullscreenchange', syncFullscreen)
new MutationObserver(syncFullscreen).observe(panel, { attributeFilter: ['data-expanded'] })
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  commandDrop.hidden = true
  if (!document.querySelector('dialog[open]')) panel.removeAttribute('data-expanded')
})
playButton.addEventListener('click', () => { player.toggle(); updateFrame() })
replayButton.addEventListener('click', () => { player.replay(); updateFrame() })
stopButton.addEventListener('click', () => { player.seek(0); updateFrame() })
slider.addEventListener('input', () => {
  player.seek(slider.valueAsNumber)
  pendingSeek = true
})
for (const { button, by } of jumps) button.addEventListener('click', () => { player.step(by, Math.abs(by) > 1); updateFrame() })

function render(time: number) {
  const dt = (time - previousTime) / 1000
  previousTime = time
  const refresh = pendingCommand && time >= (pendingCommand.readyAt ?? 0) ? pendingCommand : undefined
  if (refresh) {
    const { source, typing } = refresh
    pendingCommand = undefined
    refreshCommand(source, false, typing)
  }
  // Keep all share sizes and the embedded playhead on the same frame.
  if (player.playing && !preparingFrame && !shareDialog.open) {
    if (composeBuffer?.ready(time) !== false) player.advance(dt, locationOptions.only && locationOptions.loop !== false)
  } else composeBuffer?.resetStart()
  if ((!refresh || !preparingFrame) && (pendingSeek || previousTick !== player.frame)) updateFrame()
  if (!shareDialog.open) viewport?.render(dt)
  requestAnimationFrame(render)
}

refreshLocale()
refreshCommand(editor.source, true)
if (locationOptions.controller) {
  connectPreview(locationOptions.controller, player, source => {
    if (editor.source !== source) editor.replace(source)
    pendingCommand = undefined
    viewToRestore = undefined
    autoStart = false
    refreshCommand(editor.source, true)
    return Boolean(viewport && preview && !issue)
  }, updateFrame)
}
requestAnimationFrame(render)
