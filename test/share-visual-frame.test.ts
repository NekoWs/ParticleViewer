import assert from 'node:assert/strict'
import test from 'node:test'
import type { VisualImage } from '../src/ui/share-visual-code.ts'
import { createShareVisualFrame, readShareVisualFrame } from '../src/ui/share-visual-frame.ts'

type Frame = NonNullable<ReturnType<typeof createShareVisualFrame>>

const profiles = [
  { width: 1280, height: 720, maxBand: 96, horizontalCapacity: 744, capacity: 1076 },
  { width: 720, height: 1280, maxBand: 128, horizontalCapacity: 590, capacity: 1210 },
]

function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function samplePayload(length: number) {
  const next = random(458912)
  return Uint8Array.from({ length }, () => Math.floor(next() * 256))
}

function screenshot(frame: Frame): VisualImage {
  const { width, height, insetX, insetY } = frame
  const data = frame.data.slice()
  for (let y = insetY; y < height - insetY; y++) {
    for (let x = insetX; x < width - insetX; x++) {
      const index = (y * width + x) * 4
      data[index] = 48 + ((x * y) % 191)
      data[index + 1] = 23 + ((x + y) % 128)
      data[index + 2] = (x * 2 + y) % 251
      data[index + 3] = 255
    }
  }
  return { width, height, data }
}

function resizeBilinear(source: VisualImage, factor: number): VisualImage {
  const width = Math.round(source.width * factor)
  const height = Math.round(source.height * factor)
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, (y + .5) * source.height / height - .5)
    const top = Math.floor(sy)
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, (x + .5) * source.width / width - .5)
      const left = Math.floor(sx)
      for (let channel = 0; channel < 3; channel++) {
        const topLeft = (top * source.width + left) * 4 + channel
        const bottomLeft = topLeft + source.width * 4
        const above = source.data[topLeft] * (1 - (sx - left)) + source.data[topLeft + 4] * (sx - left)
        const below = source.data[bottomLeft] * (1 - (sx - left)) + source.data[bottomLeft + 4] * (sx - left)
        data[(y * width + x) * 4 + channel] = above * (1 - (sy - top)) + below * (sy - top)
      }
      data[(y * width + x) * 4 + 3] = 255
    }
  }
  return { width, height, data }
}

function damage(image: VisualImage, frame: Frame) {
  const { width, height, data } = image
  const original = data.slice()
  const next = random(795748)
  const insetX = Math.round(frame.insetX * width / frame.width)
  const insetY = Math.round(frame.insetY * height / frame.height)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (x >= insetX && x < width - insetX && y >= insetY && y < height - insetY) continue
      const index = (y * width + x) * 4
      const noise = (next() - .5) * 8
      for (let channel = 0; channel < 3; channel++) {
        const i = index + channel
        const neighbors = original[i - 4] + original[i + 4] + original[i - width * 4] + original[i + width * 4]
        data[i] = Math.round((original[i] * .76 + neighbors * .06 + noise) / 4) * 4
      }
    }
  }
  // Small bands of missing detail in different areas of the image.
  for (const [x, y] of [
    [Math.round(width * .23), Math.round(insetY * .5)],
    [Math.round(width * .67), height - Math.round(insetY * .5)],
    [Math.round(insetX * .52), Math.round(height * .31)],
    [width - Math.round(insetX * .52), Math.round(height * .73)],
  ]) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const index = ((y + dy) * width + x + dx) * 4
        data.fill(20, index, index + 3)
      }
    }
  }
}

function crop(image: VisualImage, x: number, y: number, width: number, height: number): VisualImage {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * image.width + x) * 4
    data.set(image.data.subarray(start, start + width * 4), row * width * 4)
  }
  return { width, height, data }
}

function assertDecodes(image: VisualImage, payload: Uint8Array, context: string) {
  const recovered = readShareVisualFrame(image)
  assert.ok(recovered, context)
  assert.deepEqual(recovered, payload, context)
}

for (const profile of profiles) {
  const name = `${profile.width}×${profile.height}`

  test(`a ${name} share frame grows vertically around the scene before using its sides`, () => {
    const tiny = createShareVisualFrame(samplePayload(1), profile)
    const payload = samplePayload(200)
    const ordinary = createShareVisualFrame(payload, profile)
    const horizontal = createShareVisualFrame(samplePayload(profile.horizontalCapacity), profile)
    const withSides = createShareVisualFrame(samplePayload(profile.horizontalCapacity + 1), profile)
    assert.ok(tiny && ordinary && horizontal && withSides)
    assert.equal(tiny.insetX, 9)
    assert.equal(ordinary.insetX, 9)
    assert.equal(horizontal.insetX, 9)
    assert.ok(withSides.insetX > 9)
    assert.ok(tiny.insetY > 0 && tiny.insetY < ordinary.insetY)
    assert.ok(ordinary.insetY < horizontal.insetY && horizontal.insetY <= profile.maxBand)
    assert.equal(ordinary.width, profile.width + 2 * ordinary.insetX)
    assert.equal(ordinary.height, profile.height + 2 * ordinary.insetY)

    const { width, height, insetX, insetY, data } = ordinary
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4
        const inside = x >= insetX && x < width - insetX && y >= insetY && y < height - insetY
        if (inside) {
          if (data[index + 3] !== 0) assert.fail(`frame covers scene pixel ${x},${y}`)
        } else if (data[index + 3] !== 255 || data[index] > 96 || data[index + 1] > 96 || data[index + 2] > 96) {
          assert.fail(`frame pixel ${x},${y} is not opaque and dark`)
        }
      }
    }

    assertDecodes(screenshot(tiny), samplePayload(1), 'decoded the one-byte payload')
    assertDecodes(screenshot(ordinary), payload, 'decoded the ordinary payload')
    const resized = resizeBilinear(screenshot(ordinary), .66)
    damage(resized, ordinary)
    assertDecodes(resized, payload, 'decoded the resized and damaged horizontal bands')
  })

  test(`a full ${name} share frame survives rescaling and local damage within its size limits`, () => {
    const payload = samplePayload(profile.capacity)
    const frame = createShareVisualFrame(payload, profile)
    assert.ok(frame)
    assert.ok(frame.insetX > 9 && frame.insetX <= 83)
    assert.ok(frame.insetY > 0 && frame.insetY <= profile.maxBand)
    assert.equal(frame.width, profile.width + 2 * frame.insetX)
    assert.equal(frame.height, profile.height + 2 * frame.insetY)
    const image = screenshot(frame)
    assertDecodes(image, payload, 'decoded the full frame')
    const resized = resizeBilinear(image, .66)
    damage(resized, frame)
    assertDecodes(resized, payload, 'decoded the resized and damaged full frame')

    assert.equal(createShareVisualFrame(samplePayload(profile.capacity + 1), profile), null)
    assert.equal(createShareVisualFrame(new Uint8Array(), profile), null)
    assert.equal(readShareVisualFrame(crop(image, frame.insetX, frame.insetY, profile.width, profile.height)), null)
    assert.equal(readShareVisualFrame(crop(image, frame.insetX, 0, image.width - frame.insetX, image.height)), null)
    image.data.fill(24, 0, frame.insetY * frame.width * 4)
    assert.equal(readShareVisualFrame(image), null)
  })
}

test('share frames require a supported scene profile', () => {
  assert.equal(createShareVisualFrame(samplePayload(4), { width: 1280, height: 1280 }), null)
})
