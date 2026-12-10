import { t } from '../i18n/locale.ts'
import {
  clamp, dockDirection, dockEdges, dockLimits, dockTarget, floatingFraction, floatingPosition,
  resizeFloating, sideDock, type DockEdge, type Position, type ResizeEdge, type Size,
} from './dock-layout.ts'
import { icon } from './layout.ts'
import { popupSpace } from './visual-viewport.ts'

const storageKey = 'particle-viewer.workspace'
const defaultPosition = { x: .96, y: .94 }
type Split = 'column' | 'row'
type WorkspaceState = { dock?: DockEdge; floating: boolean; position: Position; split?: Partial<Record<Split, number>>; window?: Partial<Size> }
const stackedEdges = ['top', 'bottom'] as const

export function dockWorkspace(workspace: HTMLElement) {
  const scene = workspace.querySelector<HTMLElement>('#preview-panel')!
  const header = workspace.querySelector<HTMLElement>('#editor-heading')!
  const guide = workspace.querySelector<HTMLElement>('#dock-guide')!
  const trigger = workspace.querySelector<HTMLButtonElement>('#dock-editor')!
  const menu = workspace.querySelector<HTMLElement>('#dock-choices')!
  const floatButton = scene.querySelector<HTMLButtonElement>('#float-preview')!
  const moveHandle = scene.querySelector<HTMLElement>('#move-preview')!
  const splitter = workspace.querySelector<HTMLElement>('#editor-splitter')!
  const sidebar = workspace.querySelector<HTMLElement>('.sidebar')!
  const choices = [...menu.querySelectorAll<HTMLButtonElement>('[data-edge]')]
  const narrowPortrait = matchMedia('(max-width: 599px) and (orientation: portrait)')
  const portrait = matchMedia('(orientation: portrait)')
  const coarsePointer = matchMedia('(pointer: coarse)')
  const stacked = matchMedia('(max-width: 599px), (max-width: 900px) and (orientation: portrait) and (pointer: coarse)')
  const saved = readState()
  let preferred = saved?.dock
  const currentDock = () => preferred && (!narrowPortrait.matches || !sideDock(preferred)) ? preferred : stacked.matches ? 'bottom' : 'left'
  let dock = currentDock()
  let floating = saved?.floating ?? false
  let position = saved?.position ?? defaultPosition
  let split = saved?.split ?? {}
  let windowSize = saved?.window ?? {}
  const fullscreen = () => document.fullscreenElement === scene || scene.hasAttribute('data-expanded')
  const visibleChoices = () => choices.filter(button => !button.hidden)

  function save() {
    const state: WorkspaceState = { dock: preferred, floating, position, split, window: windowSize }
    try { localStorage.setItem(storageKey, JSON.stringify(state)) } catch { /* Embedded storage can be disabled. */ }
  }

  function paint() {
    workspace.dataset.dock = dock
    workspace.dataset.floating = String(floating)
    for (const choice of choices) {
      choice.hidden = narrowPortrait.matches && sideDock(choice.dataset.edge as DockEdge)
      choice.setAttribute('aria-pressed', String(!floating && choice.dataset.edge === dock))
    }
    floatButton.setAttribute('aria-pressed', String(floating))
    floatButton.dataset.tip = floating ? 'dock.attachPreview' : 'dock.floatPreview'
    floatButton.replaceChildren(icon(floating ? 'dock' : 'float'))
    floatButton.title = t(floatButton.dataset.tip)
    floatButton.setAttribute('aria-label', floatButton.title)
    paintSplit()
    paintFloatingSize()
    place()
    if (!menu.inert) positionMenu()
  }

  function area() {
    const rect = guide.getBoundingClientRect()
    const parent = workspace.getBoundingClientRect()
    return { x: rect.left - parent.left, y: rect.top - parent.top, width: rect.width, height: rect.height }
  }

  function size() { return { width: scene.offsetWidth, height: scene.offsetHeight } }

  function splitBounds(axis: Split) {
    const horizontal = axis === 'column'
    const bounds = area()
    const gap = Number.parseFloat(getComputedStyle(workspace).getPropertyValue('--split-gap'))
    const available = Math.max(1, (horizontal ? bounds.width : bounds.height) - gap)
    return { available, ...dockLimits(available, horizontal) }
  }

  function splitSize(axis: Split) { return axis === 'column' ? sidebar.offsetWidth : sidebar.offsetHeight }

  function paintSplit(next = split) {
    for (const axis of ['column', 'row'] as const) {
      const { available, min, max } = splitBounds(axis)
      const property = '--editor-custom-' + axis
      if (next[axis] === undefined) workspace.style.removeProperty(property)
      else workspace.style.setProperty(property, clamp(next[axis] * available, min, max) + 'px')
    }
    const axis = sideDock(dock) ? 'column' : 'row'
    const { min, max } = splitBounds(axis)
    splitter.setAttribute('aria-orientation', axis === 'column' ? 'vertical' : 'horizontal')
    splitter.setAttribute('aria-valuemin', String(Math.round(min)))
    splitter.setAttribute('aria-valuemax', String(Math.round(max)))
    splitter.setAttribute('aria-valuenow', String(Math.round(clamp(splitSize(axis), min, max))))
  }

  function paintFloatingSize(next = windowSize) {
    for (const dimension of ['width', 'height'] as const) {
      const property = '--float-' + dimension
      const value = next[dimension]
      if (value === undefined) scene.style.removeProperty(property)
      else scene.style.setProperty(property, value + 'px')
    }
  }

  function place(next = position) {
    if (!floating || fullscreen()) return
    const at = floatingPosition(area(), size(), next)
    scene.style.setProperty('--float-x', at.x + 'px')
    scene.style.setProperty('--float-y', at.y + 'px')
  }

  function choose(edge: DockEdge) {
    preferred = edge
    dock = currentDock()
    floating = false
    save()
    paint()
  }

  function positionMenu() {
    const { above, below } = popupSpace(header)
    menu.dataset.above = String(below < 104 && above > below)
  }

  function showMenu(show: boolean, focus = false) {
    if (show) positionMenu()
    menu.inert = !show
    trigger.setAttribute('aria-expanded', String(show))
    if (focus) (show ? visibleChoices().find(button => button.dataset.edge === dock) ?? visibleChoices()[0] : trigger).focus()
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
      const options = visibleChoices()
      const i = options.indexOf(document.activeElement as HTMLButtonElement)
      options[(i + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length].focus()
    } else return
    event.preventDefault()
  })
  document.addEventListener('pointerdown', event => {
    if (!menu.inert && !menu.contains(event.target as Node) && !trigger.contains(event.target as Node)) showMenu(false)
  })

  pointerDrag(header, event => {
    const target = event.target as HTMLElement
    if (target.closest('button, .popup') || fullscreen()) return
    const verticalOnly = portrait.matches && (narrowPortrait.matches || coarsePointer.matches || event.pointerType === 'touch')
    const edges = verticalOnly ? stackedEdges : dockEdges
    guide.toggleAttribute('data-vertical-only', verticalOnly)
    let active: DockEdge | undefined
    return {
      move(point) {
        workspace.dataset.docking = 'true'
        const rect = guide.getBoundingClientRect()
        active = dockTarget(point, { x: rect.left, y: rect.top, width: rect.width, height: rect.height }, active, edges)
        guide.dataset.target = active ?? ''
      },
      end(commit) {
        delete workspace.dataset.docking
        delete guide.dataset.target
        if (commit && active) choose(active)
      },
    }
  })

  pointerDrag(splitter, (_, start) => {
    const axis = sideDock(dock) ? 'column' : 'row'
    const coordinate = axis === 'column' ? 'x' : 'y'
    const initial = splitSize(axis)
    const sign = dockDirection(dock)
    let next = split
    return {
      move(point) {
        const { available, min, max } = splitBounds(axis)
        const pixels = clamp(initial + sign * (point[coordinate] - start[coordinate]), min, max)
        next = { ...split, [axis]: pixels / available }
        splitter.dataset.active = ''
        paintSplit(next)
      },
      end(commit) {
        delete splitter.dataset.active
        if (commit) { split = next; save() }
        paintSplit()
      },
    }
  })

  splitter.addEventListener('keydown', event => {
    const axis = sideDock(dock) ? 'column' : 'row'
    const arrows = axis === 'column' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
    const index = arrows.indexOf(event.key)
    if (index < 0 && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const { available, min, max } = splitBounds(axis)
    const step = (event.shiftKey ? 32 : 8) * dockDirection(dock)
    const pixels = event.key === 'Home' ? min : event.key === 'End' ? max :
      clamp(splitSize(axis) + (index ? step : -step), min, max)
    split = { ...split, [axis]: pixels / available }
    paintSplit()
    save()
  })

  floatButton.addEventListener('click', () => {
    if (document.fullscreenElement === scene) void document.exitFullscreen().catch(() => {})
    scene.removeAttribute('data-expanded')
    floating = !floating
    save()
    paint()
  })

  for (const handle of scene.querySelectorAll<HTMLElement>('[data-resize]')) {
    pointerDrag(handle, (_, start) => {
      if (!floating || fullscreen()) return
      const edge = handle.dataset.resize as ResizeEdge
      const panel = size()
      const bounds = area()
      const base = { ...floatingPosition(bounds, panel, position), ...panel }
      const minimum = { width: Math.min(240, panel.width), height: Math.min(265, panel.height) }
      let next = position
      let dimensions = windowSize
      return {
        move(point) {
          workspace.dataset.movingScene = 'true'
          const rect = resizeFloating(base, bounds, edge, { x: point.x - start.x, y: point.y - start.y }, minimum)
          dimensions = { ...windowSize }
          if (rect.width !== panel.width) dimensions.width = rect.width
          if (rect.height !== panel.height) dimensions.height = rect.height
          next = floatingFraction(bounds, rect, rect)
          paintFloatingSize(dimensions)
          place(next)
        },
        end(commit) {
          delete workspace.dataset.movingScene
          if (commit) { windowSize = dimensions; position = next; save() }
          paintFloatingSize()
          place()
        },
      }
    })
  }

  pointerDrag(moveHandle, (_, start) => {
    if (!floating || fullscreen()) return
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
    if (!delta || !floating || fullscreen()) return
    event.preventDefault()
    const step = event.shiftKey ? 32 : 8
    const at = floatingPosition(area(), size(), position)
    position = floatingFraction(area(), size(), { x: at.x + delta[0] * step, y: at.y + delta[1] * step })
    place()
    save()
  })

  new ResizeObserver(() => {
    if (!splitter.hasAttribute('data-active')) paintSplit()
    if (!workspace.dataset.movingScene) place()
    if (!menu.inert) positionMenu()
  }).observe(workspace)
  document.addEventListener('fullscreenchange', () => place())
  window.visualViewport?.addEventListener('resize', () => { if (!menu.inert) positionMenu() })
  for (const query of [narrowPortrait, stacked]) query.addEventListener('change', () => { dock = currentDock(); paint() })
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
    if (event.pointerType !== 'touch') event.preventDefault()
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

function readState(): WorkspaceState | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (stored && (stored.dock === undefined || dockEdges.includes(stored.dock)) && typeof stored.floating === 'boolean' &&
      Number.isFinite(stored.position?.x) && Number.isFinite(stored.position?.y)) {
      const { dock, floating, position } = stored
      const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
      return { dock, floating, position, split: { column: finite(stored.split?.column), row: finite(stored.split?.row) },
        window: { width: finite(stored.window?.width), height: finite(stored.window?.height) } }
    }
  } catch { /* Invalid or blocked storage. */ }
}
