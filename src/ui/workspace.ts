import { t } from '../i18n/locale.ts'
import { dockEdges, dockTarget, floatingFraction, floatingPosition, type DockEdge, type Position } from './dock-layout.ts'
import { icon } from './layout.ts'

const storageKey = 'particle-viewer.workspace'
const defaultPosition = { x: .96, y: .94 }

export function dockWorkspace(workspace: HTMLElement) {
  const scene = workspace.querySelector<HTMLElement>('#preview-panel')!
  const header = workspace.querySelector<HTMLElement>('#editor-heading')!
  const guide = workspace.querySelector<HTMLElement>('#dock-guide')!
  const trigger = workspace.querySelector<HTMLButtonElement>('#dock-editor')!
  const menu = workspace.querySelector<HTMLElement>('#dock-choices')!
  const floatButton = scene.querySelector<HTMLButtonElement>('#float-preview')!
  const moveHandle = scene.querySelector<HTMLButtonElement>('#move-preview')!
  const choices = [...menu.querySelectorAll<HTMLButtonElement>('[data-edge]')]
  const narrow = matchMedia('(max-width: 720px)')
  let saved = readState()
  let dock = saved?.dock ?? (narrow.matches ? 'top' : 'left')
  let floating = saved?.floating ?? false
  let position = saved?.position ?? defaultPosition

  function save() {
    saved = { dock, floating, position }
    try { localStorage.setItem(storageKey, JSON.stringify(saved)) } catch { /* Embedded storage can be disabled. */ }
  }

  function paint() {
    workspace.dataset.dock = dock
    workspace.dataset.floating = String(floating)
    for (const choice of choices) choice.setAttribute('aria-pressed', String(!floating && choice.dataset.edge === dock))
    floatButton.setAttribute('aria-pressed', String(floating))
    floatButton.dataset.tip = floating ? 'dock.attachPreview' : 'dock.floatPreview'
    floatButton.replaceChildren(icon(floating ? 'dock' : 'float'))
    floatButton.title = t(floatButton.dataset.tip)
    floatButton.setAttribute('aria-label', floatButton.title)
    place()
  }

  function area() {
    const rect = guide.getBoundingClientRect()
    const parent = workspace.getBoundingClientRect()
    return { x: rect.left - parent.left, y: rect.top - parent.top, width: rect.width, height: rect.height }
  }

  function size() { return { width: scene.offsetWidth, height: scene.offsetHeight } }

  function place(next = position) {
    if (!floating || document.fullscreenElement === scene) return
    const at = floatingPosition(area(), size(), next)
    scene.style.setProperty('--float-x', at.x + 'px')
    scene.style.setProperty('--float-y', at.y + 'px')
  }

  function choose(edge: DockEdge) {
    dock = edge
    floating = false
    save()
    paint()
  }

  function showMenu(show: boolean, focus = false) {
    menu.inert = !show
    trigger.setAttribute('aria-expanded', String(show))
    if (focus) (show ? choices.find(button => button.dataset.edge === dock) ?? choices[0] : trigger).focus()
  }

  trigger.addEventListener('click', () => showMenu(menu.inert, true))
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    showMenu(true, true)
  })
  for (const button of choices) button.addEventListener('click', () => {
    choose(button.dataset.edge as DockEdge)
    showMenu(false, true)
  })
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget as Node)) showMenu(false)
  })
  header.addEventListener('keydown', event => {
    if (menu.inert) return
    if (event.key === 'Escape') showMenu(false, true)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const i = choices.indexOf(document.activeElement as HTMLButtonElement)
      choices[(i + (event.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length].focus()
    } else return
    event.preventDefault()
  })
  document.addEventListener('pointerdown', event => {
    if (!menu.inert && !menu.contains(event.target as Node) && !trigger.contains(event.target as Node)) showMenu(false)
  })

  pointerDrag(header, event => {
    const target = event.target as HTMLElement
    if (target.closest('button, .popup') || document.fullscreenElement) return
    let active: DockEdge | undefined
    return {
      move(point) {
        workspace.dataset.docking = 'true'
        const rect = guide.getBoundingClientRect()
        active = dockTarget(point, { x: rect.left, y: rect.top, width: rect.width, height: rect.height }, active)
        guide.dataset.target = active ?? ''
      },
      end(commit) {
        delete workspace.dataset.docking
        delete guide.dataset.target
        if (commit && active) choose(active)
      },
    }
  })

  floatButton.addEventListener('click', () => {
    if (document.fullscreenElement === scene) void document.exitFullscreen().catch(() => {})
    floating = !floating
    save()
    paint()
  })

  pointerDrag(moveHandle, (_, start) => {
    if (!floating || document.fullscreenElement === scene) return
    const rect = scene.getBoundingClientRect()
    const workspaceRect = workspace.getBoundingClientRect()
    const base = { x: rect.left - workspaceRect.left, y: rect.top - workspaceRect.top }
    let next = position
    return {
      move(point) {
        workspace.dataset.movingScene = 'true'
        next = floatingFraction(area(), size(), { x: base.x + point.x - start.x, y: base.y + point.y - start.y })
        place(next)
      },
      end(commit) {
        delete workspace.dataset.movingScene
        if (commit) { position = next; save() }
        place()
      },
    }
  })

  moveHandle.addEventListener('keydown', event => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta || !floating || document.fullscreenElement === scene) return
    event.preventDefault()
    const step = event.shiftKey ? 32 : 8
    const at = floatingPosition(area(), size(), position)
    position = floatingFraction(area(), size(), { x: at.x + delta[0] * step, y: at.y + delta[1] * step })
    place()
    save()
  })

  new ResizeObserver(() => { if (!workspace.dataset.movingScene) place() }).observe(workspace)
  document.addEventListener('fullscreenchange', () => place())
  narrow.addEventListener('change', () => { if (!saved) { dock = narrow.matches ? 'top' : 'left'; paint() } })
  paint()
  return { refresh: paint }
}

type Drag = { move(point: Position): void; end(commit: boolean): void }

function pointerDrag(handle: HTMLElement, setup: (event: PointerEvent, start: Position) => Drag | undefined) {
  let gesture: { id: number; start: Position; drag: Drag; active: boolean } | undefined
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || gesture) return
    const start = { x: event.clientX, y: event.clientY }
    const drag = setup(event, start)
    if (!drag) return
    gesture = { id: event.pointerId, start, drag, active: false }
    handle.setPointerCapture(event.pointerId)
    event.preventDefault()
  })
  handle.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return
    const point = { x: event.clientX, y: event.clientY }
    if (!gesture.active && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < 5) return
    gesture.active = true
    gesture.drag.move(point)
  })
  function finish(commit: boolean) {
    const current = gesture
    if (!current) return
    gesture = undefined
    if (handle.hasPointerCapture(current.id)) handle.releasePointerCapture(current.id)
    current.drag.end(commit && current.active)
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    handle.addEventListener(type, event => {
      if (gesture?.id !== event.pointerId) return
      if (type === 'pointerup' && gesture.active) gesture.drag.move({ x: event.clientX, y: event.clientY })
      finish(type === 'pointerup')
    })
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && gesture) finish(false) })
}

function readState(): { dock: DockEdge; floating: boolean; position: Position } | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (stored && dockEdges.includes(stored.dock) && typeof stored.floating === 'boolean' &&
      Number.isFinite(stored.position?.x) && Number.isFinite(stored.position?.y)) return stored
  } catch { /* Invalid or blocked storage. */ }
}
