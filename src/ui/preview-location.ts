import { decodeBase64Url, decodeSharePayload, encodeBase64Url, encodeSharePayload, type ShareState } from './share-payload.ts'

function controllerOrigin(value: string | null) {
  if (!value) return
  try {
    const url = new URL(value)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value) return value
  } catch { /* Ignore malformed origins. */ }
}

export function previewLocation(search: string, hash = '') {
  const parameters = new URLSearchParams(search)
  const flag = (name: string, fallback: boolean) => {
    const value = parameters.get(name)?.toLowerCase()
    if (value === '1' || value === 'true') return true
    if (value === '0' || value === 'false') return false
    return fallback
  }
  const only = flag('preview', false)
  const timeline = !only || flag('timeline', true)
  const controller = only && controllerOrigin(parameters.get('controller'))
  const encoded = new URLSearchParams(hash.replace(/^#/, '')).get('p')
  const bytes = encoded && decodeBase64Url(encoded)
  const shared = bytes ? decodeSharePayload(bytes) : null
  return {
    only,
    timeline,
    ...(controller ? { controller } : {}),
    ...(only && parameters.get('background') === 'black' ? { background: 'black' as const } : {}),
    ...(only && !flag('loop', true) ? { loop: false as const } : {}),
    autoplay: flag('autoplay', only && (shared?.tick === undefined || !timeline)),
    command: shared?.source ?? parameters.get('command') ?? undefined,
    ...(shared?.camera === undefined ? {} : { camera: shared.camera }),
    ...(shared?.tick === undefined ? {} : { tick: shared.tick }),
  }
}

export function previewLink(base: string, state: ShareState, timeline: boolean) {
  const url = new URL(base)
  url.search = new URLSearchParams({ preview: '1', timeline: timeline ? '1' : '0' }).toString()
  url.hash = 'p=' + encodeBase64Url(encodeSharePayload(state))
  return url.href
}

export function editorLink(base: string) {
  const url = new URL(base)
  for (const name of ['preview', 'timeline', 'autoplay', 'loop', 'background', 'controller']) url.searchParams.delete(name)
  return url.href
}

export function previewIframe(link: string, title: string) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return '<iframe src="' + escape(link) + '" title="' + escape(title) +
    '" width="640" height="360" style="border:0" allowfullscreen></iframe>'
}
