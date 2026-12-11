import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateSync } from 'fflate'
import { basics } from '../src/presets/basics.ts'
import {
  decodeSharePayload, decodeVisualSharePayload, encodeSharePayload, encodeVisualSharePayload, prepareVisualSharePayload,
  type ShareState,
} from '../src/ui/share-payload.ts'
import { createShareVisualFrame, readShareVisualFrame } from '../src/ui/share-visual-frame.ts'

const camera = [3.1251, -5.2501, 7.75, 0.25, 1.5, -2.125, 2] as const
const roundedCamera = [3.125, -5.25, 7.75, 0.25, 1.5, -2.125, 2] as const
const source = '/pdraw particle compose 光 at ~ ~ ~ {\r\n  life 100;\r\n}\r\n# ✨\n\uFEFF'

test('visual payload preserves scripts, camera rounding, and fractional ticks', () => {
  const states: ShareState[] = [{ source: '' }, { source }, { source, camera }, { source, tick: 0 }, { source, camera, tick: 24.125 }]
  for (const state of states) {
    const decoded = decodeVisualSharePayload(encodeVisualSharePayload(state))
    assert.deepEqual(decoded, state.camera ? { ...state, camera: roundedCamera } : state)
  }
})

test('visual payload uses the static dictionary and leaves the existing share format unchanged', () => {
  const state = { source: basics.entries[0].command, camera, tick: 112 }
  const raw = encodeSharePayload(state)
  const visual = encodeVisualSharePayload(state)
  assert.deepEqual(raw, deflateSync(new TextEncoder().encode(JSON.stringify({
    v: 1, c: state.source, cam: roundedCamera, tick: state.tick,
  })), { level: 9 }))
  assert.ok(visual.length <= 220)
  assert.ok(visual.length < raw.length * 0.75)
  assert.equal(decodeSharePayload(visual), null)
  assert.equal(decodeVisualSharePayload(raw), null)
  assert.deepEqual(decodeVisualSharePayload(visual), { ...state, camera: roundedCamera })
})

test('visual payload rejects unknown versions, truncated streams, invalid fields, and oversized input', () => {
  const bytes = encodeVisualSharePayload({ source })
  const malformed = [
    Uint8Array.of(),
    Uint8Array.of(bytes[0]),
    Uint8Array.of(255, ...bytes.subarray(1)),
    bytes.subarray(0, bytes.length - 3),
    encodeVisualSharePayload({ source, tick: -1 }),
    encodeVisualSharePayload({ source, tick: Infinity }),
    encodeVisualSharePayload({ source, camera: [0, 0, 0, 0, 0, 0, 2] }),
    new Uint8Array(17 * 1024 * 1024),
  ]
  for (const invalid of malformed) assert.equal(decodeVisualSharePayload(invalid), null)
})

test('visual payload can read version 1 data encoded with the original dictionary', () => {
  const bytes = Buffer.from('018b56d247f23b4af98bf0bb919eb129d4d79666b0da09ee7da897d2d252cd2c4d70d43f8666981e8624163303259dbcd29c1c1d23935800', 'hex')
  assert.deepEqual(decodeVisualSharePayload(bytes), {
    source: '/pdraw draw circle at ~ ~ ~ radius 2.35 count 96 axis xz\n  look color #ffe694 style soft_dot size 0.16 glow additive\n  life 160',
    tick: 24,
  })
})

test('visual payload expands dictionary-backed large scripts across inflater chunks', () => {
  const state = {
    source: Array.from({ length: 4_000 }, (_, value) =>
      `pdraw draw circle at ~ ~2.6 ~ radius 2.35 count ${value} axis xz\n`).join(''),
  }
  const bytes = encodeVisualSharePayload(state)
  assert.ok(bytes.length > 8 * 1024)
  assert.deepEqual(decodeVisualSharePayload(bytes), state)
})

test('the frame carries 1 MiB of compressible source and measures the source limit in UTF-8 bytes', () => {
  const limit = 1024 * 1024
  const prefix = '/pdraw draw circle radius 3 count 96 life 100\n#'
  const state: ShareState = { source: prefix.padEnd(limit, 'x'), camera: [7, 6, 12, 0, 0, 0, 43], tick: 12 }
  const bytes = prepareVisualSharePayload(state)
  assert.ok(bytes)
  const frame = createShareVisualFrame(bytes, { width: 720, height: 1280 })
  assert.ok(frame && frame.insetX > 9)
  const restored = readShareVisualFrame(frame)
  assert.ok(restored)
  assert.deepEqual(decodeVisualSharePayload(restored), state)

  assert.equal(prepareVisualSharePayload({ source: state.source + 'x' }), null)
  assert.equal(prepareVisualSharePayload({ source: '粒'.repeat(Math.floor(limit / 3)) + 'é' }), null)
})
