import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import type {} from '../tools/render-page.ts'

const fixture = new URL('./fixtures/render-parity.mcfunction', import.meta.url)

test('scene pixels preserve display RGB, ordered emission, soft alpha, and valid formula samples', async t => {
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
  const source = await readFile(fixture, 'utf8')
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
    } finally {
      await page.close()
    }
  })
})
