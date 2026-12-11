import assert from 'node:assert/strict'
import { createServer as httpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import { editorLink, previewLocation } from '../src/ui/preview-location.ts'

test('embedding options are explicit and excluded from editor links', () => {
  const origin = 'https://host.example:8080'
  const query = '?controller=' + origin + '&background=black&loop=0'
  for (const invalid of ['*', 'null', 'file:///tmp', 'https://user@test.com', 'https://example.com/path',
    'https://example.com/', 'https://example.com?x', 'https://example.com#tag', 'no-url']) {
    assert.equal(previewLocation('?preview=1&controller=' + encodeURIComponent(invalid)).controller, undefined)
  }
  assert.deepEqual(previewLocation(query), previewLocation(''))
  const preview = previewLocation(query + '&preview=1')
  assert.equal(preview.controller, origin)
  assert.equal(preview.background, 'black')
  assert.equal(preview.loop, false)
  assert.equal(editorLink('https://viewer.test/' + query + '&preview=1&command=test'), 'https://viewer.test/?command=test')
})

test('a parent can replace, pause, resume and replay an embedded scene across origins', async t => {
  let browser: Browser
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error
    t.skip('Install Playwright Chromium to run the iframe test.')
    return
  }
  t.after(() => browser.close())
  const viewer = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => viewer.close())
  await viewer.listen()
  const parent = httpServer((_req, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end('<iframe width="640" height="360"></iframe>')
  })
  await new Promise<void>(resolve => parent.listen(0, '127.0.0.1', resolve))
  t.after(() => { parent.close() })
  const host = 'http://127.0.0.1:' + (parent.address() as AddressInfo).port
  const origin = 'http://127.0.0.1:' + (viewer.httpServer!.address() as AddressInfo).port
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(host)
  await page.evaluate(({ host, origin }) => {
    const frame = document.querySelector('iframe')!
    window.addEventListener('message', event => {
      if (event.origin === origin && event.source === frame.contentWindow) document.body.dataset.reply = event.data.type
    })
    frame.src = origin + '/?preview=1&timeline=0&autoplay=0&loop=0&background=black&controller=' + encodeURIComponent(host)
  }, { host, origin })
  const reply = (type: string) => page.waitForFunction(type => document.body.dataset.reply === 'particleviewer:' + type, type)
  const send = (type: string, args = {}) => page.evaluate(({ type, args, origin }) => {
    delete document.body.dataset.reply
    document.querySelector('iframe')!.contentWindow!.postMessage({ type: 'particleviewer:' + type, ...args }, origin)
  }, { type, args, origin })
  await reply('ready')
  const frame = page.frames().find(f => f.url().startsWith(origin))!
  const tick = () => frame.locator('#progress').evaluate(node => (node as HTMLInputElement).valueAsNumber)
  const playing = () => frame.locator('#play').getAttribute('data-tip')
  assert.equal(await frame.locator('#timeline').isVisible(), false)
  const command = '/pdraw draw circle count 32 life 160'
  await send('load', { command, playing: false })
  await reply('loaded')
  assert.equal(await tick(), 0)
  assert.match(await frame.locator('#particle-count').textContent() ?? '', /32/)
  await frame.evaluate(host => {
    for (const [origin, source] of [[host, window], ['https://other.example', window.parent]] as const) {
      window.dispatchEvent(new MessageEvent('message', { origin, source, data: { type: 'particleviewer:play' } }))
    }
  }, host)
  assert.equal(await playing(), 'timeline.play')
  assert.equal(await tick(), 0)
  await send('load', { command: ' ', playing: true })
  await send('load', { command, playing: 'true' })
  await send('load', { command: 'x'.repeat(1_048_577), playing: true })
  await send('pause')
  await send('pause')
  assert.equal(await tick(), 0)
  assert.equal(await playing(), 'timeline.play')
  assert.match(await frame.locator('#particle-count').textContent() ?? '', /32/)
  await send('play')
  await send('play')
  await frame.waitForFunction(() => (document.querySelector('#progress') as HTMLInputElement).valueAsNumber >= 2)
  await send('pause')
  await frame.waitForFunction(() => document.querySelector('#play')!.getAttribute('data-tip') === 'timeline.play')
  assert.ok(await tick() > 0)
  await send('load', { command: 'invalid', playing: true })
  await reply('error')
  await send('load', { command: '/pdraw draw dot life 3', playing: true })
  await reply('loaded')
  await frame.waitForFunction(() => document.querySelector('#play')!.getAttribute('data-tip') === 'timeline.play')
  assert.equal(await tick(), 3)
  await send('load', { command, playing: false })
  await reply('loaded')
  await send('replay')
  await frame.waitForFunction(() => document.querySelector('#play')!.getAttribute('data-tip') === 'timeline.pause')
  // Without the controller option, even a message from the actual parent is ignored.
  await frame.goto(origin + '/?preview=1&autoplay=0')
  await frame.locator('#play[data-tip="timeline.play"]').waitFor({ state: 'attached' })
  await send('play')
  await frame.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  assert.equal(await playing(), 'timeline.play')
  assert.equal(await tick(), 0)
  const resources: string[] = []
  page.on('request', request => resources.push(request.url()))
  await frame.goto(origin + '/draw.html?preview=1&background=black&controller=' + encodeURIComponent(host))
  await reply('ready')
  await send('load', { command: command + ' then spin 0 0 1 4', playing: false })
  await reply('loaded')
  const canvas = frame.locator('#viewport canvas')
  await canvas.waitFor()
  const first = await canvas.screenshot()
  await send('play')
  await page.waitForTimeout(300)
  await send('pause')
  const paused = await canvas.screenshot()
  assert.notDeepEqual(paused, first)
  assert.deepEqual(await canvas.screenshot(), paused)
  const canScroll = await canvas.evaluate(element =>
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true })))
  assert.ok(canScroll, 'the embedded viewer leaves the mouse wheel to the host page')
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .65, { steps: 4 })
  await page.mouse.up()
  assert.notDeepEqual(await canvas.screenshot(), paused, 'dragging orbits a paused drawing')
  await send('load', { command: command + '\n/pdraw draw dot', playing: false })
  await reply('error')
  const cleared = await canvas.screenshot()
  assert.notDeepEqual(cleared, paused)
  await send('load', { command: '/pdraw draw dot', playing: false })
  await reply('loaded')
  assert.notDeepEqual(await canvas.screenshot(), cleared)
  assert.equal(resources.some(url => url.includes('unifont_all') || url.includes('codemirror')), false)
  assert.deepEqual(errors, [])
})
