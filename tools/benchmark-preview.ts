import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [input, output, channel = 'chrome', mode] = process.argv.slice(2)
if (!input || !output) {
  throw new Error('Usage: node tools/benchmark-preview.ts scene.mcfunction output-directory [chrome|msedge|chromium] [images]')
}
const source = await readFile(input, 'utf8')
await mkdir(output, { recursive: true })

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({
  channel: channel === 'chromium' ? undefined : channel,
  args: ['--enable-unsafe-swiftshader', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
    '--disable-frame-rate-limit', '--disable-gpu-vsync'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  })
  const browserErrors: string[] = []
  page.on('pageerror', error => browserErrors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(message.text())
    if (message.text().startsWith('Benchmark ')) console.info(message.text())
  })
  await page.goto(server.resolvedUrls!.local[0] + 'tools/render-scene.html', { waitUntil: 'networkidle' })
  const results = await page.evaluate(async ({ scene, imagesOnly }) => {
    // Vite serves the same source modules as the interactive preview.
    const imports = [
      '/src/assets/particle-assets.ts', '/src/assets/point-assets.ts', '/src/command/parse.ts',
      '/src/preview/create-preview.ts', '/src/preview/viewport.ts', '/src/preview/compose-playback.ts', '/src/ui/timeline.ts',
    ]
    const [{ ParticleAssets }, { pointAssets }, { parseCommand }, { createPreview }, { Viewport }, { composePlayback }, { Timeline }] =
      await Promise.all(imports.map(path => import(path)))
    const assets = new ParticleAssets(() => {})
    const parsed = parseCommand(scene)
    if (parsed.issue || !parsed.command) throw new Error(JSON.stringify(parsed.issue))
    const start = performance.now()
    const resolve = pointAssets(assets, () => {})
    let model = createPreview(parsed.command, resolve)
    const preparationMs = performance.now() - start
    assets.setActive(model.textures ?? [])
    const missing = await assets.prepareActive()
    if (missing.length) throw new Error(missing.join(', '))
    const host = document.querySelector('#render-host')!
    const view = new Viewport(host, undefined, assets)
    view.setGrid(false)
    view.setPreview(model, true)
    const canvas = host.querySelector('canvas')!
    const gl = canvas.getContext('webgl2')
    if (!gl) throw new Error('The benchmark requires WebGL2.')
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const images: Record<string, string> = {}
    const peaks = []
    let draws = 0, instanced = 0
    const drawArrays = gl.drawArrays.bind(gl), drawElements = gl.drawElements.bind(gl)
    const drawArraysInstanced = gl.drawArraysInstanced.bind(gl), drawElementsInstanced = gl.drawElementsInstanced.bind(gl)
    gl.drawArrays = (...args) => { draws++; drawArrays(...args) }
    gl.drawElements = (...args) => { draws++; drawElements(...args) }
    gl.drawArraysInstanced = (...args) => { draws++; instanced++; drawArraysInstanced(...args) }
    gl.drawElementsInstanced = (...args) => { draws++; instanced++; drawElementsInstanced(...args) }
    const render = (tick: number) => {
      const begin = performance.now()
      const frame = model.frame(tick)
      const evaluated = performance.now()
      view.setFrame(frame)
      draws = 0
      instanced = 0
      view.render(1)
      return { evalMs: evaluated - begin, submitMs: performance.now() - evaluated, draws, instanced,
        samples: frame.count, points: frame.points.length, segments: frame.segments.length }
    }
    console.info('Benchmark warming preview')
    if (!imagesOnly) for (let i = 0; i < 280; i++) model.frame(i)
    // Drain commands outside the timed CPU span so a previous frame cannot
    // drift into the current sample as driver backpressure.
    const complete = () => gl.finish()
    view.render(1)
    const initialCamera = view.camera.position.clone()
    const target = view.controls.target.clone()
    const offset = initialCamera.clone().sub(target)
    const axis = offset.clone().set(0, 1, 0)
    for (const seconds of [5.8, 8.4]) {
      console.info(`Benchmark peak ${seconds}s`)
      const tick = seconds * 20
      const frames = Array.from({ length: imagesOnly ? 0 : 45 }, (_, i) => {
        const result = render(tick + (i % 7 - 3) * .013)
        complete()
        return result
      }).slice(15)
      const exact = render(tick)
      peaks.push({ seconds, ...exact, evalMs: median(frames.map(f => f.evalMs)) ?? exact.evalMs,
        submitMs: median(frames.map(f => f.submitMs)) ?? exact.submitMs })
      for (const angle of [0, 77, 159, 242]) {
        view.camera.position.copy(offset).applyAxisAngle(axis, angle * Math.PI / 180).add(target)
        view.camera.lookAt(target)
        view.controls.update()
        render(tick)
        images[`${seconds}s-${angle}deg`] = canvas.toDataURL()
      }
      view.camera.position.copy(initialCamera)
      view.controls.update()
    }
    view.camera.position.set(0, 0, 56)
    view.controls.target.set(0, 0, 0)
    view.controls.update()
    const distant = { position: [0, 0, 0], look: { glow: true, texture: 'square', size: [22, 22] }, color: [1, 0, 0, .6], scale: 1 }
    const near = { ...distant, position: [0, 0, .0000002], color: [0, 0, 1, .6] }
    const fadeFrom = { ...distant, position: [-14, -10, 2], color: [1, 1, 1, 0] }
    const fadeTo = { ...distant, position: [14, -10, 2], color: [1, 1, 1, .8] }
    view.setFrame({
      count: 5, points: [near, distant],
      segments: [{ from: fadeFrom, to: fadeTo, before: [-17, -6, 2], after: [16, -6, 2] }],
    })
    view.render(1)
    images['near-overlap-fading-ribbon'] = canvas.toDataURL()
    view.camera.position.copy(initialCamera)
    view.controls.target.copy(target)
    view.controls.update()

    const playback = []
    if (!imagesOnly) {
      console.info('Benchmark continuous playback')
      model = createPreview(parsed.command, resolve)
      const worker = composePlayback(scene, parsed.command, model.duration)
      const timeline = new Timeline()
      timeline.replace(model.duration, true)
      timeline.replay()
      render(0)
      worker?.prepare(0)
      const yieldFrame = () => new Promise<void>(resolve => setTimeout(resolve, 0))
      while (worker?.ready(performance.now()) === false) await yieldFrame()
      const first = performance.now()
      let previous = first
      const frames: { tick: number; time: number }[] = []
      // The hidden browser can suspend requestAnimationFrame. Use the same
      // Timeline and workers as the player, with an unpaced GPU completion loop.
      while (timeline.playing) {
        const now = performance.now()
        timeline.advance((now - previous) / 1000)
        previous = now
        render(timeline.frame)
        worker?.prepare(timeline.frame)
        complete()
        frames.push({ tick: timeline.frame, time: performance.now() })
        await yieldFrame()
      }
      worker?.dispose()
      const fps = (selected: typeof frames) => (selected.length - 1) * 1000 / (selected.at(-1)!.time - selected[0].time)
      playback.push({ elapsed: (performance.now() - first) / 1000, frames: frames.length, fps: fps(frames) })
      for (const seconds of [5.8, 8.4]) {
        const window = frames.filter(({ tick }) => Math.abs(tick - seconds * 20) <= 15)
        playback.push({ seconds, frames: window.length, fps: window.length > 1 ? fps(window) : null })
      }
    }
    return { renderer, size: [canvas.width, canvas.height], preparationMs, peaks, playback, images }
  }, { scene: source, imagesOnly: mode === 'images' })
  if (browserErrors.length) throw new Error(browserErrors.join('\n'))
  const { images, ...report } = results
  for (const [id, png] of Object.entries(images)) {
    await writeFile(resolve(output, id + '.png'), Buffer.from(png.split(',')[1], 'base64'))
  }
  await writeFile(resolve(output, 'results.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
  await server.close()
}
