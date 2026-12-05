import { TICKS_PER_SECOND } from '../preview/model.ts'
import type { Timeline } from './timeline.ts'

export function playbackShortcut(event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'>) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === ' ') return { type: 'toggle' } as const
  if (event.key.toLowerCase() === 'r') return { type: 'replay' } as const
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const direction = event.key === 'ArrowLeft' ? -1 : 1
  return { type: 'step', ticks: direction * (event.shiftKey ? 1 : TICKS_PER_SECOND), keepPlaying: !event.shiftKey } as const
}

export function playerControls(stage: HTMLElement, bar: HTMLElement, progress: HTMLInputElement, player: Timeline, update: () => void) {
  const owner = stage.ownerDocument
  let tap: { pointer: number; x: number; y: number } | undefined
  const toggle = () => { player.toggle(); update() }
  const closeToStart = (event: PointerEvent) =>
    !!tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= (event.pointerType === 'touch' ? 10 : 5)

  stage.tabIndex = 0
  stage.setAttribute('role', 'group')
  stage.dataset.label = 'timeline.stage'
  stage.addEventListener('pointerdown', event => {
    tap = event.isPrimary && event.button === 0 ? { pointer: event.pointerId, x: event.clientX, y: event.clientY } : undefined
  })
  owner.addEventListener('pointerdown', event => { if (tap && event.pointerId !== tap.pointer) tap = undefined }, true)
  owner.addEventListener('pointermove', event => {
    if (tap?.pointer === event.pointerId && !closeToStart(event)) tap = undefined
  }, true)
  owner.addEventListener('pointercancel', event => { if (tap?.pointer === event.pointerId) tap = undefined }, true)
  owner.addEventListener('pointerup', event => {
    if (tap?.pointer !== event.pointerId) return
    const isTap = closeToStart(event) && stage.contains(owner.elementFromPoint(event.clientX, event.clientY))
    tap = undefined
    if (!isTap || !player.duration || event.button !== 0) return
    if (event.pointerType !== 'touch') stage.focus({ preventScroll: true })
    toggle()
  }, true)
  owner.addEventListener('keydown', event => {
    const shortcut = playbackShortcut(event)
    const target = event.target instanceof Element ? event.target : null
    if (!shortcut || !player.duration || event.defaultPrevented || event.isComposing ||
      target?.closest('dialog, [contenteditable], select, textarea, [role=listbox]') ||
      (target?.closest('input') && target !== progress)) return
    if (target?.closest('button, a') && (shortcut.type === 'toggle' || !bar.contains(target))) return
    event.preventDefault()
    if (shortcut.type === 'step') {
      player.step(shortcut.ticks, shortcut.keepPlaying)
      update()
    } else if (!event.repeat) {
      if (shortcut.type === 'replay') { player.replay(); update() }
      else toggle()
    }
  })
}
