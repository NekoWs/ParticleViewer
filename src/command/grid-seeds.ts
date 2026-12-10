import type { Vec3 } from './input.ts'

type Grid = { from: Vec3; step: number; cells: Vec3 }
type AxisCoordinates = (index: number) => number

const MAX_CACHED_AXIS_CELLS = 16_384
const coordinates = new WeakMap<Grid, [AxisCoordinates, AxisCoordinates, AxisCoordinates]>()

function axisCoordinates(from: number, step: number, cells: number): AxisCoordinates {
  const coordinate = (index: number) => from + index * step
  // A long, thin grid can have billions of cells. Keep those axes indexed by formula.
  if (cells > MAX_CACHED_AXIS_CELLS) return coordinate
  const values = Float64Array.from({ length: cells }, (_, index) => coordinate(index))
  return index => values[index]
}

export function gridSeedPositions(grid: Grid, order: 'xyz' | 'zyx'): (index: number) => Vec3 {
  let axes = coordinates.get(grid)
  if (!axes) {
    const { from, step, cells } = grid
    axes = [
      axisCoordinates(from[0], step, cells[0]),
      axisCoordinates(from[1], step, cells[1]),
      axisCoordinates(from[2], step, cells[2]),
    ]
    coordinates.set(grid, axes)
  }
  const [x, y, z] = axes
  const [width, height, depth] = grid.cells
  if (order === 'xyz') return index => {
    const row = Math.floor(index / width)
    return [x(index % width), y(row % height), z(Math.floor(row / height))]
  }
  const slab = height * depth
  return index => [x(Math.floor(index / slab)), y(Math.floor(index / depth) % height), z(index % depth)]
}
