import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import type {} from '../tools/render-page.ts'

const fixture = new URL('./fixtures/render-parity.mcfunction', import.meta.url)
const ribbonFixture = new URL('./fixtures/compose-ribbon-parity.mcfunction', import.meta.url)

test('scene pixels preserve display RGB, ordered emission, soft alpha, ribbon joins, and valid formula samples', async t => {
  let browser: Browser
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error
    t.skip('Install Playwright Chromium to run the framebuffer regression.')
    return
  }
  t.after(() => browser.close())
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.close())
  await server.listen()
  const { port } = server.httpServer!.address() as AddressInfo
  const [source, ribbonSource] = await Promise.all([readFile(fixture, 'utf8'), readFile(ribbonFixture, 'utf8')])
  const ribbonPixels = new Map<string, Awaited<ReturnType<typeof readRibbonPixels>>>()
  for (const mode of ['webgl', 'cpu', 'oit'] as const) await t.test(mode, async () => {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, reducedMotion: 'reduce' })
    try {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      if (mode === 'cpu') await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...options: unknown[]) {
          if (type === 'webgl2') return null
          return Reflect.apply(getContext, this, [type, ...options])
        } as typeof getContext
      })
      await page.goto(`http://127.0.0.1:${port}/tools/render-scene.html${mode === 'oit' ? '?transparency=oit' : ''}`)
      const result = await page.evaluate(async source => {
        await window.particleRender.prepare(source, false)
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        const context = canvas.getContext('2d', { willReadFrequently: true })!
        async function frame(seconds: number) {
          const image = new Image()
          image.src = window.particleRender.image(seconds)
          await image.decode()
          context.drawImage(image, 0, 0)
        }
        function rgb(x: number, y: number) {
          const scale = 180 / Math.tan(Math.PI / 8) / 14
          const [r, g, b] = context.getImageData(Math.floor(320 + x * scale), Math.floor(180 - y * scale), 1, 1).data
          return [r, g, b]
        }
        await frame(.1)
        const gray = [rgb(-5.5, 3.5), rgb(-3, 3.5)]
        const shell = [-5, -2, 1, 4].map(x => rgb(x, 1))
        const almostOpaqueCube = rgb(0, 3.5)
        const fog = [-4, -3.5, -2.8].map(x => rgb(x, -3)[0])
        const seam = [1, 1.5, 2, 2.5, 3].map(x => rgb(x, -3)[0])
        const before = rgb(3, 3.5), sibling = rgb(5, 3.5)
        const diagnostics = window.particleRender.nonFinite()
        await frame(1.1)
        const recovered = rgb(3, 3.5), halfCube = rgb(0, 3.5)
        await frame(2)
        return { mode: document.querySelector('main')!.dataset.renderer, gray, shell, fog, seam,
          before, sibling, recovered, diagnostics, cube: [almostOpaqueCube, halfCube, rgb(0, 3.5)] }
      }, source)
      await page.reload()
      const bloom = await page.evaluate(async () => {
        // Symmetric pairs share the same background brightness.
        const xs = [-3, 3, -9, 9]
        const src = ['pdraw camera look 0 128 14 0 128 0 45 0']
        for (const [i, suffix] of ['', ' emission 1.6 bloom native', ' emission 1.6 bloom auto', ' emission 1.6 bloom custom'].entries()) {
          src.push('pdraw particle draw dot at ' + xs[i] + ' 128 0 look color aqua size 0.65' + suffix + ' life 200')
        }
        await window.particleRender.prepare(src.join('\n'), false)
        const image = new Image()
        image.src = window.particleRender.image(.1)
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        const context = canvas.getContext('2d', { willReadFrequently: true })!
        context.drawImage(image, 0, 0)
        const samples = xs.map(x => Math.floor(320 + x * 180 / Math.tan(Math.PI / 8) / 14))
        return samples.map(x => [0, 13].map(y => context.getImageData(x, 180 + y, 1, 1).data[1]))
      })
      t.diagnostic(JSON.stringify({ bloom }))
      assert.ok(bloom.every(sample => sample[0] > 100))
      assert.ok(Math.abs(bloom[0][1] - bloom[1][1]) <= 2)
      assert.ok(Math.abs(bloom[2][1] - bloom[3][1]) <= 6)
      assert.ok(bloom[2][1] > bloom[1][1] + 30 && bloom[3][1] > bloom[1][1] + 30)
      t.diagnostic(JSON.stringify(result))
      assert.deepEqual(errors, [])
      assert.equal(result.mode, mode === 'cpu' ? 'cpu' : 'webgl')
      if (mode === 'oit') {
        assert.ok(result.gray.flat().every(channel => Math.abs(channel - 26) <= 1))
        return
      }
      assert.deepEqual(result.gray, [[26, 26, 26], [26, 26, 26]])
      const [opaque, almostOpaque, half, clear] = result.shell
      assert.deepEqual(opaque, [26, 26, 26])
      assert.ok(almostOpaque[0] >= opaque[0] && almostOpaque[0] - opaque[0] <= 12, JSON.stringify(result.shell))
      assert.ok(half[1] > almostOpaque[1] + 25 && clear[1] > half[1] + 25, JSON.stringify(result.shell))
      assert.ok(result.cube[0][0] <= 38, JSON.stringify(result.cube))
      assert.ok(result.cube[1][1] > result.cube[0][1] + 25 && result.cube[2][1] > result.cube[1][1] + 25, JSON.stringify(result.cube))
      const [fog, softEdge, backdrop] = result.fog
      assert.ok(fog > softEdge && softEdge > backdrop, String(result.fog))
      assert.ok(Math.max(...result.seam) - Math.min(...result.seam) <= 8, String(result.seam))
      assert.ok(result.sibling[1] > 100 && result.recovered[1] > 100 && result.before[1] < 60, JSON.stringify(result))
      assert.deepEqual(result.diagnostics?.fields, [{
        layer: 'nonfinite', field: 'pos.x', nan: 1, positiveInfinity: 0, negativeInfinity: 0, floatOverflow: 0,
      }])

      await page.goto(`http://127.0.0.1:${port}/tools/render-scene.html`)
      const ribbons = await page.evaluate(readRibbonPixels, ribbonSource)
      ribbonPixels.set(mode, ribbons)
      t.diagnostic(JSON.stringify(ribbons))
      assert.deepEqual(errors, [])
      const joint = 3
      assert.ok(ribbons.dark99[joint][0] + 75 < ribbons.half[joint][0] && ribbons.half[joint][0] + 20 < ribbons.clear[0])
      for (const bend of [ribbons.dark99, ribbons.half]) {
        assert.ok(bend.every(rgb => difference(rgb, bend[joint]) <= 13), JSON.stringify(bend))
      }
      assert.ok(ribbons.reference.every(rgb => difference(rgb, [64, 128, 191]) <= 1))
      assert.ok(ribbons.emission.every(rgb => difference(rgb, ribbons.emission[joint]) <= 7))
      assert.ok(ribbons.emission[joint][2] > ribbons.reference[joint][2] + 35)
      assert.ok(ribbons.halos[0][2] > ribbons.halos[1][2] + 7)
      const [normal, additive, none, implicit] = ribbons.mixed
      assert.deepEqual(normal, [51, 166, 102])
      assert.ok(none[1] < normal[1] && additive[1] > normal[1] && implicit[1] > normal[1])
    } finally {
      await page.close()
    }
  })
  const webgl = ribbonPixels.get('webgl'), cpu = ribbonPixels.get('cpu')
  if (webgl && cpu) {
    for (const field of ['dark99', 'half', 'emission', 'reference', 'mixed'] as const) {
      assert.ok(webgl[field].every((rgb, i) => difference(rgb, cpu[field][i]) <= 15), field)
    }
  }
})

function difference(a: number[], b: number[]) {
  return Math.max(...a.map((channel, i) => Math.abs(channel - b[i])))
}

async function readRibbonPixels(source: string) {
  await window.particleRender.prepare(source, false)
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const image = new Image()
  image.src = window.particleRender.image(.1)
  await image.decode()
  context.drawImage(image, 0, 0)
  function rgb(x: number, y: number) {
    const scale = 180 / Math.tan(Math.PI / 8) / 14
    const [r, g, b] = context.getImageData(Math.floor(320 + (x - .5) * scale), Math.floor(180 - (y - 128) * scale), 1, 1).data
    return [r, g, b]
  }
  const bend = (x: number, y: number) => [-.35, -.2, -.025, 0, .025, .2, .35]
    .map(offset => rgb(x + offset, y - .75 * Math.abs(offset)))
  return {
    dark99: bend(-3.2, 131), half: bend(3.2, 131), clear: rgb(0, 131),
    emission: bend(-3.2, 128), reference: bend(3.2, 128), halos: [-3.2, 3.2].map(x => rgb(x, 128.48)),
    mixed: [-5.65, -2.05, 1.55, 5.15].map(x => rgb(x, 125)),
  }
}
