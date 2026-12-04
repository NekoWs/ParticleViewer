import { ParticleAssets } from '../src/assets/particle-assets.ts'
import { pointAssets } from '../src/assets/point-assets.ts'
import { CommandIssue } from '../src/command/input.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { TICKS_PER_SECOND, type Preview } from '../src/preview/model.ts'
import { Viewport } from '../src/preview/viewport.ts'
import { timecode } from '../src/ui/timeline.ts'
import { diagnosticText } from '../src/i18n/diagnostics.ts'
import { setLanguage } from '../src/i18n/locale.ts'

declare global {
  interface Window {
    particleRender: {
      prepare(source: string, grid: boolean): Promise<{ seconds: number }>
      image(seconds: number): string
      filmstrip(times: number[], columns: number): string
    }
  }
}

setLanguage('en')
const host = document.querySelector<HTMLElement>('#render-host')!
const files = document.querySelector<HTMLInputElement>('#render-assets')!
const assets = new ParticleAssets(() => {})
let notifyPoint: (() => void) | undefined
const resolvePoints = pointAssets(assets, () => notifyPoint?.())
const previewCanvas = document.createElement('canvas')
const canvas = previewCanvas.getContext('2d', { alpha: false })!
let viewport: Viewport
let model: Preview
let sourceCanvas: HTMLCanvasElement

const explain = (error: CommandIssue) => new Error(diagnosticText(error) + ' [' + error.key + ' at ' + error.offset + ']')

async function prepare(source: string, grid: boolean) {
  const parsed = parseCommand(source)
  if (parsed.issue) throw explain(parsed.issue)
  if (!parsed.command) throw new Error('Enter at least one ParticleDrawing command.')
  if (files.files?.length) await assets.importFiles(files.files)
  for (;;) {
    const loaded = new Promise<void>(resolve => { notifyPoint = resolve })
    try {
      model = createPreview(parsed.command, resolvePoints)
      break
    } catch (error) {
      if (error instanceof CommandIssue && error.key === 'issue.pointLoading') await loaded
      else throw error instanceof CommandIssue ? explain(error) : error
    } finally { notifyPoint = undefined }
  }
  if (!model.duration) throw new Error('The command has no playable scene.')
  assets.setActive(model.textures ?? [])
  const missing = await assets.prepareActive()
  if (missing.length) throw new Error('Unable to load particle textures: ' + missing.join(', '))
  viewport = new Viewport(host, undefined, assets)
  viewport.setGrid(grid)
  viewport.setPreview(model, true)
  sourceCanvas = host.querySelector('canvas')!
  previewCanvas.width = sourceCanvas.width
  previewCanvas.height = sourceCanvas.height
  return { seconds: model.duration / TICKS_PER_SECOND }
}

function frameAt(seconds: number) {
  const tick = seconds * TICKS_PER_SECOND
  try { viewport.setFrame(model.frame(tick)) }
  catch (error) { throw error instanceof CommandIssue ? explain(error) : error }
  viewport.render(0)
  const { width, height } = previewCanvas
  canvas.save()
  canvas.scale(width, height)
  const background = canvas.createRadialGradient(.52, .46, 0, .52, .46, .73)
  background.addColorStop(0, '#232337')
  background.addColorStop(.58, '#191d2b')
  background.addColorStop(1, '#0f121a')
  canvas.fillStyle = background
  canvas.fillRect(0, 0, 1, 1)
  canvas.restore()
  canvas.drawImage(sourceCanvas, 0, 0)
  return previewCanvas
}

function filmstrip(times: number[], columns: number) {
  const width = Math.min(320, previewCanvas.width)
  const height = Math.round(previewCanvas.height * width / previewCanvas.width)
  const pad = 12, gap = 8, offset = 23, rowHeight = height + 56
  const strip = document.createElement('canvas')
  strip.width = 2 * pad + columns * width + (columns - 1) * gap
  strip.height = rowHeight * Math.ceil(times.length / columns)
  const context = strip.getContext('2d', { alpha: false })!
  context.fillStyle = '#0d0f15'
  context.fillRect(0, 0, strip.width, strip.height)
  context.font = '12px monospace'
  for (const [index, time] of times.entries()) {
    const left = pad + index % columns * (width + gap)
    const top = rowHeight * Math.floor(index / columns)
    context.fillStyle = '#20232e'
    context.fillRect(left - 4, top + 4, width + 8, rowHeight - 8)
    context.drawImage(frameAt(time), left, top + offset, width, height)
    context.fillStyle = '#0d0f15'
    for (let dx = 5; dx + 11 <= width; dx += 21) {
      context.fillRect(left + dx, top + 9, 11, 6)
      context.fillRect(left + dx, top + rowHeight - 14, 11, 6)
    }
    context.fillStyle = '#dce0ec'
    context.fillText(timecode(time * TICKS_PER_SECOND), left + 4, top + offset + height + 13)
  }
  return strip.toDataURL('image/png')
}

window.particleRender = {
  prepare,
  image: seconds => frameAt(seconds).toDataURL('image/png'),
  filmstrip,
}
