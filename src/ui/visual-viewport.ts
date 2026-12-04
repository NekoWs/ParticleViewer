export function trackVisualViewport() {
  const visual = window.visualViewport
  if (!visual) return
  const root = document.documentElement
  const mobile = matchMedia('(pointer: coarse), (max-width: 599px)')
  let fullHeight = visual.height
  let width = visual.width
  let frame = 0

  const resize = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      // Keep layout stable when the reader pinches to zoom the page itself.
      if (Math.abs(visual.width - root.clientWidth) > 4) return
      const focused = document.activeElement
      const typing = focused?.matches('[contenteditable=true], textarea, input:is([type=text], [type=search], [type=number])')
      const wasOpen = root.hasAttribute('data-keyboard')
      if (Math.abs(width - visual.width) > 20 || (!typing && !wasOpen)) fullHeight = visual.height
      else fullHeight = Math.max(fullHeight, visual.height)
      width = visual.width
      const keyboard = mobile.matches && (typing || wasOpen) && Math.max(root.clientHeight, fullHeight) - visual.height > 105
      root.style.setProperty('--visual-height', Math.round(visual.height) + 'px')
      root.style.setProperty('--visual-offset', Math.round(visual.offsetTop) + 'px')
      root.toggleAttribute('data-keyboard', Boolean(keyboard))
      const editing = focused?.closest('#editor') ||
        (root.hasAttribute('data-keyboard-editor') && !focused?.closest('dialog'))
      root.toggleAttribute('data-keyboard-editor', Boolean(keyboard && editing))
    })
  }

  visual.addEventListener('resize', resize)
  visual.addEventListener('scroll', resize)
  window.addEventListener('resize', resize)
  document.addEventListener('focusin', resize)
  document.addEventListener('focusout', resize)
  resize()
}

export function popupSpace(anchor: HTMLElement) {
  const { top, bottom } = anchor.getBoundingClientRect()
  const viewport = window.visualViewport
  const viewTop = viewport?.offsetTop ?? 0
  const viewBottom = viewTop + (viewport?.height ?? document.documentElement.clientHeight)
  return { above: top - viewTop - 12, below: viewBottom - bottom - 12 }
}
