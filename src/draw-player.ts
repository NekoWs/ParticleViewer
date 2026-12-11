import { ParticleAssets } from './assets/particle-assets.ts'
import { parseCommand } from './command/parse.ts'
import { drawing } from './preview/drawing.ts'
import { EMPTY_FRAME, type Preview } from './preview/model.ts'
import { Viewport } from './preview/viewport.ts'
import { connectPreview } from './ui/preview-controller.ts'
import { previewLocation } from './ui/preview-location.ts'
import { Timeline } from './ui/timeline.ts'

// The single-draw entry shares the editor's drawing pipeline without loading
// the editor UI, emitter simulation or the bitmap font for compose text.
const options = previewLocation(location.search, location.hash)
const host = document.querySelector<HTMLElement>('#viewport')!
const player = new Timeline()
const assets = new ParticleAssets(() => updateFrame())
const viewport = new Viewport(host, undefined, assets, {
  background: options.background, orbitOnly: Boolean(options.controller),
})
viewport.setGrid(false)
let model: Preview | undefined

function updateFrame() {
  viewport.setFrame(model?.frame(player.frame) ?? EMPTY_FRAME)
}

function load(source: string) {
  player.replace(0, true)
  model = undefined
  try {
    const { command, issue } = parseCommand(source)
    if (command?.kind === 'draw' && !issue) {
      const next = drawing(command)
      const first = next.frame(0)
      viewport.setPreview(next, true, first)
      model = next
      player.replace(next.duration, true)
      assets.setActive(next.textures ?? [])
      viewport.setFrame(first)
      return true
    }
  } catch { /* A malformed drawing must not leave the previous scene visible. */ }
  viewport.setPreview(undefined)
  viewport.setFrame(EMPTY_FRAME)
  return false
}

if (options.command && load(options.command)) {
  if (options.camera) viewport.setPreview(model, true, undefined, options.camera)
  if (options.tick !== undefined) player.seek(options.tick)
  if (options.autoplay && player.frame < player.duration) player.toggle()
  updateFrame()
}
if (options.controller) connectPreview(options.controller, player, load, updateFrame)

let previous = performance.now()
function render(now: number) {
  const dt = (now - previous) / 1000
  previous = now
  if (player.playing) {
    player.advance(dt, options.loop !== false)
    updateFrame()
  }
  viewport.render(dt)
  requestAnimationFrame(render)
}
requestAnimationFrame(render)
