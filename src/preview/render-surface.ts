import { WebGLRenderer, type PerspectiveCamera, type Vector3 } from 'three'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import type { Frame } from './model.ts'
import { CanvasSceneRenderer } from './canvas-scene.ts'
import { SceneRenderer } from './scene-renderer.ts'

export type SceneCanvas = HTMLCanvasElement | OffscreenCanvas
export type SceneSize = { width: number; height: number }
export type SceneBackground = 'gradient' | 'black'
export type SceneGrid = { position: Vector3; scale: number; visible: boolean; opacity: number }

export interface PreviewRenderer {
  resize(width: number, height: number, ratio?: number): void
  draw(frame: Frame, camera: PerspectiveCamera, target: Vector3, grid?: SceneGrid, halfResolutionBloom?: boolean): void
  supportsCaptureSize(size: SceneSize): boolean
  dispose(): void
}

type RenderOptions = { cpu?: boolean; batchSize?: number; depthWriteCutouts?: boolean; oit?: boolean; background?: SceneBackground }

export function renderSurface<C extends SceneCanvas>(createCanvas: () => C, assets: ParticleAssets, options: RenderOptions = {}) {
  let canvas = createCanvas()
  if (!options.cpu) {
    const attributes = { antialias: true, alpha: true, premultipliedAlpha: true }
    let context: WebGL2RenderingContext | null = null
    let renderer: WebGLRenderer | undefined
    try {
      // Software implementations of WebGL are also eligible.
      context = canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null
      if (context && !context.isContextLost()) {
        renderer = new WebGLRenderer({ canvas, context, ...attributes })
        const scene: PreviewRenderer = new SceneRenderer(renderer, assets, options.batchSize, options.depthWriteCutouts, options.oit, options.background)
        return { canvas, scene, mode: 'webgl' } as const
      }
    } catch {
      // Acquiring WebGL can succeed before the renderer itself fails to initialize.
      renderer?.dispose()
      context?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    if (context) canvas = createCanvas()
  }
  const scene: PreviewRenderer = new CanvasSceneRenderer(canvas, assets, options.background)
  return { canvas, scene, mode: 'cpu' } as const
}
