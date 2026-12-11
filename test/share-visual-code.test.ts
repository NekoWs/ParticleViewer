import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { correctBlock, encodeBlock } from '../src/ui/share-error-correction.ts'
import { decodeVisualSharePayload, encodeVisualSharePayload, type ShareState } from '../src/ui/share-payload.ts'
import { createShareVisualCode, readShareVisualCode, shareImageSize } from '../src/ui/share-visual-code.ts'

type Image = NonNullable<ReturnType<typeof createShareVisualCode>>

test('Reed–Solomon uses known damage locations alongside unknown symbol errors', () => {
  const word = encodeBlock(Uint8Array.from({ length: 130 }, (_, i) => (i * 149) % 256), 24)
  const corrupted = word.slice()
  const errors = Array.from({ length: 15 }, (_, index) => index * 9 + 1)
  for (const index of errors) corrupted[index] ^= 193
  assert.equal(correctBlock(corrupted.slice(), 24), false)
  assert.equal(correctBlock(corrupted, 24, [...errors.slice(0, 7), 0]), true)
  assert.deepEqual(corrupted, word)
})

const state: ShareState = {
  source: `/pdraw particle compose rings at ~ ~ ~ {\n  life 100;\n${Array.from({ length: 7 }, (_, ring) => `
  draw curve polar(${ring + 1}, TAU * sample.u, .3 * sin(TAU * sample.u - 2 * time.s)) render points samples 48 {
    look { color = rgb(sample.u, .45, 1); alpha = .8; size .15; }
  }`).join('\n')}\n}\n`,
  camera: [3.125, -5.25, 7.75, 0.25, 1.5, -2.125, 2],
  tick: 24,
}

function random(seed: number): () => number {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function screenshotWithFooter(footer: Image): Image {
  const { width } = footer
  const sceneHeight = shareImageSize(width === 1280 ? 16 / 9 : 9 / 16).height
  const height = sceneHeight + footer.height
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0, index = 0; y < sceneHeight; y++) {
    for (let x = 0; x < width; x++) {
      data[index++] = 48 + ((x * y) % 191)
      data[index++] = 23 + ((x + y) % 128)
      data[index++] = (x * 2 + y) % 251
      data[index++] = 255
    }
  }
  data.set(footer.data, sceneHeight * width * 4)
  return { data, width, height }
}

function resizeBilinear(source: Image, factor: number): Image {
  const width = Math.round(source.width * factor)
  const height = Math.round(source.height * factor)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, (y + 0.5) * source.height / height - 0.5)
    const y0 = Math.floor(sy)
    const y1 = Math.min(source.height - 1, y0 + 1)
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, (x + 0.5) * source.width / width - 0.5)
      const x0 = Math.floor(sx)
      const x1 = Math.min(source.width - 1, x0 + 1)
      for (let channel = 0; channel < 3; channel++) {
        const topLeft = source.data[(y0 * source.width + x0) * 4 + channel]
        const topRight = source.data[(y0 * source.width + x1) * 4 + channel]
        const bottomLeft = source.data[(y1 * source.width + x0) * 4 + channel]
        const bottomRight = source.data[(y1 * source.width + x1) * 4 + channel]
        const top = topLeft + (topRight - topLeft) * (sx - x0)
        const bottom = bottomLeft + (bottomRight - bottomLeft) * (sx - x0)
        data[(y * width + x) * 4 + channel] = top + (bottom - top) * (sy - y0)
      }
      data[(y * width + x) * 4 + 3] = 255
    }
  }
  return { data, width, height }
}

function damage(image: Image, footer: Image, blockCount: number): void {
  const next = random(795748)
  const { width, height, data } = image
  const saved = data.slice()
  const scale = width / footer.width
  const footerHeight = Math.round(footer.height * width / footer.width)
  for (let y = height - footerHeight + 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4
      const adjacent = saved[index - 4] + saved[index + 4] + saved[index - width * 4] + saved[index + width * 4]
      const gray = saved[index] * .76 + adjacent * .06 + (next() - .5) * 8
      data.fill(Math.round(gray / 4) * 4, index, index + 3)
    }
  }
  for (let block = 0; block < blockCount; block++) {
    const column = 10 + block * 13 + Math.floor(next() * 4)
    const row = 1 + Math.floor(next() * 4)
    const x = Math.floor((20 + (column + .5) * 5) * scale)
    const y = Math.floor(height - footerHeight + (9 + (row + .5) * 5) * scale)
    const gray = data[(y * width + x) * 4] > 30 ? 6 : 68
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const index = ((y + dy) * width + x + dx) * 4
        data.fill(gray, index, index + 3)
      }
    }
  }
}

test('dark share trim recovers a particle compose script and camera after rescaling, blur, quantization and damaged dots', () => {
  assert.ok(state.source.length > 1024 && state.source.length < 2048)
  const parsed = parseCommand(state.source)
  assert.ok(parsed.command, JSON.stringify(parsed.issue))
  const payload = encodeVisualSharePayload(state)
  assert.ok(payload.length + 30 >= 150 && payload.length + 30 <= 220)
  for (const width of [1280, 720]) {
    const footer = createShareVisualCode(payload, width)
    assert.ok(footer)
    assert.equal(footer.width, width)
    const screenshot = screenshotWithFooter(footer)
    assert.deepEqual(readShareVisualCode(screenshot), payload)
    if (width === 1280) assert.ok(footer.height >= 48 && footer.height <= 58)
    for (const scale of [.66, 2 / 3]) {
      const resized = resizeBilinear(screenshot, scale)
      damage(resized, footer, 5)
      const recovered = readShareVisualCode(resized)
      assert.deepEqual(recovered, payload, `recovered the ${width}px screenshot at scale ${scale}`)
      assert.ok(recovered)
      assert.deepEqual(decodeVisualSharePayload(recovered), state)
    }
  }
})

test('share trim contains only dark palette colors, separated 3×3 dots and one divider', () => {
  const width = 1280
  const footer = createShareVisualCode(encodeVisualSharePayload(state), width)
  assert.ok(footer)
  const { data, height } = footer
  const palette = new Set<number>()
  for (let i = 0; i < data.length; i += 4) {
    palette.add(data[i] << 16 | data[i + 1] << 8 | data[i + 2])
  }
  assert.deepEqual([...palette], [0x10131e, 0x1e2436, 0x2b344c])
  const pixel = (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]
  const slate = [0x10, 0x13, 0x1e, 255]
  const dot = [0x2b, 0x34, 0x4c, 255]
  assert.deepEqual(pixel(19, 0), slate)
  assert.deepEqual(pixel(20, 0), [0x1e, 0x24, 0x36, 255])
  // The first bit of the sync word is on, with a single background pixel on each side.
  for (let y = 9; y <= 13; y++) {
    for (let x = 20; x <= 24; x++) {
      assert.deepEqual(pixel(x, y), x > 20 && x < 24 && y > 9 && y < 13 ? dot : slate)
    }
  }
  assert.ok(data.subarray((height - 9) * width * 4).every((value, index) => value === slate[index % 4]))
  assert.equal(createShareVisualCode(new Uint8Array(1), width)?.height, 28)
})

test('share trim applies both height caps and rejects ordinary images and corrupt code', () => {
  const next = random(914178)
  for (const { width, limit, capacity } of [
    { width: 1280, limit: 96, capacity: 380 },
    { width: 720, limit: 128, capacity: 303 },
  ]) {
    const payload = Uint8Array.from({ length: capacity }, () => Math.floor(next() * 256))
    const footer = createShareVisualCode(payload, width)
    assert.ok(footer)
    assert.ok(footer.height <= limit && footer.height + 5 > limit)
    assert.equal(createShareVisualCode(new Uint8Array(capacity + 1), width), null)
    assert.equal(createShareVisualCode(new Uint8Array(), width), null)
    const photo = screenshotWithFooter(footer)
    const sceneHeight = photo.height - footer.height
    assert.equal(readShareVisualCode({ ...photo, height: sceneHeight, data: photo.data.subarray(0, sceneHeight * width * 4) }), null)
    const resized = resizeBilinear(photo, .66)
    damage(resized, footer, 5)
    assert.deepEqual(readShareVisualCode(resized), payload)
    footer.data.fill(24, 14 * width * 4)
    assert.equal(readShareVisualCode(screenshotWithFooter(footer)), null)
  }
})
