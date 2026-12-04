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
