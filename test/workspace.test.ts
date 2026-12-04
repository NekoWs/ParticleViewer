import assert from 'node:assert/strict'
import test from 'node:test'
import { dockDirection, dockLimits, dockTarget, floatingFraction, floatingPosition, resizeFloating } from '../src/ui/dock-layout.ts'
import { suppressOrbitContextMenu } from '../src/preview/orbit-context-menu.ts'

test('editor docking picks all four edges, with a neutral center and stable corners', () => {
  const area = { x: 20, y: 100, width: 800, height: 600 }
  assert.equal(dockTarget({ x: 420, y: 112 }, area), 'top')
  assert.equal(dockTarget({ x: 810, y: 400 }, area), 'right')
  assert.equal(dockTarget({ x: 420, y: 694 }, area), 'bottom')
  assert.equal(dockTarget({ x: 32, y: 400 }, area), 'left')
  assert.equal(dockTarget({ x: 420, y: 400 }, area), undefined)
  assert.equal(dockTarget({ x: 19, y: 300 }, area), undefined)
  assert.equal(dockTarget({ x: 32, y: 110 }, area, 'left'), 'left')
  assert.equal(dockTarget({ x: 32, y: 110 }, area, 'left', ['top', 'bottom']), 'top')
  assert.equal(dockTarget({ x: 32, y: 400 }, area, undefined, ['top', 'bottom']), undefined)
})

test('floating offsets remain visible after dragging past the edge and adapt to a resize', () => {
  const area = { x: 20, y: 12, width: 800, height: 600 }
  const panel = { width: 400, height: 250 }
  const at = floatingFraction(area, panel, { x: -20, y: 900 })
  assert.deepEqual(at, { x: 0, y: 1 })
  assert.deepEqual(floatingPosition(area, panel, at), { x: 20, y: 362 })
  assert.deepEqual(floatingPosition({ ...area, height: 440 }, panel, at), { x: 20, y: 202 })
  assert.deepEqual(floatingPosition(area, { width: 810, height: 710 }, at), { x: 20, y: 12 })
})

test('divider limits leave space for both panels and invert for the right and bottom docks', () => {
  assert.deepEqual(dockLimits(900, true), { min: 190, max: 640 })
  assert.deepEqual(dockLimits(600, false), { min: 130, max: 305 })
  const narrow = dockLimits(260, true)
  assert.ok(narrow.min < narrow.max && narrow.min > 100 && narrow.max < 140)
  assert.deepEqual((['left', 'right', 'top', 'bottom'] as const).map(dockDirection), [1, -1, 1, -1])
})

test('floating scene edges retain the opposite side and clamp size to the workspace', () => {
  const area = { x: 10, y: 20, width: 800, height: 650 }
  const panel = { x: 180, y: 180, width: 400, height: 350 }
  const minimum = { width: 240, height: 265 }
  const vectors = { x: -300, y: 200 }
  assert.deepEqual(resizeFloating(panel, area, 'nw', vectors, minimum), { x: 10, y: 265, width: 570, height: 265 })
  assert.deepEqual(resizeFloating(panel, area, 'se', { x: 500, y: 500 }, minimum),
    { x: 180, y: 180, width: 630, height: 490 })
  assert.deepEqual(resizeFloating(panel, area, 'e', { x: -250, y: -300 }, minimum),
    { x: 180, y: 180, width: 240, height: 350 })
})

test('a scene right drag suppresses a menu at its release point while other context menus still open', () => {
  const owner = new EventTarget()
  const canvas = { ownerDocument: owner }
  const editor = {}
  suppressOrbitContextMenu(canvas as unknown as HTMLCanvasElement)
  function dispatch(type: string, target: object, fields: Record<string, unknown> = { button: 2 }) {
    const event = new Event(type, { cancelable: true })
    Object.defineProperty(event, 'target', { value: target })
    Object.assign(event, fields)
    owner.dispatchEvent(event)
    return event.defaultPrevented
  }
  dispatch('mousedown', canvas)
  dispatch('keydown', editor, { key: 'Control' })
  dispatch('mouseup', editor)
  assert.equal(dispatch('contextmenu', editor), true)
  dispatch('mousedown', editor)
  assert.equal(dispatch('contextmenu', editor), false)
  dispatch('mousedown', canvas)
  dispatch('keydown', editor, { key: 'ContextMenu' })
  assert.equal(dispatch('contextmenu', editor), false)
})
