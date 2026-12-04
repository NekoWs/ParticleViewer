export function trackVisualViewport() {
  const visual = window.visualViewport
  if (!visual) return
  const root = document.documentElement
  let frame = 0

  const resize = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      // Keep layout stable when the reader pinches to zoom the page itself.
      if (Math.abs(visual.width - root.clientWidth) > 4) return
      root.style.setProperty('--visual-height', Math.round(visual.height) + 'px')
      root.style.setProperty('--visual-offset', Math.round(visual.offsetTop) + 'px')
      root.toggleAttribute('data-keyboard', root.clientHeight - visual.height > 110)
    })
  }

  visual.addEventListener('resize', resize)
  visual.addEventListener('scroll', resize)
  resize()
}

export function popupSpace(anchor: HTMLElement) {
  const { top, bottom } = anchor.getBoundingClientRect()
  const viewport = window.visualViewport
  const viewTop = viewport?.offsetTop ?? 0
  const viewBottom = viewTop + (viewport?.height ?? document.documentElement.clientHeight)
  return { above: top - viewTop - 12, below: viewBottom - bottom - 12 }
}
