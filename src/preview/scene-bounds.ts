import { Box3, Vector3 } from 'three'
import type { Frame, Preview } from './model.ts'
import { trailPath } from './trails.ts'

export function sceneBounds({ bounds, anchor }: Preview, frame?: Frame): Box3 {
  const box = new Box3()
  const vector = new Vector3()
  for (const position of bounds) box.expandByPoint(vector.fromArray(position))
  if (frame) {
    for (const { position } of frame.points) box.expandByPoint(vector.fromArray(position))
    for (const trail of frame.trails ?? []) for (const position of trailPath(trail)) {
      box.expandByPoint(vector.fromArray(position))
    }
    for (const segment of frame.segments) {
      box.expandByPoint(vector.fromArray(segment.from.position))
      box.expandByPoint(vector.fromArray(segment.to.position))
      if ('edge' in segment) for (const { position } of segment.edge) box.expandByPoint(vector.fromArray(position))
    }
  }
  if (box.isEmpty()) box.expandByPoint(vector.fromArray(anchor))
  return box
}
