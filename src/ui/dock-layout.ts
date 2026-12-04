export const dockEdges = ['top', 'right', 'bottom', 'left'] as const
export type DockEdge = typeof dockEdges[number]
export type Position = { x: number; y: number }
type Size = { width: number; height: number }
type Rectangle = Position & Size

export function dockTarget(point: Position, area: Rectangle, previous?: DockEdge): DockEdge | undefined {
  const x = (point.x - area.x) / area.width
  const y = (point.y - area.y) / area.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return
  const distances = { top: y, right: 1 - x, bottom: 1 - y, left: x }
  const nearest = dockEdges.reduce((best, edge) => distances[edge] < distances[best] ? edge : best)
  if (distances[nearest] > .31) return
  return previous && distances[previous] - distances[nearest] < .04 ? previous : nearest
}

export function floatingPosition(area: Rectangle, panel: Size, position: Position) {
  const width = Math.max(0, area.width - panel.width)
  const height = Math.max(0, area.height - panel.height)
  return { x: area.x + width * unit(position.x), y: area.y + height * unit(position.y) }
}

export function floatingFraction(area: Rectangle, panel: Size, point: Position) {
  return { x: unit((point.x - area.x) / Math.max(1, area.width - panel.width)),
    y: unit((point.y - area.y) / Math.max(1, area.height - panel.height)) }
}

const unit = (value: number) => Math.min(1, Math.max(0, value))
