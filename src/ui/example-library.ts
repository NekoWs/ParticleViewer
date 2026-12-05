import { Box3, Euler, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three'
import { hidesTrailHead, mixColor, type RGBA } from '../command/appearance.ts'
import type { Vec3 } from '../command/input.ts'
import { parseCommand } from '../command/parse.ts'
import { createPreview } from '../preview/create-preview.ts'
import type { Frame, Point, Preview } from '../preview/model.ts'
import { particleDimensions } from '../preview/sprites.ts'
import { trailPath, trailSegments } from '../preview/trails.ts'
import { examples, type ExampleId } from './examples.ts'
import { popupSpace } from './visual-viewport.ts'
import { touchActivation } from './touch.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

const byId = new Map(examples.map(example => [example.id, example]))

export function exampleLibrary(control: HTMLElement, sheet: HTMLDialogElement, compact: MediaQueryList,
  choose: (id: ExampleId, touch: boolean) => void) {
  const trigger = control.querySelector<HTMLButtonElement>('#examples')!
  const panel = control.querySelector<HTMLElement>('#examples-panel')!
  const header = control.closest<HTMLElement>('.editor-heading')!
  const workspace = control.closest<HTMLElement>('.workspace')!
  const scroll = panel.querySelector<HTMLElement>('.example-scroll')!
  const tabBar = panel.querySelector<HTMLElement>('.example-tabs')!
  const tabs = [...tabBar.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const panes = [...scroll.querySelectorAll<HTMLElement>('[role=tabpanel]')]
  const tabsCards = panes.map(pane => [...pane.querySelectorAll<HTMLButtonElement>('[data-example]')])
  const cards = tabsCards.flat()
  const thumbnails = new Map<ExampleId, Thumbnail>()
  let active = 0
  let open = false
  let pinned = false
  let hide = 0
  let frame = 0
  let playing: HTMLButtonElement | undefined

  function updateTabFades() {
    const { scrollLeft, scrollWidth, clientWidth } = tabBar
    tabBar.dataset.scrollStart = String(scrollLeft > 1)
    tabBar.dataset.scrollEnd = String(clientWidth > 0 && scrollWidth - clientWidth - scrollLeft > 1)
  }

  function revealActiveTab() {
    tabs[active].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    updateTabFades()
  }

  tabBar.addEventListener('scroll', updateTabFades, { passive: true })
  const tabSize = new ResizeObserver(updateTabFades)
  for (const element of [tabBar, ...tabs]) tabSize.observe(element)

  const cardId = (card: HTMLButtonElement) => card.dataset.example as ExampleId
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!open || !entry.isIntersecting) continue
      observer.unobserve(entry.target)
      renderPoster(entry.target as HTMLButtonElement)
    }
  }, { root: scroll, rootMargin: '48px 0px' })

  function positionPanel() {
    if (compact.matches) return
    const { above, below } = popupSpace(header)
    const roomAbove = Math.min(above, header.getBoundingClientRect().top - workspace.getBoundingClientRect().top - 12)
    const upward = below < 300 && roomAbove > below
    panel.dataset.above = String(upward)
    panel.style.setProperty('--examples-space', Math.max(0, upward ? roomAbove : below) + 'px')
  }

  function show(visible: boolean, immediate = false) {
    clearTimeout(hide)
    if (visible === open) return
    open = visible
    trigger.setAttribute('aria-expanded', String(visible))
    panel.inert = !visible
    if (visible) {
      if (compact.matches) openDialog(sheet)
      else positionPanel()
      revealActiveTab()
      observeCards()
    } else {
      pinned = false
      observer.disconnect()
      restore()
      if (sheet.open) return closeDialog(sheet, immediate)
    }
  }

  function observeCards() {
    observer.disconnect()
    for (const card of tabsCards[active]) if (!thumbnails.has(cardId(card))) observer.observe(card)
  }

  function renderPoster(card: HTMLButtonElement) {
    const id = cardId(card)
    const cached = thumbnails.get(id)
    if (cached) return cached
    const { command, poster } = byId.get(id)!
    const parsed = parseCommand(command).command
    if (!parsed) return
    const thumbnail = new Thumbnail(card.querySelector('canvas')!, createPreview(parsed), poster)
    thumbnails.set(id, thumbnail)
    thumbnail.poster()
    return thumbnail
  }

  function selectTab(index: number, focus = false) {
    if (index !== active) {
      restore()
      active = index
      for (const [i, tab] of tabs.entries()) {
        tab.setAttribute('aria-selected', String(i === active))
        tab.tabIndex = i === active ? 0 : -1
        panes[i].hidden = i !== active
      }
      scroll.scrollTop = 0
      observeCards()
    }
    if (focus) tabs[index].focus({ preventScroll: true })
    revealActiveTab()
  }

  function animate(card: HTMLButtonElement) {
    if (playing === card) return
    restore()
    const thumbnail = renderPoster(card)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!thumbnail) return
    playing = card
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

  function restore() {
    cancelAnimationFrame(frame)
    if (playing) thumbnails.get(cardId(playing))?.poster()
    playing = undefined
  }

  function close(restoreFocus = false) {
    const closed = show(false)
    if (restoreFocus) {
      const focus = () => { if (!open) trigger.focus({ preventScroll: true }) }
      if (closed) void closed.then(focus)
      else focus()
    }
    return closed
  }

  function adapt() {
    if (open) show(false, true)
    else if (sheet.open) void closeDialog(sheet, true)
    if (compact.matches) {
      trigger.setAttribute('aria-haspopup', 'dialog')
      trigger.setAttribute('aria-controls', sheet.id)
      sheet.append(panel)
    } else {
      trigger.removeAttribute('aria-haspopup')
      trigger.setAttribute('aria-controls', panel.id)
      control.append(panel)
    }
  }

  sheet.querySelector('#examples-close')!.addEventListener('click', () => close(true))
  sheet.addEventListener('click', event => { if (event.target === sheet) close(true) })
  sheet.addEventListener('cancel', event => { event.preventDefault(); close(true) })
  compact.addEventListener('change', adapt)
  adapt()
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
    tabsCards[active][0]?.focus()
  })
  control.addEventListener('pointerenter', event => {
    if (!compact.matches && event.pointerType === 'mouse') show(true)
  })
  control.addEventListener('pointerleave', event => {
    if (!compact.matches && event.pointerType === 'mouse' && !pinned) hide = window.setTimeout(() => {
      if (!panel.contains(document.activeElement)) close()
    }, 150)
  })
  control.addEventListener('focusout', event => {
    if (!compact.matches && event.relatedTarget && !control.contains(event.relatedTarget as Node) && !control.matches(':hover')) close()
  })
  control.addEventListener('keydown', event => {
    if (open && event.key === 'Escape') { event.preventDefault(); close(true) }
  })
  document.addEventListener('pointerdown', event => {
    if (!compact.matches && open && !control.contains(event.target as Node)) close()
  })
  window.addEventListener('resize', () => { if (open) positionPanel() })
  window.visualViewport?.addEventListener('resize', () => { if (open) positionPanel() })
  tabBar.addEventListener('wheel', event => {
    const mode = event.deltaMode
    if (!event.cancelable || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
    const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16 : mode === WheelEvent.DOM_DELTA_PAGE ? tabBar.clientWidth : 1
    const before = tabBar.scrollLeft
    tabBar.scrollLeft += event.deltaY * unit
    if (tabBar.scrollLeft !== before) event.preventDefault()
  }, { passive: false })
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(i))
    tab.addEventListener('keydown', event => {
      let next = i
      if (event.key === 'ArrowRight') next = (i + 1) % tabs.length
      else if (event.key === 'ArrowLeft') next = (i + tabs.length - 1) % tabs.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = tabs.length - 1
      else return
      event.preventDefault()
      selectTab(next, true)
    })
  }
  for (const card of cards) {
    card.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') animate(card) })
    card.addEventListener('pointerleave', () => { if (playing === card && document.activeElement !== card) restore() })
    card.addEventListener('focus', () => animate(card))
    card.addEventListener('blur', () => { if (playing === card && !card.matches(':hover')) restore() })
    card.addEventListener('click', event => {
      const touch = touchActivation(event)
      const closed = close(touch || compact.matches)
      const load = () => choose(cardId(card), touch)
      if (closed) void closed.then(load)
      else load()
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
    const bounds = new Box3()
    for (const point of stage.points) bounds.expandByPoint(this.vector.fromArray(point.position))
    for (const path of previewPaths(stage)) {
      for (const position of path.vertices) bounds.expandByPoint(this.vector.fromArray(position))
    }
    const { center, radius } = bounds.getBoundingSphere(new Sphere())
    this.radius = Math.max(.5, radius)
    if (model.camera) {
      this.camera.fov = model.camera.fov
      this.camera.updateProjectionMatrix()
      this.camera.position.fromArray(model.camera.position)
      this.camera.lookAt(this.vector.fromArray(model.camera.target))
    } else {
      const direction = new Vector3(.46, .48, 1).normalize()
      this.camera.position.copy(center).addScaledVector(direction, this.radius * 3.8)
      this.camera.lookAt(center)
    }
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
    const frame = this.model.frame(tick)
    for (const path of previewPaths(frame, this.camera.position)) {
      if (path.opacity <= .025) continue
      ctx.beginPath()
      for (const [i, position] of path.vertices.entries()) {
        const { x, y } = this.vector.fromArray(position).applyMatrix4(this.projection)
        const px = (x * .5 + .5) * width, py = (.5 - y * .5) * height
        if (i) ctx.lineTo(px, py)
        else ctx.moveTo(px, py)
      }
      if (path.surface) {
        ctx.closePath()
        ctx.fillStyle = paint(path.color, path.opacity * .64)
        ctx.fill()
      } else {
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(.8, Math.min(5, height * path.width / (this.radius * 3.6)))
        ctx.strokeStyle = paint(path.color, path.opacity)
        ctx.stroke()
      }
    }
    for (const point of frame.points) {
      const [r, g, b, a] = point.color
      if (a <= .025 || point.scale <= 0 || hidesTrailHead(point.look) || elongated(point)) continue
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

type Path = { vertices: Vec3[]; color: RGBA; opacity: number; width: number; surface?: boolean }

function* previewPaths(frame: Frame, camera?: Vector3): Iterable<Path> {
  for (const segment of frame.segments) {
    const { from, to } = segment
    const vertices = [from.position, to.position]
    if ('edge' in segment) vertices.push(segment.edge[1].position, segment.edge[0].position)
    yield { vertices, color: from.color, opacity: from.color[3], width: from.look.size?.[0] ?? .12, surface: 'edge' in segment }
  }
  let remaining = 512
  for (const trail of frame.trails ?? []) {
    const { point } = trail
    const { look } = point
    if (camera && remaining > 0 && (look.trail_profile || look.trail_twist)) {
      const segments = trailSegments(trail, particleDimensions(point, 1)[1] / 2, camera, remaining)
      remaining -= segments.length
      for (const segment of segments) if ('edge' in segment) {
        const color = mixColor(segment.from.color, segment.to.color, .5)
        yield { vertices: [segment.from.position, segment.to.position, segment.edge[1].position, segment.edge[0].position],
          color, opacity: color[3], width: 0, surface: true }
      }
    } else {
      const color = look.trail_color?.[1] ?? point.color
      yield { vertices: trailPath(trail), color, opacity: color[3] * trail.opacity * .58, width: look.trail_width?.[1] ?? .08 }
    }
  }
  for (const point of frame.points) {
    if (hidesTrailHead(point.look) || !elongated(point) || point.scale <= 0) continue
    const [width, height] = particleDimensions(point, 1)
    const [pitch, yaw, roll] = point.look.spin!
    const angle = Math.PI / 180
    const facing = new Euler((point.pitch ?? pitch) * angle, (point.yaw ?? yaw) * angle, roll * angle,
      point.look.spin_space === 'world' ? 'ZYX' : 'XYZ')
    const offset = new Vector3(width / 2, 0, 0).applyEuler(facing)
    const center = new Vector3(...point.position)
    yield { vertices: [center.clone().sub(offset).toArray(), center.add(offset).toArray()],
      color: point.color, opacity: point.color[3], width: height }
  }
}

function elongated({ look }: Point) {
  return look.billboard === false && look.spin && look.size && look.size[0] > look.size[1] * 4
}

function paint([r, g, b]: RGBA, opacity: number) {
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${opacity})`
}
