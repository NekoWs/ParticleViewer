import type { ParticleAssets } from '../assets/particle-assets.ts'
import { TICKS_PER_SECOND } from '../preview/model.ts'
import { thumbnailSize, ThumbnailRenderer } from '../preview/thumbnail.ts'
import type { ThumbnailRequest, ThumbnailResult } from './example-thumbnail.worker.ts'
import { examples, type ExampleId } from './examples.ts'
import { popupSpace } from './visual-viewport.ts'
import { touchActivation } from './touch.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

const byId = new Map(examples.map(example => [example.id, example]))

export function exampleLibrary(control: HTMLElement, sheet: HTMLDialogElement, compact: MediaQueryList,
  assets: ParticleAssets, choose: (id: ExampleId, touch: boolean) => void) {
  const trigger = control.querySelector<HTMLButtonElement>('#examples')!
  const panel = control.querySelector<HTMLElement>('#examples-panel')!
  const header = control.closest<HTMLElement>('.editor-heading')!
  const workspace = control.closest<HTMLElement>('.workspace')!
  const scroll = panel.querySelector<HTMLElement>('.example-scroll')!
  const tabBar = panel.querySelector<HTMLElement>('.example-tabs')!
  const tabs = [...tabBar.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const panes = [...scroll.querySelectorAll<HTMLElement>('[role=tabpanel]')]
  const tabsCards = panes.map(pane => [...pane.querySelectorAll<HTMLButtonElement>('[data-example]')])
  const cards = tabsCards.flat()
  const visibleCards = new Set<HTMLButtonElement>()
  const posters = new Set<HTMLButtonElement>()
  const unavailable = new Set<HTMLButtonElement>()
  const animated = document.createElement('canvas')
  animated.width = thumbnailSize.width
  animated.height = thumbnailSize.height
  animated.className = 'example-playback'
  animated.setAttribute('aria-hidden', 'true')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let worker: Worker | undefined
  let fallback: { canvas: HTMLCanvasElement; renderer: ThumbnailRenderer } | undefined
  let active = 0
  let open = false
  let pinned = false
  let hide = 0
  let frame = 0
  let loading = false
  let playing: { card: HTMLButtonElement; start?: number; next: number } | undefined

  function updateTabFades() {
    const { scrollLeft, scrollWidth, clientWidth } = tabBar
    tabBar.dataset.scrollStart = String(scrollLeft > 1)
    tabBar.dataset.scrollEnd = String(clientWidth > 0 && scrollWidth - clientWidth - scrollLeft > 1)
  }

  function revealActiveTab() {
    tabs[active].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    updateTabFades()
  }

  tabBar.addEventListener('scroll', updateTabFades, { passive: true })
  const tabSize = new ResizeObserver(updateTabFades)
  for (const element of [tabBar, ...tabs]) tabSize.observe(element)

  const cardId = (card: HTMLButtonElement) => card.dataset.example as ExampleId
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!open || !panes[active].contains(entry.target)) continue
      const card = entry.target as HTMLButtonElement
      if (entry.isIntersecting) visibleCards.add(card)
      else {
        visibleCards.delete(card)
        if (playing?.card === card) restore()
      }
    }
    scheduleThumbnail()
  }, { root: scroll })

  function positionPanel() {
    if (compact.matches) return
    const { above, below } = popupSpace(header)
    const roomAbove = Math.min(above, header.getBoundingClientRect().top - workspace.getBoundingClientRect().top - 12)
    const upward = below < 300 && roomAbove > below
    panel.dataset.above = String(upward)
    panel.style.setProperty('--examples-space', Math.max(0, upward ? roomAbove : below) + 'px')
  }

  function show(visible: boolean, immediate = false) {
    clearTimeout(hide)
    if (visible === open) return
    open = visible
    trigger.setAttribute('aria-expanded', String(visible))
    panel.inert = !visible
    if (visible) {
      if (compact.matches) openDialog(sheet)
      else positionPanel()
      revealActiveTab()
      observeCards()
    } else {
      pinned = false
      observer.disconnect()
      visibleCards.clear()
      cancelAnimationFrame(frame)
      frame = 0
      restore()
      if (sheet.open) return closeDialog(sheet, immediate)
    }
  }

  function observeCards() {
    observer.disconnect()
    visibleCards.clear()
    for (const card of tabsCards[active]) observer.observe(card)
  }

  function scheduleThumbnail() {
    if (!open || loading || frame) return
    frame = requestAnimationFrame(renderThumbnail)
  }

  async function renderThumbnail(time: number) {
    frame = 0
    const card = playing?.card ?? [...visibleCards].find(item => !posters.has(item) && !unavailable.has(item))
    if (!card) return
    const playback = playing && posters.has(card) ? playing : undefined
    if (playback && time < playback.next) { scheduleThumbnail(); return }
    let elapsed: number | undefined
    if (playback) {
      playback.start ??= time
      playback.next = time + 1000 / 30
      elapsed = (time - playback.start) * TICKS_PER_SECOND / 1000
    }
    loading = true
    const example = byId.get(cardId(card))!
    try {
      const result = await requestThumbnail({ ...example, elapsed })
      try {
        if ('failed' in result) throw Error('Example preview unavailable')
        if (!open || playback && playback !== playing || !panes[active].contains(card)) return
        const poster = card.querySelector('canvas')!
        const canvas = playback ? animated : poster
        const context = canvas.getContext('2d')
        if (!context) throw Error('Example preview canvas unavailable')
        if ('bitmap' in result) context.drawImage(result.bitmap, 0, 0)
        else {
          if (!fallback) {
            const canvas = document.createElement('canvas')
            fallback = { canvas, renderer: new ThumbnailRenderer(canvas, assets) }
          }
          fallback.renderer.draw(result.frame, result.shot)
          context.drawImage(fallback.canvas, 0, 0)
        }
        if (!playback) posters.add(card)
        else if (animated.parentElement !== card) poster.after(animated)
      } finally {
        if ('bitmap' in result) result.bitmap.close()
      }
    } catch {
      unavailable.add(card)
      if (playing?.card === card) restore()
    } finally {
      loading = false
      scheduleThumbnail()
    }
  }

  function requestThumbnail(request: ThumbnailRequest) {
    const current = worker ??= new Worker(new URL('./example-thumbnail.worker.ts', import.meta.url), { type: 'module' })
    return new Promise<ThumbnailResult>(resolve => {
      current.onmessage = (event: MessageEvent<ThumbnailResult>) => resolve(event.data)
      current.onerror = event => {
        event.preventDefault()
        current.terminate()
        worker = undefined
        resolve({ failed: true })
      }
      current.postMessage(request)
    })
  }

  function selectTab(index: number, focus = false) {
    if (index !== active) {
      restore()
      active = index
      for (const [i, tab] of tabs.entries()) {
        tab.setAttribute('aria-selected', String(i === active))
        tab.tabIndex = i === active ? 0 : -1
        panes[i].hidden = i !== active
      }
      scroll.scrollTop = 0
      observeCards()
    }
    if (focus) tabs[index].focus({ preventScroll: true })
    revealActiveTab()
  }

  function animate(card: HTMLButtonElement) {
    if (!open || playing?.card === card || reducedMotion.matches || unavailable.has(card)) return
    restore()
    playing = { card, next: 0 }
    scheduleThumbnail()
  }

  function restore() {
    animated.remove()
    playing = undefined
    scheduleThumbnail()
  }

  function close(restoreFocus = false) {
    const closed = show(false)
    if (restoreFocus) {
      const focus = () => { if (!open) trigger.focus({ preventScroll: true }) }
      if (closed) void closed.then(focus)
      else focus()
    }
    return closed
  }

  function adapt() {
    if (open) show(false, true)
    else if (sheet.open) void closeDialog(sheet, true)
    if (compact.matches) {
      trigger.setAttribute('aria-haspopup', 'dialog')
      trigger.setAttribute('aria-controls', sheet.id)
      sheet.append(panel)
    } else {
      trigger.removeAttribute('aria-haspopup')
      trigger.setAttribute('aria-controls', panel.id)
      control.append(panel)
    }
  }

  sheet.querySelector('#examples-close')!.addEventListener('click', () => close(true))
  sheet.addEventListener('click', event => { if (event.target === sheet) close(true) })
  sheet.addEventListener('cancel', event => { event.preventDefault(); close(true) })
  compact.addEventListener('change', adapt)
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) restore() })
  adapt()
  trigger.addEventListener('click', () => {
    if (pinned) { close(true); return }
    pinned = true
    show(true)
  })
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    pinned = true
    show(true)
    tabsCards[active][0]?.focus()
  })
  control.addEventListener('pointerenter', event => {
    if (!compact.matches && event.pointerType === 'mouse') show(true)
  })
  control.addEventListener('pointerleave', event => {
    if (!compact.matches && event.pointerType === 'mouse' && !pinned) hide = window.setTimeout(() => {
      if (!panel.contains(document.activeElement)) close()
    }, 150)
  })
  control.addEventListener('focusout', event => {
    if (!compact.matches && event.relatedTarget && !control.contains(event.relatedTarget as Node) && !control.matches(':hover')) close()
  })
  control.addEventListener('keydown', event => {
    if (open && event.key === 'Escape') { event.preventDefault(); close(true) }
  })
  document.addEventListener('pointerdown', event => {
    if (!compact.matches && open && !control.contains(event.target as Node)) close()
  })
  window.addEventListener('resize', () => { if (open) positionPanel() })
  window.visualViewport?.addEventListener('resize', () => { if (open) positionPanel() })
  tabBar.addEventListener('wheel', event => {
    const mode = event.deltaMode
    if (!event.cancelable || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
    const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? tabBar.clientWidth : 1
    const before = tabBar.scrollLeft
    tabBar.scrollLeft += event.deltaY * unit
    if (tabBar.scrollLeft !== before) event.preventDefault()
  }, { passive: false })
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(i))
    tab.addEventListener('keydown', event => {
      let next = i
      if (event.key === 'ArrowRight') next = (i + 1) % tabs.length
      else if (event.key === 'ArrowLeft') next = (i + tabs.length - 1) % tabs.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = tabs.length - 1
      else return
      event.preventDefault()
      selectTab(next, true)
    })
  }
  for (const card of cards) {
    card.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') animate(card) })
    card.addEventListener('pointerleave', () => { if (playing?.card === card && document.activeElement !== card) restore() })
    card.addEventListener('focus', () => animate(card))
    card.addEventListener('blur', () => { if (playing?.card === card && !card.matches(':hover')) restore() })
    card.addEventListener('click', event => {
      const touch = touchActivation(event)
      const closed = close(touch || compact.matches)
      const load = () => choose(cardId(card), touch)
      if (closed) void closed.then(load)
      else load()
    })
  }
  return { select(id?: ExampleId) {
    for (const card of cards) card.setAttribute('aria-pressed', String(card.dataset.example === id))
  } }
}
