import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { decodeSharePayload } from '../src/ui/share-payload.ts'
import { readSharePng } from '../src/ui/share-png.ts'

test('the editor saves a share PNG and restores its view from the visual code alone', async t => {
  let browser: Browser
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error
    t.skip('Install Playwright Chromium to run the share image test.')
    return
  }
  t.after(() => browser.close())
  const viewer = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => viewer.close())
  await viewer.listen()

  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const source = '/pdraw draw circle count 29 life 160'
  await page.goto('http://127.0.0.1:' + (viewer.httpServer!.address() as AddressInfo).port)
  const file = page.locator('#command-file')
  const progress = page.locator('#progress')
  await file.setInputFiles({ name: 'share.mcfunction', mimeType: 'text/plain', buffer: Buffer.from(source) })
  await page.waitForFunction(() => document.querySelector('#particle-count')?.textContent?.includes('29'))
  await progress.press('ArrowRight')
  const tick = Number(await progress.inputValue())
  assert.ok(tick > 0)
  const canvas = page.locator('#viewport canvas')
  await canvas.waitFor()
  const box = await canvas.boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + box.width * .4, box.y + box.height * .4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .5, { steps: 4 })
  await page.mouse.up()

  const savePng = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#share-png').click(),
    ])
    assert.equal(download.suggestedFilename(), 'particle-viewer-share.png')
    return readFile(await download.path())
  }
  const stateOf = (png: Buffer) => {
    const payload = readSharePng(png)
    assert.ok(payload)
    const state = decodeSharePayload(payload)
    assert.ok(state)
    return state
  }

  await page.locator('#share-preview').click()
  await page.locator('#share-visual-code').check()
  const png = await savePng()
  const state = stateOf(png)
  assert.equal(state.source, source)
  assert.equal(state.tick, tick)
  assert.ok(state.camera)

  const reencoded = await page.evaluate(async base64 => {
    const image = await createImageBitmap(new Blob([
      Uint8Array.from(atob(base64), character => character.charCodeAt(0)),
    ], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    image.close()
    return canvas.toDataURL('image/png').split(',')[1]
  }, png.toString('base64'))
  const pixelsOnly = Buffer.from(reencoded, 'base64')
  assert.equal(readSharePng(pixelsOnly), null)

  await page.locator('#share-close').click()
  await page.locator('#clear').click()
  await page.locator('#progress:disabled').waitFor()
  await file.setInputFiles({ name: 'pixels-only.png', mimeType: 'image/png', buffer: pixelsOnly })
  await page.waitForFunction(tick => document.querySelector<HTMLInputElement>('#progress')?.valueAsNumber === tick, tick)
  await page.locator('#share-preview').click()
  assert.deepEqual(stateOf(await savePng()), state)
})
