import type { Look, RGBA } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'

export type Point = {
  position: Vec3; color: RGBA; look: Look; scale: number; velocity?: Vec3
  yaw?: number; pitch?: number; age?: number; life?: number
}
export type Segment = { from: Point; to: Point; width: number; taper?: boolean }
export type Frame = { points: Point[]; segments: Segment[]; count: number }
export interface Preview {
  duration: number
  anchor: Vec3
  bounds: Vec3[]
  warnings: string[]
  frame(tick: number): Frame
}

export const TICKS_PER_SECOND = 20
export const EMPTY_FRAME: Frame = { points: [], segments: [], count: 0 }
export const WHITE: RGBA = [1, 1, 1, 1]
