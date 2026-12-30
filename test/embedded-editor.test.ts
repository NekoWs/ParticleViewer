import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type { mountParticleEditor as mount } from '../src/editor.ts'

test('standalone editor owns completion, diagnostics, history, and cleanup', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!String(error).includes("Executable doesn't exist")) throw error
    t.skip('Install Playwright Chromium to run the standalone editor regression.')
  })
  if (!browser) return
  t.after(() => browser.close())
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  t.after(() => server.close())
  await server.listen()
  const { port } = server.httpServer!.address() as AddressInfo
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/embedded-editor-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="en"><div id="editor" style="height: 240px"></div></html>',
  }))
  await page.goto(`http://127.0.0.1:${port}/embedded-editor-test`)
  const api = await page.evaluateHandle(async () => {
    const entry = '/src/editor.ts'
    const { mountParticleEditor } = await import(entry) as { mountParticleEditor: typeof mount }
    const edits: string[] = []
    const formats: boolean[] = []
    const editor = mountParticleEditor(document.querySelector<HTMLElement>('#editor')!, {
      label: 'Particle command',
      onChange: source => edits.push(source),
      onFormat: skipped => formats.push(skipped),
    })
    editor.focus()
    return { editor, edits, formats }
  })
  await api.evaluate(({ editor }) => editor.setLanguage('粒子代码', '输入粒子命令'))
  await page.getByLabel('粒子代码').waitFor()
  await page.getByText('输入粒子命令').waitFor()
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  const draft = 'pdraw draw ci'
  await page.keyboard.insertText(draft)
  await page.getByRole('option', { name: 'circle' }).waitFor()
  await page.keyboard.press('Tab')
  const completed = 'pdraw draw circle '
  assert.deepEqual(await api.evaluate(({ editor, edits }) => [editor.source, edits.at(-1)]), [completed, completed])

  const invalid = 'pdraw draw nonsense'
  assert.deepEqual(await api.evaluate(({ editor, edits }, source) => {
    const count = edits.length
    editor.setSource(source)
    return [editor.diagnostics.issue?.kind, edits.length - count]
  }, invalid), ['error', 0])
  await page.locator('#editor .syntax-error').waitFor()
  await api.evaluate(({ editor }) => editor.selectField(11, 19))
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), 'nonsense')
  await api.evaluate(({ editor }) => editor.selectField(0, editor.source.length + 1))
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), 'nonsense')
  await page.keyboard.press(mod + '+a')
  const selection = await page.evaluate(() => window.getSelection()?.toString())
  assert.equal(selection, invalid)
  assert.deepEqual(await api.evaluate(({ editor, edits }) => {
    const previous = edits.length
    const wrapping = editor.lineWrapping
    editor.setLanguage('Particle code', 'Enter a particle command')
    return [editor.source, editor.lineWrapping === wrapping, edits.length - previous, window.getSelection()?.toString()]
  }), [invalid, true, 0, selection])
  await page.getByLabel('Particle code').waitFor()
  await page.keyboard.press(mod + '+z')
  assert.deepEqual(await api.evaluate(({ editor, edits }) => [editor.source, edits.at(-1)]), [completed, completed])

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y')
  assert.equal(await api.evaluate(({ editor }) => editor.source), invalid)
  await page.keyboard.press(mod + '+z')
  const compact = '/pdraw particle compose demo at ~ ~ ~ {draw dot render points samples 1}'
  const formatted = await api.evaluate(({ editor, edits, formats }, source) => {
    editor.setSource(source)
    editor.toggleLineWrapping()
    editor.format()
    return { source: editor.source, lastEdit: edits.at(-1), formats, wrapping: editor.lineWrapping, issue: editor.diagnostics.issue }
  }, compact)
  assert.match(formatted.source, /\n {2}draw dot/)
  assert.equal(formatted.lastEdit, formatted.source)
  assert.deepEqual(formatted.formats, [false])
  assert.equal(formatted.wrapping, false)
  assert.equal(formatted.issue, undefined)

  await api.evaluate(({ editor }) => {
    editor.setSource('pdraw')
    editor.destroy()
    editor.destroy()
  })
  assert.equal(await page.locator('.particle-editor-embedded, .particle-editor-embedded-tooltips').count(), 0)
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.deepEqual(errors, [])
})
