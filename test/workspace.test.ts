import assert from 'node:assert/strict'
import test from 'node:test'
import { dockTarget, floatingFraction, floatingPosition } from '../src/ui/dock-layout.ts'

test('editor docking picks all four edges, with a neutral center and stable corners', () => {
  const area = { x: 20, y: 100, width: 800, height: 600 }
  assert.equal(dockTarget({ x: 420, y: 112 }, area), 'top')
  assert.equal(dockTarget({ x: 810, y: 400 }, area), 'right')
  assert.equal(dockTarget({ x: 420, y: 694 }, area), 'bottom')
  assert.equal(dockTarget({ x: 32, y: 400 }, area), 'left')
  assert.equal(dockTarget({ x: 420, y: 400 }, area), undefined)
  assert.equal(dockTarget({ x: 19, y: 300 }, area), undefined)
  assert.equal(dockTarget({ x: 32, y: 110 }, area, 'left'), 'left')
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
