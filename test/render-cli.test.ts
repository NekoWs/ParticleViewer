import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../tools/render.ts', import.meta.url))
const compose = 'pdraw particle compose shapes at ~ ~ ~ {\r\n'

function runCli(input: string, ...options: string[]) {
  const result = spawnSync(process.execPath, [cli, '--stdin', ...options], { input, encoding: 'utf8' })
  assert.ifError(result.error)
  return result
}

test('static validation counts sampled figures, inline point sets and repeated compose draws', () => {
  const source = [
    'pdraw particle pointset define corners points 2 0 0 0 2 0 3',
    'pdraw draw pointset corners life 20 also triangle segments 2 life 40',
    `${compose} life 70; repeat 2 as row { draw sphere radius 2 render points samples 3 } }`,
  ].join('\r\n')
  const result = runCli(source, '--validate-only')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), {
    ok: true, drawCount: 2, expandedPoints: 14, maxLifeSeconds: 3.5, unboundedLife: false, warnings: [],
  })
})

test('static validation reports a deferred asset count and an unlimited draw lifetime', () => {
  const result = runCli([
    'pdraw particle pointset define sprite image file demo.png',
    'pdraw draw pointset sprite life -1',
  ].join('\n'), '--validate-only')
  assert.equal(result.status, 0, result.stdout)
  assert.deepEqual(JSON.parse(result.stdout), {
    ok: true, drawCount: 1, expandedPoints: null, maxLifeSeconds: null, unboundedLife: true, warnings: [],
  })
})

test('CLI diagnostics locate the same token in validation and rendering', () => {
  const line = '\tdraw cuboid size 2 count 8 render points samples 3'
  const source = '\uFEFF# example\r\n' + compose + line + '\r\n}'
  const validation = runCli(source, '--validate-only')
  assert.equal(validation.status, 1)
  assert.equal(validation.stderr, '')
  const { ok, error } = JSON.parse(validation.stdout)
  assert.equal(ok, false)
  assert.equal(error.key, 'issue.composeFigureCount')
  assert.equal(error.line, 3)
  assert.equal(error.column, line.indexOf('count') + 1)
  assert.equal(error.excerpt, [
    '2 | ' + compose.trimEnd(), '3 | ' + line, '  | \t' + ' '.repeat(error.column - 2) + '^', '4 | }',
  ].join('\n'))
  const render = runCli(source, '--output', 'unused.png', '--channel', 'invalid-channel')
  assert.equal(render.status, 1)
  assert.equal(render.stdout, '')
  assert.equal(render.stderr.trim(), `Line 3:${error.column} ${error.message}\n${error.excerpt}`)
})

test('static validation reports non-finite formula components without rejecting the draw', () => {
  const source = readFileSync(new URL('./fixtures/nonfinite-output.mcfunction', import.meta.url), 'utf8')
  const result = runCli(source, '--validate-only')
  assert.equal(result.status, 0, result.stderr)
  const json = JSON.parse(result.stdout)
  assert.equal(json.ok, true)
  assert.equal(json.expandedPoints, 3)
  assert.equal(json.nonFinite.nan, 5)
  assert.equal(json.nonFinite.positiveInfinity, 4)
  assert.equal(json.nonFinite.negativeInfinity, 2)
  assert.ok(json.nonFinite.fields.some((value: { layer: string; field: string }) =>
    value.layer === 'finite_output' && value.field === 'pos.x'))
})

test('static validation keeps browser-only text geometry deferred while probing outputs', () => {
  const source = 'pdraw draw dot then morph target text "Hi"'
  const result = runCli(source, '--validate-only')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).nonFinite, undefined)
})
