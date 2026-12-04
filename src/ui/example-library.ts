import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { parseCommand } from '../command/parse.ts'
import { createPreview } from '../preview/create-preview.ts'
import type { Preview } from '../preview/model.ts'
import { examples, type ExampleId } from './examples.ts'

const posterTicks: Record<ExampleId, number> = { nebula: 30, helix: 117, sphere: 36, fountain: 58, morph: 57, expression: 29 }

export function exampleLibrary(control: HTMLElement, choose: (id: ExampleId) => void) {
  const trigger = control.querySelector<HTMLButtonElement>('#examples')!
  const panel = control.querySelector<HTMLElement>('#examples-panel')!
  const cards = [...panel.querySelectorAll<HTMLButtonElement>('[data-example]')]
  const thumbnails = new Map<ExampleId, Thumbnail>()
  let open = false
  let pinned = false
  let hide = 0
  let frame = 0

  function show(visible: boolean) {
    clearTimeout(hide)
    if (visible === open) return
    open = visible
    trigger.setAttribute('aria-expanded', String(visible))
    panel.inert = !visible
    if (visible) renderPosters()
    else {
      pinned = false
      cancelAnimationFrame(frame)
    }
  }

  function renderPosters() {
    for (const [index, card] of cards.entries()) {
      const { id, command } = examples[index]
      if (thumbnails.has(id)) continue
      const parsed = parseCommand(command).command
      const canvas = card.querySelector('canvas')!
      if (parsed) {
        const thumbnail = new Thumbnail(canvas, createPreview(parsed), posterTicks[id])
        thumbnails.set(id, thumbnail)
        thumbnail.poster()
      }
    }
  }

  function animate(card: HTMLButtonElement) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const thumbnail = thumbnails.get(card.dataset.example as ExampleId)
    if (!thumbnail) return
    cancelAnimationFrame(frame)
    let previous = -1
    const start = performance.now()
    const playback = (time: number) => {
      if (!open) return
      const tick = Math.floor((time - start) / 50)
      if (tick !== previous) thumbnail.play(tick)
      previous = tick
      frame = requestAnimationFrame(playback)
    }
    frame = requestAnimationFrame(playback)
  }

  function restore(card: HTMLButtonElement) {
    cancelAnimationFrame(frame)
    thumbnails.get(card.dataset.example as ExampleId)?.poster()
  }

  function close(restoreFocus = false) {
    show(false)
    if (restoreFocus) trigger.focus()
  }

  trigger.addEventListener('click', () => {
    if (pinned) { close(true); return }
    pinned = true
    show(true)
  })
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return
    event.preventDefault()
    pinned = true
    show(true)
    cards[0]?.focus()
  })
  control.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') show(true)
  })
  control.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !pinned) hide = window.setTimeout(() => {
      if (!panel.contains(document.activeElement)) close()
    }, 150)
  })
  control.addEventListener('focusout', event => {
    if (event.relatedTarget && !control.contains(event.relatedTarget as Node) && !control.matches(':hover')) close()
  })
  control.addEventListener('keydown', event => {
    if (open && event.key === 'Escape') { event.preventDefault(); close(true) }
  })
  document.addEventListener('pointerdown', event => {
    if (open && !control.contains(event.target as Node)) close()
  })
  for (const card of cards) {
    card.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') animate(card) })
    card.addEventListener('pointerleave', () => { if (document.activeElement !== card) restore(card) })
    card.addEventListener('focus', () => animate(card))
    card.addEventListener('blur', () => { if (!card.matches(':hover')) restore(card) })
    card.addEventListener('click', () => {
      close()
      choose(card.dataset.example as ExampleId)
    })
  }
  return { select(id?: ExampleId) {
    for (const card of cards) card.setAttribute('aria-pressed', String(card.dataset.example === id))
  } }
}

class Thumbnail {
  private context: CanvasRenderingContext2D | null
  private camera = new PerspectiveCamera(38, 300 / 168, .01, 1000)
  private projection = new Matrix4()
  private vector = new Vector3()
  private radius: number

  constructor(canvas: HTMLCanvasElement, private model: Preview, private tick: number) {
    this.context = canvas.getContext('2d')
    const stage = model.frame(tick)
    const points = stage.points.map(point => new Vector3(...point.position))
    const center = new Vector3()
    for (const point of points) center.add(point)
    center.divideScalar(points.length || 1)
    this.radius = Math.max(.5, ...points.map(point => point.distanceTo(center)))
    const direction = new Vector3(.46, .48, 1).normalize()
    this.camera.position.copy(center).addScaledVector(direction, this.radius * 3.8)
    this.camera.lookAt(center)
    this.camera.updateMatrixWorld()
    this.projection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
  }

  poster() { this.draw(this.tick) }

  play(tick: number) {
    const start = Math.max(0, this.tick - 15)
    const length = Math.max(1, Math.min(this.model.duration - start, 78))
    this.draw(start + tick % length)
  }

  private draw(tick: number) {
    const ctx = this.context
    if (!ctx) return
    const { width, height } = ctx.canvas
    ctx.clearRect(0, 0, width, height)
    for (const point of this.model.frame(tick).points) {
      const [r, g, b, a] = point.color
      if (a <= .025 || point.scale <= 0) continue
      const { x, y, z } = this.vector.fromArray(point.position).applyMatrix4(this.projection)
      if (z > 1 || z < -1 || Math.abs(x) > 1.04 || Math.abs(y) > 1.04) continue
      const color = [r, g, b].map(channel => Math.round(channel * 255)).join(',')
      const radius = Math.max(.95, Math.min(4.2, (point.look.size?.[0] ?? .14) * point.scale * height / (this.radius * 3.6)))
      const cx = (x * .5 + .5) * width, cy = (.5 - y * .5) * height
      ctx.fillStyle = 'rgba(' + color + ',' + a * .17 + ')'
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 1.95, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(' + color + ',' + a + ')'
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}
