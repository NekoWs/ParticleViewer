import { Euler, Matrix3, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import type { ParticleAssets, TextureSample } from '../assets/particle-assets.ts'
import { clamp01, hidesTrailHead, mix, mixColor, previewEmission, type Look } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import { CanvasBloom } from './canvas-bloom.ts'
import { CanvasRibbons, type RibbonCorners } from './canvas-ribbon.ts'
import { CanvasSprites, tintColor, type CanvasContext, type SpriteImage } from './canvas-sprites.ts'
import { MIN_PARTICLE_ALPHA, type Frame, type Point, type Segment } from './model.ts'
import type { PreviewRenderer, SceneBackground, SceneCanvas, SceneGrid, SceneSize } from './render-surface.ts'
import { RibbonMiter } from './ribbon-miter.ts'
import { particleDimensions } from './sprites.ts'
import { trailSegments } from './trails.ts'

type Pixel = { x: number; y: number }
type Projected = Pixel & { depth: number }
type Sprite = Projected & { point: Point; texture: TextureSample; width: number; height: number; shade: number }
type Strand = { depth: number; segment: Segment; texture: TextureSample } & (
  { corners: [Pixel, Pixel, Pixel, Pixel]; mitered?: false } | { corners: RibbonCorners; mitered: true }
)
type ProjectedItem = Sprite | Strand
type Appearance = { age: number; life: number; texture: TextureSample }

const center = (a: Pixel, b: Pixel): Pixel => ({ x: (a.x + b.x) * .5, y: (a.y + b.y) * .5 })
const startingLook = (item: ProjectedItem) => 'point' in item ? item.point.look : item.segment.from.look
const emission = (point: Point) => previewEmission(point.look)
const gain = (point: Point, exposure: number) => exposure ? emission(point) / exposure : point.look.glow ? 1 : .92
const rotateZ = new Vector3(0, 0, 1)
const degrees = Math.PI / 180

export class CanvasSceneRenderer implements PreviewRenderer {
  private context: CanvasContext
  private bloom?: CanvasBloom
  private ribbons?: CanvasRibbons
  private miter?: RibbonMiter
  private readonly sprites = new CanvasSprites()
  private readonly appearances = new Map<Look, Appearance>()
  private readonly white: TextureSample['image']
  private readonly space = new Matrix3()
  private readonly vector = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly euler = new Euler()
  private width = 1
  private height = 1
  private ratio = 1
  private background?: CanvasGradient | string

  constructor(private readonly canvas: SceneCanvas, private readonly assets: ParticleAssets,
    private readonly backgroundMode: SceneBackground = 'gradient') {
    const context = canvas.getContext('2d', { alpha: false }) as CanvasContext | null
    if (!context) throw new Error('Canvas 2D is unavailable')
    this.context = context
    this.white = assets.sample(undefined, undefined, 0, -1).image
  }

  resize(width: number, height: number, ratio = 1) {
    width = Math.max(1, Math.floor(width * ratio))
    height = Math.max(1, Math.floor(height * ratio))
    this.ratio = ratio
    if (this.background && width === this.width && height === this.height) return
    this.canvas.width = this.width = width
    this.canvas.height = this.height = height
    if (this.backgroundMode === 'black') {
      this.background = '#000'
      return
    }
    const gradient = this.context.createRadialGradient(.52, .46, 0, .52, .46, .73)
    gradient.addColorStop(0, '#232337')
    gradient.addColorStop(.44, '#191d2b')
    gradient.addColorStop(.77, '#11141e')
    gradient.addColorStop(1, '#0f121a')
    this.background = gradient
  }

  supportsCaptureSize({ width, height }: SceneSize) {
    // Stay within Canvas 2D's lowest common dimensions, including on mobile.
    return Math.max(width, height) <= 4096
  }

  dispose() {
    this.canvas.width = this.canvas.height = 1
    this.bloom = undefined
    this.ribbons = undefined
  }

  draw(frame: Frame, camera: PerspectiveCamera, target: Vector3, grid?: SceneGrid) {
    if (!this.background) return
    const { context, width, height } = this
    context.globalCompositeOperation = 'source-over'
    context.globalAlpha = 1
    context.fillStyle = this.background
    context.setTransform(width, 0, 0, height, 0, 0)
    context.fillRect(0, 0, 1, 1)
    context.resetTransform()

    camera.updateMatrixWorld()
    this.space.setFromMatrix4(camera.matrixWorldInverse)
    const lens = height * camera.projectionMatrix.elements[5] / 2
    if (grid?.visible) this.drawGrid(camera, target, grid, lens)

    this.appearances.clear()
    const items: ProjectedItem[] = []
    for (const point of frame.points) {
      const sprite = this.projectSprite(point, camera, lens)
      if (sprite) items.push(sprite)
    }
    for (const segment of frame.segments) {
      const strand = this.projectStrand(segment, this.texture(segment.from), camera, lens)
      if (strand) items.push(strand)
    }
    for (const trail of frame.trails ?? []) {
      if (trail.point.look.light_only) continue
      const texture = this.texture(trail.point)
      const halfHeight = particleDimensions(trail.point, texture.sizeFactor)[1] * .5
      for (const segment of trailSegments(trail, halfHeight, camera.position, Infinity)) {
        const strand = this.projectStrand(segment, texture, camera, lens)
        if (strand) items.push(strand)
      }
    }
    items.sort((a, b) =>
      Number(Boolean(startingLook(a).through_blocks)) - Number(Boolean(startingLook(b).through_blocks)) || b.depth - a.depth)

    let exposure = 0
    for (const item of items) {
      this.paint(item, 0)
      exposure = Math.max(exposure, itemEmission(item))
    }
    if (exposure > 0) {
      this.bloom ??= new CanvasBloom()
      exposure = Math.max(1, exposure)
      this.context = this.bloom.begin(width, height)
      try {
        for (const item of items) {
          if (!startingLook(item).additive || itemEmission(item) > 0) this.paint(item, exposure)
        }
      } finally {
        this.context = context
      }
      this.bloom.composite(context, exposure)
    }
    this.appearances.clear()
  }

  private paint(item: ProjectedItem, exposure: number) {
    this.context.globalCompositeOperation = startingLook(item).additive ? 'lighter' : 'source-over'
    if ('point' in item) this.drawSprite(item, exposure)
    else this.drawStrand(item, exposure)
  }

  private texture({ look, age = 0, life = -1 }: Point) {
    const cached = this.appearances.get(look)
    if (cached?.age === age && cached.life === life) return cached.texture
    const texture = this.assets.sample(look.texture, look.style, age, life, look.uv)
    this.appearances.set(look, { age, life, texture })
    return texture
  }

  private screen(x: number, y: number, depth: number, lens: number): Projected {
    return { x: this.width * .5 + x * lens / depth, y: this.height * .5 - y * lens / depth, depth }
  }

  private project(position: Vec3, camera: PerspectiveCamera, lens: number) {
    const view = this.vector.fromArray(position).applyMatrix4(camera.matrixWorldInverse)
    const depth = -view.z
    if (!(depth >= camera.near && depth <= camera.far)) return
    const screen = this.screen(view.x, view.y, depth, lens)
    if (Number.isFinite(screen.x) && Number.isFinite(screen.y)) return screen
  }

  private projectSprite(point: Point, camera: PerspectiveCamera, lens: number): Sprite | undefined {
    const { look, color, scale } = point
    if (look.light_only || hidesTrailHead(look) || (point.morphSize ?? scale) <= 0 || !(color[3] > 0)) return
    const screen = this.project(point.position, camera, lens)
    if (!screen) return
    const texture = this.texture(point)
    const [width, height] = particleDimensions(point, texture.sizeFactor)
    const factor = lens / screen.depth
    const radius = Math.hypot(width, height) * .5 * factor
    if (!Number.isFinite(radius) || radius <= 0 || screen.x + radius < 0 || screen.x - radius > this.width ||
      screen.y + radius < 0 || screen.y - radius > this.height) return
    // Model proxies represent the near surface for compositing a core inside the model.
    const cube = look.model === 'particledrawing:builtin/cube'
    const octahedron = look.model === 'particledrawing:builtin/octahedron'
    const nearFace = cube ? height / (2 * Math.sqrt(3)) : octahedron ? height * .5 : 0
    const size = cube ? factor / Math.sqrt(3) : factor
    const shade = cube || octahedron ? this.modelShade(point, cube, camera) : 1
    return { ...screen, depth: Math.max(camera.near, screen.depth - nearFace),
      point, texture, width: width * size, height: height * size, shade }
  }

  private modelShade(point: Point, cube: boolean, camera: PerspectiveCamera) {
    const [pitch, yaw, roll] = point.look.spin ?? [0, 0, 0]
    const rotation = this.rotation.setFromEuler(this.euler.set((point.pitch ?? pitch) * degrees, (point.yaw ?? yaw) * degrees,
      roll * degrees, point.look.spin_space === 'world' ? 'ZYX' : 'XYZ'))
    const view = camera.matrixWorldInverse.elements
    const normal = this.vector.set(view[2], view[6], view[10]).applyQuaternion(rotation.invert())
    const { x, y, z } = normal
    if (!cube) normal.set(x < 0 ? -1 : 1, y < 0 ? -1 : 1, z < 0 ? -1 : 1).normalize()
    else if (Math.abs(x) >= Math.max(Math.abs(y), Math.abs(z))) normal.set(Math.sign(x), 0, 0)
    else if (Math.abs(y) >= Math.abs(z)) normal.set(0, Math.sign(y), 0)
    else normal.set(0, 0, Math.sign(z))
    normal.applyQuaternion(rotation.invert())
    return Math.max(.32, Math.min(1, .70 + .28 * normal.y + .10 * normal.x))
  }

  private drawSprite({ x, y, width, height, point, texture, shade }: Sprite, exposure: number) {
    const { look, color, velocity } = point
    const alpha = clamp01(color[3])
    if (alpha <= MIN_PARTICLE_ALPHA) return
    const { context } = this
    const light = gain(point, exposure) * shade
    context.globalAlpha = alpha
    const cube = look.model === 'particledrawing:builtin/cube'
    const diamond = look.model === 'particledrawing:builtin/octahedron'
    const modelProxy = cube || diamond
    const billboard = modelProxy || look.billboard !== false && point.yaw === undefined && point.pitch === undefined
    const aligned = velocity && look.align_velocity !== false && (look.align_velocity || (look.stretch ?? 0) > 0) &&
      Math.hypot(...velocity) > 1e-5
    const [pitch, yaw, roll] = look.spin ?? [0, 0, 0]
    if (billboard && !aligned && !diamond && !(modelProxy && roll)) {
      this.paintSprite(texture, color, light, x - width * .5, y - height * .5, width, height)
      return
    }

    if (aligned) {
      const direction = this.vector.fromArray(velocity)
      if (billboard) direction.applyMatrix3(this.space)
      this.rotation.setFromAxisAngle(rotateZ, Math.atan2(direction.y, direction.x))
    } else if (modelProxy) {
      this.rotation.setFromAxisAngle(rotateZ, roll * degrees)
    } else {
      this.rotation.setFromEuler(this.euler.set((point.pitch ?? pitch) * degrees, (point.yaw ?? yaw) * degrees,
        roll * degrees, look.spin_space === 'world' ? 'ZYX' : 'XYZ'))
    }
    const basis = (x: number, y: number) => {
      const vector = this.vector.set(x, y, 0).applyQuaternion(this.rotation)
      if (!billboard) vector.applyMatrix3(this.space)
      return [vector.x, -vector.y] as const
    }
    const [xx, xy] = basis(width, 0)
    const [yx, yy] = basis(0, -height)
    context.setTransform(xx, xy, yx, yy, x, y)
    if (diamond) {
      context.save()
      context.beginPath()
      context.moveTo(0, -.5)
      context.lineTo(.5, 0)
      context.lineTo(0, .5)
      context.lineTo(-.5, 0)
      context.closePath()
      context.clip()
    }
    this.paintSprite(texture, color, light, -.5, -.5, 1, 1)
    if (diamond) context.restore()
    context.resetTransform()
  }

  private paintSprite(texture: TextureSample, color: Point['color'], light: number,
    x: number, y: number, width: number, height: number) {
    const { context } = this
    if (texture.image === this.white) {
      context.fillStyle = tintColor(color, light)
      context.fillRect(x, y, width, height)
    } else {
      const sprite = this.sprites.sample(texture, color, light)
      context.imageSmoothingEnabled = sprite.smooth
      context.drawImage(sprite.source, sprite.x, sprite.y, sprite.width, sprite.height, x, y, width, height)
    }
  }

  private projectStrand(segment: Segment, texture: TextureSample, camera: PerspectiveCamera, lens: number): Strand | undefined {
    const { from, to } = segment
    if (from.look.light_only || !(from.color[3] > 0 || to.color[3] > 0 ||
      'edge' in segment && segment.edge.some(point => point.color[3] > 0))) return
    const start = this.project(from.position, camera, lens)
    const end = this.project(to.position, camera, lens)
    if (!start || !end) return
    const depth = (start.depth + end.depth) * .5
    if ('edge' in segment) {
      const edgeA = this.project(segment.edge[0].position, camera, lens)
      const edgeB = this.project(segment.edge[1].position, camera, lens)
      if (edgeA && edgeB) return { segment, texture, depth, corners: [start, edgeA, end, edgeB] }
      return
    }
    if (!from.look.additive) {
      if (from.color[3] <= MIN_PARTICLE_ALPHA || to.color[3] <= MIN_PARTICLE_ALPHA) return
      const dx = from.position[0] - to.position[0], dy = from.position[1] - to.position[1]
      const dz = from.position[2] - to.position[2]
      if (dx * dx + dy * dy + dz * dz < 1e-8) return
      const [a, b] = this.projectRibbonSection(from, segment.before, to.position, texture, camera, lens)
      const [c, d] = this.projectRibbonSection(to, from.position, segment.after, texture, camera, lens)
      if (a && b && c && d) return { segment, texture, depth, corners: [a, b, c, d], mitered: true }
      return
    }
    const dx = end.x - start.x, dy = end.y - start.y
    const length = Math.hypot(dx, dy)
    if (!(length > 0)) return
    const a = particleDimensions(from, texture.sizeFactor)[1] * lens / (2 * start.depth * length)
    const b = particleDimensions(to, texture.sizeFactor)[1] * lens / (2 * end.depth * length)
    return { segment, texture, depth, corners: [
      { x: start.x + dy * a, y: start.y - dx * a }, { x: start.x - dy * a, y: start.y + dx * a },
      { x: end.x + dy * b, y: end.y - dx * b }, { x: end.x - dy * b, y: end.y + dx * b },
    ] }
  }

  private projectRibbonSection(point: Point, before: Vec3 | undefined, after: Vec3 | undefined,
    texture: TextureSample, camera: PerspectiveCamera, lens: number) {
    this.miter ??= new RibbonMiter()
    const halfWidth = particleDimensions(point, texture.sizeFactor)[1] * .5
    const offset = this.miter.offset(point.position, before, after, camera.position, halfWidth)
    const [x, y, z] = point.position
    return [this.project([x + offset.x, y + offset.y, z + offset.z], camera, lens),
      this.project([x - offset.x, y - offset.y, z - offset.z], camera, lens)] as const
  }

  private drawStrand(item: Strand, exposure: number) {
    const { corners: [a, b, c, d], segment, texture } = item
    const { from, to } = segment
    const { context } = this
    const light = gain(from, exposure)
    if (item.mitered) {
      this.ribbons ??= new CanvasRibbons()
      this.ribbons.draw(context, item.corners, from, to, texture, texture.image === this.white,
        light, gain(to, exposure), exposure > 0)
      return
    }
    if (texture.image === this.white) {
      context.globalAlpha = 1
      const start = center(a, b), end = center(c, d)
      const gradient = context.createLinearGradient(start.x, start.y, end.x, end.y)
      gradient.addColorStop(0, tintColor(from.color, light, from.color[3]))
      gradient.addColorStop(1, tintColor(to.color, gain(to, exposure), to.color[3]))
      context.fillStyle = gradient
      context.beginPath()
      context.moveTo(a.x, a.y)
      context.lineTo(b.x, b.y)
      context.lineTo(d.x, d.y)
      context.lineTo(c.x, c.y)
      context.closePath()
      context.fill()
      return
    }

    const [u0, v0, u1, v1] = texture.uv
    let left: number, right: number, top = v0, bottom = v1
    if ('edge' in segment) {
      left = mix(u0, u1, segment.range[0])
      right = mix(u0, u1, segment.range[1])
      if (segment.across) {
        top = mix(v0, v1, segment.across[0])
        bottom = mix(v0, v1, segment.across[1])
      }
    } else {
      const midpoint = (u0 + u1) * .5
      const halfTexel = .5 / texture.image.width
      left = Math.max(u0, midpoint - halfTexel)
      right = Math.min(u1, midpoint + halfTexel)
    }
    if (left === right || top === bottom) return
    const sample = { ...texture, uv: [Math.min(left, right), top, Math.max(left, right), bottom] as TextureSample['uv'] }
    const tint = mixColor(from.color, to.color, .5)
    const sprite = this.sprites.sample(sample, tint, (light + gain(to, exposure)) / 2)
    context.globalAlpha = clamp01(tint[3])
    context.imageSmoothingEnabled = sprite.smooth
    if (left > right) this.paintQuad(sprite, d, b, c, a)
    else this.paintQuad(sprite, b, d, a, c)
  }

  private paintQuad(sprite: SpriteImage, a: Pixel, b: Pixel, c: Pixel, d: Pixel) {
    this.paintTriangle(sprite, a, b, c, false)
    this.paintTriangle(sprite, d, c, b, true)
  }

  private paintTriangle(sprite: SpriteImage, origin: Pixel, x: Pixel, y: Pixel, reverse: boolean) {
    const { context } = this
    context.save()
    context.setTransform(x.x - origin.x, x.y - origin.y, y.x - origin.x, y.y - origin.y, origin.x, origin.y)
    context.beginPath()
    context.moveTo(0, 0)
    context.lineTo(1, 0)
    context.lineTo(0, 1)
    context.closePath()
    context.clip()
    if (reverse) context.transform(-1, 0, 0, -1, 1, 1)
    context.drawImage(sprite.source, sprite.x, sprite.y, sprite.width, sprite.height, 0, 0, 1, 1)
    context.restore()
  }

  private drawGrid(camera: PerspectiveCamera, target: Vector3, grid: SceneGrid, lens: number) {
    const { context } = this
    const extent = grid.scale
    if (!Number.isFinite(extent) || extent <= 0) return
    const step = extent <= 75 ? 1 : 5 * 2 ** Math.max(0, Math.ceil(Math.log2(extent / 250)))
    const { x, y, z } = grid.position
    const stroke = (from: [number, number, number], to: [number, number, number], style: string) => {
      const a = new Vector3(...from).applyMatrix4(camera.matrixWorldInverse)
      const b = new Vector3(...to).applyMatrix4(camera.matrixWorldInverse)
      const near = -camera.near
      if (a.z > near && b.z > near) return
      if (a.z > near) a.lerp(b, (near - a.z) / (b.z - a.z))
      if (b.z > near) b.lerp(a, (near - b.z) / (a.z - b.z))
      const start = this.screen(a.x, a.y, -a.z, lens)
      const end = this.screen(b.x, b.y, -b.z, lens)
      context.strokeStyle = style
      context.beginPath()
      context.moveTo(start.x, start.y)
      context.lineTo(end.x, end.y)
      context.stroke()
    }
    const lines = (a: number, b: number, focus: number, alongX: boolean) => {
      const first = Math.ceil((a - extent) / step) * step
      const count = Math.floor((a + extent - first) / step) + 1
      // At large world coordinates, several grid offsets may round to one position.
      const limit = Math.min(count, Math.ceil(2 * (extent / step)) + 1)
      for (let i = 0; i < limit; i++) {
        const line = first + i * step
        if (i > 0 && line === first + (i - 1) * step) continue
        const distance = 1 - Math.abs(line - focus) / extent
        if (distance <= 0) continue
        context.globalAlpha = grid.opacity * distance * (line === 0 ? .55 : line % (5 * step) === 0 ? .38 : .24)
        const style = line === 0 ? alongX ? '#a24b59' : '#4a86c1' : '#737d9f'
        const span = extent * Math.sqrt(distance * (2 - distance))
        if (alongX) stroke([b - span, y, line], [b + span, y, line], style)
        else stroke([line, y, b - span], [line, y, b + span], style)
      }
    }
    context.lineWidth = this.ratio
    lines(z, x, target.z, true)
    lines(x, z, target.x, false)
    context.globalAlpha = 1
  }
}

function itemEmission(item: ProjectedItem) {
  if ('point' in item) return emission(item.point)
  const { segment } = item
  return Math.max(emission(segment.from), emission(segment.to),
    ...('edge' in segment ? segment.edge.map(emission) : []))
}
