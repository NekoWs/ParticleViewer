import { crc32, decodeBase64Url, encodeBase64Url } from './share-payload.ts'

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10]
const chunkOverhead = 12
const maxChunkLength = 0x7fffffff
const headerType = 0x49484452 // IHDR
const imageType = 0x49444154 // IDAT
const endType = 0x49454e44 // IEND
const endCrc = 0xae426082
const textType = 0x69545874 // iTXt
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
// Uncompressed text, with empty language tag and translated keyword.
const textPrefix = encoder.encode('ParticleViewer\0\0\0\0\0')
const keyword = textPrefix.subarray(0, textPrefix.length - 4)

interface PngChunk {
  offset: number
  end: number
}

export function isPng(bytes: Uint8Array): boolean {
  return pngSignature.every((byte, index) => bytes[index] === byte)
}

function scanPng(bytes: Uint8Array): { endOffset: number; shares: PngChunk[] } | null {
  if (!isPng(bytes)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const shares: PngChunk[] = []
  let sawImage = false
  for (let offset = pngSignature.length; offset + chunkOverhead <= bytes.length;) {
    const length = view.getUint32(offset)
    const type = view.getUint32(offset + 4)
    const end = offset + length + chunkOverhead
    if (length > maxChunkLength || end > bytes.length) return null
    if (offset === pngSignature.length) {
      if (type !== headerType || length !== 13) return null
    } else if (type === headerType) {
      return null
    }
    if (type === endType) {
      if (!sawImage || length !== 0 || end !== bytes.length || view.getUint32(offset + 8) !== endCrc) return null
      return { endOffset: offset, shares }
    }
    if (type === imageType) sawImage = true
    if (type === textType && length >= keyword.length &&
        keyword.every((byte, index) => bytes[offset + 8 + index] === byte)) {
      shares.push({ offset, end })
    }
    offset = end
  }
  return null
}

export function readSharePng(png: Uint8Array): Uint8Array | null {
  const chunks = scanPng(png)
  if (chunks?.shares.length !== 1) return null
  const { offset, end } = chunks.shares[0]
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const textOffset = offset + 8 + textPrefix.length
  const checksumOffset = end - 4
  if (checksumOffset < textOffset ||
      !textPrefix.every((byte, index) => png[offset + 8 + index] === byte)) return null
  if (crc32(png.subarray(offset + 4, checksumOffset)) !== view.getUint32(checksumOffset)) return null
  try {
    return decodeBase64Url(decoder.decode(png.subarray(textOffset, checksumOffset)))
  } catch {
    return null
  }
}

export function writeSharePng(png: Uint8Array, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunks = scanPng(png)
  if (!chunks) throw new Error('Invalid PNG')
  const text = encoder.encode(encodeBase64Url(payload))
  const length = textPrefix.length + text.length
  if (length > maxChunkLength) throw new Error('PNG share payload is too large')

  const removedBytes = chunks.shares.reduce((sum, chunk) => sum + chunk.end - chunk.offset, 0)
  const output = new Uint8Array(png.length - removedBytes + length + chunkOverhead)
  let inputOffset = 0
  let outputOffset = 0
  for (const chunk of chunks.shares) {
    output.set(png.subarray(inputOffset, chunk.offset), outputOffset)
    outputOffset += chunk.offset - inputOffset
    inputOffset = chunk.end
  }
  output.set(png.subarray(inputOffset, chunks.endOffset), outputOffset)
  outputOffset += chunks.endOffset - inputOffset

  const view = new DataView(output.buffer)
  view.setUint32(outputOffset, length)
  view.setUint32(outputOffset + 4, textType)
  output.set(textPrefix, outputOffset + 8)
  output.set(text, outputOffset + 8 + textPrefix.length)
  const checksumOffset = outputOffset + 8 + length
  view.setUint32(checksumOffset, crc32(output.subarray(outputOffset + 4, checksumOffset)))
  output.set(png.subarray(chunks.endOffset), checksumOffset + 4)
  return output
}
