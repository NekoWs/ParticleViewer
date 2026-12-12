import { strToU8 } from 'fflate'
import { readSharePng } from './share-png.ts'

const pngType = 'image/png'
const htmlType = 'text/html'
const marker = 'data-particle-viewer-share'
const dataPrefix = 'data:image/png;base64,'

export const isImageFile = (file: File) => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)

export function clipboardShareImage(clipboard: DataTransfer) {
  return readOriginalShareImage(clipboard)
    ?? Array.from(clipboard.files).find(isImageFile)
    ?? Array.from(clipboard.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
}

function originalImageHtml(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(new Blob(
      [`<img ${marker}="" src="${reader.result}" alt="ParticleViewer">`], { type: htmlType },
    ))
    reader.readAsDataURL(blob)
  })
}

export async function writeShareImageToClipboard(blob: Blob) {
  const clipboard = navigator.clipboard
  if (!clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Image clipboard unavailable')
  // The standard PNG is available to native apps. The HTML image also carries
  // the original PNG for browsers that re-encode the bitmap on the clipboard.
  if (typeof ClipboardItem.supports !== 'function' || ClipboardItem.supports(htmlType)) {
    try {
      await clipboard.write([new ClipboardItem({ [pngType]: blob, [htmlType]: originalImageHtml(blob) })])
      return
    } catch { /* Fall back to the standard PNG if the second format is rejected. */ }
  }
  await clipboard.write([new ClipboardItem({ [pngType]: blob })])
}

export function readOriginalShareImage(clipboard: DataTransfer): File | undefined {
  const html = clipboard.getData(htmlType)
  if (!html.includes(marker) || !html.includes(dataPrefix)) return
  const template = document.createElement('template')
  template.innerHTML = html
  const src = template.content.querySelector(`img[${marker}]`)?.getAttribute('src')
  if (!src?.startsWith(dataPrefix)) return
  try {
    const bytes = strToU8(atob(src.slice(dataPrefix.length)), true)
    if (readSharePng(bytes)) return new File([bytes], 'particle-viewer-share.png', { type: pngType })
  } catch { /* Invalid HTML images leave the regular clipboard formats available. */ }
}
