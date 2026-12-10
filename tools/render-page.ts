import { ParticleAssets } from '../src/assets/particle-assets.ts'
import { pointAssets } from '../src/assets/point-assets.ts'
import { CommandIssue } from '../src/command/input.ts'
import { parseCommand } from '../src/command/parse.ts'
import { createPreview } from '../src/preview/create-preview.ts'
import { filmstripCanvas, sceneCanvas } from '../src/preview/export-canvas.ts'
import { TICKS_PER_SECOND, type Preview } from '../src/preview/model.ts'
import { ParticleOutputReport, type ParticleDiagnostics } from '../src/preview/particle-output.ts'
import { Viewport } from '../src/preview/viewport.ts'
import { formatDiagnostic } from './command-diagnostic.ts'

declare global {
  interface Window {
    particleRender: {
      prepare(source: string, grid: boolean): Promise<{ seconds: number }>
      image(seconds: number): string
      filmstrip(times: number[], columns: number): string
      nonFinite(): ParticleDiagnostics | undefined
    }
  }
}

const host = document.querySelector<HTMLElement>('#render-host')!
const files = document.querySelector<HTMLInputElement>('#render-assets')!
const assets = new ParticleAssets(() => {})
let notifyPoint: (() => void) | undefined
const resolvePoints = pointAssets(assets, () => notifyPoint?.())
let output: ReturnType<typeof sceneCanvas>
let viewport: Viewport
let model: Preview
let sourceCanvas: HTMLCanvasElement
let sourceText: string
let report = new ParticleOutputReport()
const renderedTimes = new Set<number>()

const explain = (error: CommandIssue) => new Error(formatDiagnostic(error, sourceText))

async function prepare(source: string, grid: boolean) {
  report = new ParticleOutputReport()
  renderedTimes.clear()
  sourceText = source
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
  output = sceneCanvas(sourceCanvas.width, sourceCanvas.height)
  return { seconds: model.duration / TICKS_PER_SECOND }
}

function frameAt(seconds: number) {
  const tick = seconds * TICKS_PER_SECOND
  try {
    const frame = model.frame(tick)
    if (frame.nonFinite && !renderedTimes.has(tick)) {
      renderedTimes.add(tick)
      report.merge(frame.nonFinite)
    }
    viewport.setFrame(frame)
  }
  catch (error) { throw error instanceof CommandIssue ? explain(error) : error }
  viewport.render(0)
  output.draw(sourceCanvas)
  return output.canvas
}

function filmstrip(times: number[], columns: number) {
  const strip = filmstripCanvas(output.canvas, times.length, columns)
  for (const [index, time] of times.entries()) {
    frameAt(time)
    strip.add(index, time)
  }
  return strip.canvas.toDataURL('image/png')
}

window.particleRender = {
  prepare,
  image: seconds => frameAt(seconds).toDataURL('image/png'),
  filmstrip,
  nonFinite: () => report.result,
}
