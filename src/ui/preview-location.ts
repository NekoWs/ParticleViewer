export function previewLocation(search: string) {
  const parameters = new URLSearchParams(search)
  const flag = (name: string, fallback: boolean) => {
    const value = parameters.get(name)?.toLowerCase()
    if (value === '1' || value === 'true') return true
    if (value === '0' || value === 'false') return false
    return fallback
  }
  const only = flag('preview', false)
  return {
    only,
    timeline: !only || flag('timeline', true),
    autoplay: flag('autoplay', only),
    command: parameters.get('command') ?? undefined,
  }
}

export function previewLink(base: string, command: string, timeline: boolean) {
  const url = new URL(base)
  url.search = new URLSearchParams({ preview: '1', timeline: timeline ? '1' : '0', command }).toString()
  url.hash = ''
  return url.href
}

export function editorLink(base: string) {
  const url = new URL(base)
  for (const name of ['preview', 'timeline', 'autoplay']) url.searchParams.delete(name)
  return url.href
}

export function previewIframe(link: string, title: string) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return '<iframe src="' + escape(link) + '" title="' + escape(title) +
    '" width="640" height="360" style="border:0" allowfullscreen></iframe>'
}
