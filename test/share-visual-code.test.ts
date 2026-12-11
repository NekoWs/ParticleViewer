import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCommand } from '../src/command/parse.ts'
import { decodeSharePayload, encodeSharePayload, type ShareState } from '../src/ui/share-payload.ts'
import { createShareVisualCode, readShareVisualCode } from '../src/ui/share-visual-code.ts'

type Image = NonNullable<ReturnType<typeof createShareVisualCode>>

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
  const sceneHeight = Math.floor(width * 0.57)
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
  const cell = width / 208
  const footerHeight = Math.round(footer.height * width / footer.width)
  for (let y = height - footerHeight + 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4
      const adjacent = saved[index - 4] + saved[index + 4] + saved[index - width * 4] + saved[index + width * 4]
      const gray = saved[index] * 0.76 + adjacent * 0.06 + (next() - 0.5) * 40
      data.fill(Math.round(gray / 12) * 12, index, index + 3)
    }
  }
  for (let block = 0; block < blockCount; block++) {
    const x = Math.floor(10 * cell + next() * (width - 20 * cell))
    const y = Math.floor(height - footerHeight + 10 * cell + next() * (footerHeight - 20 * cell))
    for (let dy = 0; dy < Math.ceil(1.4 * cell); dy++) {
      for (let dx = 0; dx < Math.ceil(1.4 * cell); dx++) {
        const index = ((y + dy) * width + x + dx) * 4
        data.fill(255 - data[index], index, index + 3)
      }
    }
  }
}

test('share image recovers a particle compose script and camera from resized, noisy and damaged screenshots', () => {
  assert.ok(state.source.length > 1024 && state.source.length < 2048)
  const parsed = parseCommand(state.source)
  assert.ok(parsed.command, JSON.stringify(parsed.issue))
  const payload = encodeSharePayload(state)
  assert.ok(payload.length < state.source.length / 2)
  for (const width of [1280, 720]) {
    const footer = createShareVisualCode(payload, width)
    assert.ok(footer)
    assert.equal(footer.width, width)
    const screenshot = screenshotWithFooter(footer)
    assert.deepEqual(readShareVisualCode(screenshot), payload)
    const resized = resizeBilinear(screenshot, 0.66)
    damage(resized, footer, 7)
    const recovered = readShareVisualCode(resized)
    assert.deepEqual(recovered, payload, `recovered the ${width}px screenshot`)
    assert.ok(recovered)
    assert.deepEqual(decodeSharePayload(recovered), state)
  }
})

test('share image bounds its capacity and rejects unrelated images and unrecoverable data', () => {
  const next = random(914178)
  const payload = Uint8Array.from({ length: 2560 }, () => Math.floor(next() * 256))
  const footer = createShareVisualCode(payload, 1280)
  assert.ok(footer)
  assert.ok(footer.height < 850)
  assert.deepEqual(readShareVisualCode(footer), payload)
  assert.equal(createShareVisualCode(new Uint8Array(2561), 1280), null)
  assert.equal(createShareVisualCode(new Uint8Array(), 1280), null)
  const photo = screenshotWithFooter(footer)
  const sceneHeight = photo.height - footer.height
  assert.equal(readShareVisualCode({ ...photo, height: sceneHeight, data: photo.data.subarray(0, sceneHeight * photo.width * 4) }), null)
  const resized = resizeBilinear(photo, 0.66)
  damage(resized, footer, 35)
  assert.deepEqual(readShareVisualCode(resized), payload)
  const firstBodyRow = Math.ceil(9 * 1280 / 208)
  footer.data.fill(128, firstBodyRow * footer.width * 4, (footer.height - firstBodyRow) * footer.width * 4)
  assert.equal(readShareVisualCode(footer), null)
})
