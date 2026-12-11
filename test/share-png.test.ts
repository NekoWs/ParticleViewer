import assert from 'node:assert/strict'
import test from 'node:test'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { decodeSharePayload, encodeSharePayload, type ShareState } from '../src/ui/share-payload.ts'
import { isPng, readSharePng, writeSharePng } from '../src/ui/share-png.ts'

function chunk(type: string, data: Uint8Array): Buffer {
  const bytes = Buffer.alloc(data.length + 12)
  bytes.writeUInt32BE(data.length)
  bytes.write(type, 4, 'ascii')
  bytes.set(data, 8)
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4)
  return bytes
}

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const header = chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]))
const pixels = Buffer.from([0, 13, 76, 254, 127])
const image = chunk('IDAT', deflateSync(pixels))
const end = chunk('IEND', new Uint8Array())
const plain = Buffer.concat([signature, header, image, end])
const shareOffset = plain.length - end.length
const payload = Uint8Array.of(255, 0, 121)

test('writes valid ParticleViewer iTXt before IEND and preserves the decoded pixel', () => {
  assert.ok(isPng(plain))
  assert.equal(readSharePng(plain), null)
  const shared = Buffer.from(writeSharePng(plain, payload))
  const metadata = shared.subarray(shareOffset, -end.length)
  assert.equal(metadata.readUInt32BE(), metadata.length - 12)
  assert.equal(metadata.toString('utf8', 4, metadata.length - 4), 'iTXtParticleViewer\0\0\0\0\0_wB5')
  assert.equal(metadata.readUInt32BE(metadata.length - 4), crc32(metadata.subarray(4, -4)))
  assert.deepEqual(shared.subarray(-end.length), end)
  assert.deepEqual(shared.subarray(0, shareOffset), plain.subarray(0, shareOffset))
  assert.deepEqual(inflateSync(shared.subarray(signature.length + header.length + 8, shareOffset - 4)), pixels)
  assert.deepEqual(readSharePng(shared), payload)
})

test('replaces its own metadata and retains other iTXt keywords', () => {
  const unrelated = chunk('iTXt', Buffer.from('Comment\0\0\0\0\0Illustration'))
  const annotated = Buffer.concat([plain.subarray(0, shareOffset), unrelated, end])
  const shared = writeSharePng(annotated, payload)
  const replacement = Uint8Array.of(4, 5, 6, 7)
  const rewritten = writeSharePng(shared, replacement)
  assert.deepEqual(readSharePng(rewritten), replacement)
  assert.deepEqual(rewritten, writeSharePng(annotated, replacement))
  assert.deepEqual(Buffer.from(rewritten.subarray(shareOffset, shareOffset + unrelated.length)), unrelated)
})

test('round trips a compressed share state through PNG metadata', () => {
  const state: ShareState = { source: '# 粒子\r\n/pdraw clear', camera: [1, 2, 3, 4, 5, 6, 7], tick: 13 }
  const shared = writeSharePng(plain, encodeSharePayload(state))
  const stored = readSharePng(shared)
  assert.ok(stored)
  assert.deepEqual(decodeSharePayload(stored), state)
})

test('rejects corrupt share metadata, truncated PNGs, and an invalid IEND checksum', () => {
  const shared = writeSharePng(plain, payload)
  const damagedMetadata = shared.slice()
  damagedMetadata[shared.length - end.length - 5] ^= 1
  assert.equal(readSharePng(damagedMetadata), null)

  const badText = chunk('iTXt', Buffer.from('ParticleViewer\0\0\0\0\0?wB5'))
  assert.equal(readSharePng(Buffer.concat([plain.subarray(0, shareOffset), badText, end])), null)

  const truncated = shared.subarray(0, -1)
  assert.equal(readSharePng(truncated), null)
  assert.throws(() => writeSharePng(truncated, payload), /Invalid PNG/)

  const damagedEnd = shared.slice()
  damagedEnd[damagedEnd.length - 1] ^= 1
  assert.equal(readSharePng(damagedEnd), null)
  assert.throws(() => writeSharePng(damagedEnd, payload), /Invalid PNG/)
})
