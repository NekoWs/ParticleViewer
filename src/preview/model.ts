import type { Look, RGBA } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import type { RouteHint } from '../command/particle-routes.ts'
import type { MessageArgs } from '../command/input.ts'
import type { CameraShot } from '../command/local.ts'
import type { QueryStorageCompound } from './query-storage.ts'
import type { ParticleDiagnostics } from './particle-output.ts'

export type Point = {
  position: Vec3; color: RGBA; look: Look; scale: number; velocity?: Vec3
  yaw?: number; pitch?: number; age?: number; life?: number
  morphSize?: number
  uvGridIndex?: number
}
export type Segment = { from: Point; to: Point } & (
  | { edge: [Point, Point]; range: [number, number]; across?: [number, number] }
  | { before?: Vec3; after?: Vec3 }
)
export type Trail = { point: Point; history: Vec3[]; partial: number; opacity: number }
/** Local xyz, linear source RGBA and scale, packed in groups of eight. */
export type DensePoints = { values: Float32Array; count: number; look: Look; age: number; life: number; origin: Vec3 }
export type Frame = {
  points: Point[]; segments: Segment[]; trails?: Trail[]; count: number; nonFinite?: ParticleDiagnostics
  densePoints?: DensePoints[]; regularPoints?: Point[]
}
export interface Preview {
  duration: number
  anchor: Vec3
  bounds: Vec3[]
  warnings: string[]
  routeHints?: RouteHint[]
  textures?: string[]
  notes?: { key: string; args: MessageArgs }[]
  queryStorage?: ReadonlyMap<string, QueryStorageCompound>
  camera?: CameraShot
  reloadTextures?: boolean
  /** Advance the simulation up to the requested frame within a cooperative time budget. */
  prepareFrame?(tick: number, deadline: number): boolean
  frame(tick: number): Frame
}

export const TICKS_PER_SECOND = 20
export const MIN_PARTICLE_ALPHA = .001
export const EMPTY_FRAME: Frame = { points: [], segments: [], count: 0 }
export const WHITE: RGBA = [1, 1, 1, 1]
