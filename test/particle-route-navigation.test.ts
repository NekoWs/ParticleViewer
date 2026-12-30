import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'

test('route hints select the exact output without changing the command or blocking the preview', async t => {
  let browser: Browser
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error
    t.skip('Install Playwright Chromium to run editor checks.')
    return
  }
  t.after(() => browser.close())
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.close())
  await server.listen()
  const { port } = server.httpServer!.address() as AddressInfo
  const page = await browser.newPage({ viewport: { width: 1220, height: 810 } })
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  page.setDefaultTimeout(10000)
  const base = '/pdraw particle emitter stars at 0 0 0 sample count 2048 look glow normal ' +
    'life 80 rate all max all window 0 until 1 start instanced'
  const source = [base, '/pdraw particle emitter edit stars with change color.a "0.5"',
    '/pdraw particle emitter apply stars where "i < 100"'].join('\n')
  await page.goto(`http://127.0.0.1:${port}/?command=${encodeURIComponent(source)}`)
  const jump = page.locator('.route-jump')
  await jump.waitFor()
  assert.match(await jump.innerText(), /100.*2,048/)
  assert.equal(await page.locator('.route-next').isVisible(), false)
  assert.equal(await page.locator('#copy').isEnabled(), true)
  await jump.click()
  assert.equal(await page.evaluate(() => getSelection()?.toString()), 'color.a')
  const editor = page.locator('#editor .cm-content')
  assert.equal(await editor.innerText(), source)
  await page.keyboard.type('color.r')
  await jump.waitFor({ state: 'detached' })
  assert.equal(await page.locator('#diagnostics').getAttribute('data-open'), 'false')
  assert.deepEqual(errors, [])
})
