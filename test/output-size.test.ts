import assert from 'node:assert/strict'
import test from 'node:test'
import { filmstripFrameSize, filmstripOutputSize } from '../src/preview/export-canvas.ts'
import { fitOutputRatio, linkedOutputSize, validOutputSize } from '../src/ui/output-size.ts'

test('custom dimensions accept whole pixels within the output budget', () => {
  assert.ok(validOutputSize({ width: 3840, height: 2160 }))
  assert.ok(validOutputSize({ width: 641, height: 361 }))
  for (const width of [0, 63, 4097, 640.5, NaN, Infinity]) {
    assert.equal(validOutputSize({ width, height: 720 }), false)
  }
})

test('ratio linking follows either edited edge and can be unlocked', () => {
  assert.deepEqual(linkedOutputSize({ width: 1001, height: 900 }, 'width', '16:9'), { width: 1001, height: 563 })
  assert.deepEqual(linkedOutputSize({ width: 900, height: 960 }, 'height', '3:4'), { width: 720, height: 960 })
  assert.deepEqual(linkedOutputSize({ width: 1470, height: 500 }, 'width', '735:500'), { width: 1470, height: 1000 })
  assert.deepEqual(linkedOutputSize({ width: 75, height: 91 }, 'height', ''), { width: 75, height: 91 })
})

test('changing an aspect ratio fits the frame within valid dimensions', () => {
  assert.deepEqual(fitOutputRatio({ width: 3840, height: 2160 }, 'width', '9:16'), { width: 2304, height: 4096 })
  assert.deepEqual(fitOutputRatio({ width: 64, height: 64 }, 'width', '16:9'), { width: 114, height: 64 })
})

test('filmstrips retain thumbnail defaults and report the exact framed output size', () => {
  const thumbnail = filmstripFrameSize(1280, 720)
  assert.deepEqual(thumbnail, { width: 320, height: 180 })
  assert.deepEqual(filmstripOutputSize(thumbnail, 8, 8), { width: 2640, height: 236 })
  assert.deepEqual(filmstripOutputSize({ width: 600, height: 400 }, 3, 2), { width: 1232, height: 912 })
})
