import assert from 'node:assert/strict'
import test from 'node:test'
import { readShareRails, shareRails } from '../src/ui/share-visual-rails.ts'
import { luminanceSampler, type VisualImage } from '../src/ui/share-visual-code.ts'

// The closing 7.40 s shot, with camera and playhead, needs 2,455 compressed
// bytes. Non-repeating data exercises the entire code, without a scene fixture.
function payload(size = 2455, seed = 42) {
  return Uint8Array.from({ length: size }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed >>> 24
  })
}

function photograph(width: number, height: number, bytes: Uint8Array, scale = 1) {
  const rails = shareRails(bytes, { width, height })
  assert.ok(rails)
  const { vertical, inset, strips } = rails
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  const scaledLong = Math.round(long * scale)
  const scaledShort = Math.round(short * scale)
  const out: VisualImage = {
    width: Math.round(width * scale), height: Math.round(height * scale),
    data: new Uint8ClampedArray(scaledLong * scaledShort * 4).fill(22),
  }
  for (const [i, strip] of strips.entries()) {
    const sample = luminanceSampler(strip)
    for (let y = 0; y < Math.round(inset * scale); y++) {
      for (let x = 0; x < scaledLong; x++) {
        const v = i ? scaledShort - y - 1 : y
        const start = 4 * (vertical ? x * scaledShort + v : v * scaledLong + x)
        const value = sample((x + .5) * strip.width / scaledLong,
          strip.height * (1 - (y + .5) * short / scaledShort / inset))
        out.data.fill(Math.round(value / 6) * 6, start, start + 3)
        out.data[start + 3] = 255
      }
    }
  }
  return out
}

test('visual share data survives rescaling without PNG metadata or a fixed aspect', () => {
  for (const [width, height, scale, length] of [
    [1280, 720, 1, 2455], [1920, 1080, 2 / 3, 2455], [1080, 1920, .72, 2455],
    [1379, 921, .81, 2456], [1440, 1440, 1, 2455], [3840, 2160, .5, 7200],
    [854, 480, .8, 170], [720, 1280, 1, 1],
  ]) {
    const bytes = payload(length)
    assert.deepEqual(readShareRails(photograph(width, height, bytes, scale)), bytes, width + ' × ' + height)
  }
})

test('reject missing or mismatched halves and keep the fallback for undersized images', () => {
  const a = photograph(1280, 720, payload())
  const b = photograph(1280, 720, payload(2455, 81))
  const half = a.data.length / 2
  a.data.set(b.data.subarray(half), half)
  assert.equal(readShareRails(a), null)
  a.data.fill(18, half)
  assert.equal(readShareRails(a), null)
  assert.equal(shareRails(payload(), { width: 854, height: 480 }), null)
  assert.equal(shareRails(payload(0), { width: 1280, height: 720 }), null)
  assert.equal(shareRails(payload(65536), { width: 4096, height: 4096 }), null)
})
