export const dockEdges = ['top', 'right', 'bottom', 'left'] as const
export type DockEdge = typeof dockEdges[number]
export type Position = { x: number; y: number }
export type Size = { width: number; height: number }
export type Rectangle = Position & Size
export const resizeEdges = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
export type ResizeEdge = typeof resizeEdges[number]
export const sideDock = (edge: DockEdge) => edge === 'left' || edge === 'right'
export const dockDirection = (edge: DockEdge) => edge === 'left' || edge === 'top' ? 1 : -1

export function dockLimits(available: number, horizontal: boolean) {
  const min = Math.min(horizontal ? 190 : 130, available * .42)
  return { min, max: Math.max(min, available - Math.min(horizontal ? 260 : 295, available * .54)) }
}

export function resizeFloating(rect: Rectangle, area: Rectangle, edge: ResizeEdge, delta: Position, minimum: Size): Rectangle {
  let { x, y, width, height } = rect
  if (edge.includes('w')) {
    x = clamp(x + delta.x, area.x, rect.x + rect.width - minimum.width)
    width += rect.x - x
  }
  if (edge.includes('e')) width = clamp(width + delta.x, minimum.width, area.x + area.width - x)
  if (edge.includes('n')) {
    y = clamp(y + delta.y, area.y, rect.y + rect.height - minimum.height)
    height += rect.y - y
  }
  if (edge.includes('s')) height = clamp(height + delta.y, minimum.height, area.y + area.height - y)
  return { x, y, width, height }
}

export function dockTarget(point: Position, area: Rectangle, previous?: DockEdge, edges: readonly DockEdge[] = dockEdges): DockEdge | undefined {
  const x = (point.x - area.x) / area.width
  const y = (point.y - area.y) / area.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return
  const distances = { top: y, right: 1 - x, bottom: 1 - y, left: x }
  const nearest = edges.reduce((best, edge) => distances[edge] < distances[best] ? edge : best)
  if (distances[nearest] > .31) return
  return previous && edges.includes(previous) && distances[previous] - distances[nearest] < .04 ? previous : nearest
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

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, value))
const unit = (value: number) => clamp(value, 0, 1)
