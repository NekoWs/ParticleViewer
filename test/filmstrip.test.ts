import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_FILMSTRIP_SAMPLES, MAX_FILMSTRIP_SAMPLES, filmstripTimes, parseFilmstripTimes } from '../src/preview/filmstrip.ts'

test('frame count retains the original sampling at the start of each segment', () => {
  assert.deepEqual(filmstripTimes(1, 3, { mode: 'count', count: DEFAULT_FILMSTRIP_SAMPLES }),
    [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75])
  assert.deepEqual(filmstripTimes(1, 3, { mode: 'count', count: 1 }), [1])
  assert.throws(() => filmstripTimes(1, 3, { mode: 'count', count: 1.5 }), { kind: 'count' })
})

test('interval sampling includes an aligned end and stops at the last step otherwise', () => {
  assert.deepEqual(filmstripTimes(.1, .3, { mode: 'interval', interval: .1 }), [.1, .2, .3])
  assert.deepEqual(filmstripTimes(100000.1, 100000.3, { mode: 'interval', interval: .1 }), [100000.1, 100000.20000000001, 100000.3])
  assert.deepEqual(filmstripTimes(1, 2.25, { mode: 'interval', interval: .5 }), [1, 1.5, 2])
  assert.deepEqual(filmstripTimes(1, 2.25, { mode: 'interval', interval: 2 }), [1])
  assert.throws(() => filmstripTimes(0, 1, { mode: 'interval', interval: 0 }), { kind: 'interval' })
})

test('specified timestamps accept both boundaries and preserve order and duplicates', () => {
  const times = parseFilmstripTimes('1， 0.12505, 0, .12505, 2.5e-1')
  assert.deepEqual(filmstripTimes(0, 1, { mode: 'times', times }), [1, .12505, 0, .12505, .25])
  assert.deepEqual(filmstripTimes(.1, .1 + .7, { mode: 'times', times: [.8] }), [.1 + .7])
  assert.throws(() => filmstripTimes(0, 1, { mode: 'times', times: [1.01] }), { kind: 'outside' })
  for (const text of ['', '0,,1', '0x1', 'Infinity']) assert.throws(() => parseFilmstripTimes(text), { kind: 'times' })
})

test('all filmstrip sampling modes limit the number of frames', () => {
  const count = MAX_FILMSTRIP_SAMPLES + 1
  assert.equal(filmstripTimes(0, MAX_FILMSTRIP_SAMPLES - 1, { mode: 'interval', interval: 1 }).length, MAX_FILMSTRIP_SAMPLES)
  assert.throws(() => filmstripTimes(0, 1, { mode: 'count', count }), { kind: 'count' })
  assert.throws(() => filmstripTimes(0, MAX_FILMSTRIP_SAMPLES, { mode: 'interval', interval: 1 }), { kind: 'limit' })
  assert.throws(() => filmstripTimes(0, 1, { mode: 'interval', interval: Number.MIN_VALUE }), { kind: 'limit' })
  assert.throws(() => parseFilmstripTimes('0,'.repeat(MAX_FILMSTRIP_SAMPLES) + '0'), { kind: 'limit' })
})
