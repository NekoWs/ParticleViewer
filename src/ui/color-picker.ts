import { hexColor, hsvToRgba, pickerHex, rgbaToHsv, type HSVA } from '../command/color-edit.ts'
import type { RGBA } from '../command/colors.ts'
import { t } from '../i18n/locale.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'

type Mode = 'hsv' | 'rgb' | 'hex'
type Controls = { input: HTMLInputElement; read(color: HSVA, rgb: RGBA): number }
const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, n))

export function colorPicker(dialog: HTMLDialogElement) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const plane = get('color-plane'), point = get('color-point')
  const hue = get<HTMLInputElement>('color-hue'), alpha = get<HTMLInputElement>('color-alpha')
  const originalChip = get('color-original'), currentChip = get('color-current')
  const fields = get('color-fields'), error = get('color-error')
  const apply = get<HTMLButtonElement>('color-apply')
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-mode]')]
  let color: HSVA
  let initial: RGBA
  let mode: Mode = 'hsv'
  let fieldsList: Controls[] = []
  let hexInput: HTMLInputElement | undefined
  let validation: 'color.invalidHex' | 'color.conflict' | undefined
  let write: (color: RGBA) => boolean
  let drag: number | undefined

  const change = (next: HSVA, active?: HTMLInputElement) => {
    color = next
    validation = undefined
    render(active)
  }
  const keyboardStep = (key: string, negative: string, positive: string) => key === negative ? -1 : key === positive ? 1 : 0

  function render(active?: HTMLInputElement) {
    const rgb = hsvToRgba(color)
    const solid = hexColor(rgb, false)
    plane.style.setProperty('--tone', hexColor(hsvToRgba({ h: color.h, s: 1, v: 1, a: 1 })))
    point.style.left = Math.round(color.s * 10000) / 100 + '%'
    point.style.top = Math.round((1 - color.v) * 10000) / 100 + '%'
    point.style.backgroundColor = solid
    alpha.style.setProperty('--solid', solid)
    if (active !== hue) hue.value = String(color.h)
    if (active !== alpha) alpha.value = String(color.a * 100)
    currentChip.style.backgroundColor = hexColor(rgb)
    for (const control of fieldsList) if (control.input !== active) control.input.value = String(control.read(color, rgb))
    if (hexInput && hexInput !== active) hexInput.value = hexColor(rgb)
    error.hidden = !validation
    error.textContent = validation ? t(validation) : ''
    if (hexInput) hexInput.setAttribute('aria-invalid', String(validation === 'color.invalidHex'))
    apply.disabled = Boolean(validation) || rgb.every((value, i) => Math.abs(value - initial[i]) < 1e-7)
  }

  function numberField(title: string, max: number, step: number, read: Controls['read'], update: (value: number, control: HTMLInputElement) => void) {
    const label = document.createElement('label')
    label.textContent = title
    const input = document.createElement('input')
    input.type = 'number'; input.min = '0'; input.max = String(max); input.step = String(step)
    label.append(input)
    fieldsList.push({ input, read })
    input.addEventListener('input', () => {
      if (Number.isFinite(input.valueAsNumber)) update(clamp(input.valueAsNumber, max), input)
    })
    input.addEventListener('change', () => render())
    return label
  }

  function chooseMode(next: Mode, focus = false) {
    mode = next
    validation = undefined
    hexInput = undefined
    fieldsList = []
    const selected = tabs.find(tab => tab.dataset.mode === mode)!
    for (const tab of tabs) {
      tab.tabIndex = tab === selected ? 0 : -1
      tab.setAttribute('aria-selected', String(tab === selected))
    }
    fields.setAttribute('aria-labelledby', selected.id)
    if (mode === 'hex') {
      const entry = document.createElement('input')
      entry.type = 'text'; entry.className = 'color-hex'
      entry.spellcheck = false; entry.autocapitalize = 'off'; entry.autocomplete = 'off'
      entry.setAttribute('aria-label', t('color.hex'))
      entry.setAttribute('aria-describedby', error.id)
      entry.addEventListener('input', () => {
        const value = pickerHex(entry.value)
        if (value) change(rgbaToHsv(value, color.h), entry)
        else { validation = 'color.invalidHex'; render(entry) }
      })
      entry.addEventListener('change', () => { if (!validation) render() })
      hexInput = entry
      fields.replaceChildren(entry)
    } else {
      const roundedPercent = (n: number) => Math.round(n * 1000) / 10
      const opacity = () => numberField('A %', 100, .1, hsv => roundedPercent(hsv.a),
        (value, input) => change({ ...color, a: value / 100 }, input))
      if (mode === 'hsv') fields.replaceChildren(
        numberField('H °', 360, 1, hsv => Math.round(hsv.h), (value, input) => change({ ...color, h: value }, input)),
        numberField('S %', 100, .1, hsv => roundedPercent(hsv.s), (value, input) => change({ ...color, s: value / 100 }, input)),
        numberField('V %', 100, .1, hsv => roundedPercent(hsv.v), (value, input) => change({ ...color, v: value / 100 }, input)),
        opacity(),
      )
      else fields.replaceChildren(...['R', 'G', 'B'].map((title, i) =>
        numberField(title, 255, 1, (_, rgb) => Math.round(rgb[i] * 255), (value, input) => {
          const rgb = hsvToRgba(color)
          rgb[i] = Math.round(value) / 255
          change(rgbaToHsv(rgb, color.h), input)
        })), opacity())
    }
    render()
    if (focus) selected.focus()
  }

  function choosePoint(event: PointerEvent) {
    const rect = plane.getBoundingClientRect()
    change({ ...color, s: clamp((event.clientX - rect.left) / rect.width), v: clamp(1 - (event.clientY - rect.top) / rect.height) })
  }

  plane.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag !== undefined) return
    drag = event.pointerId
    plane.setPointerCapture(drag)
    choosePoint(event)
  })
  plane.addEventListener('pointermove', event => { if (drag === event.pointerId) choosePoint(event) })
  plane.addEventListener('lostpointercapture', () => { drag = undefined })
  plane.addEventListener('keydown', event => {
    const x = keyboardStep(event.key, 'ArrowLeft', 'ArrowRight'), y = keyboardStep(event.key, 'ArrowDown', 'ArrowUp')
    if (!x && !y) return
    event.preventDefault()
    const step = event.shiftKey ? .1 : .01
    change({ ...color, s: clamp(color.s + x * step), v: clamp(color.v + y * step) })
  })
  hue.addEventListener('input', () => change({ ...color, h: hue.valueAsNumber }, hue))
  alpha.addEventListener('input', () => change({ ...color, a: alpha.valueAsNumber / 100 }, alpha))
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener('click', () => chooseMode(tab.dataset.mode as Mode))
    tab.addEventListener('keydown', event => {
      const by = keyboardStep(event.key, 'ArrowLeft', 'ArrowRight')
      if (!by) return
      event.preventDefault()
      chooseMode(tabs[(i + by + tabs.length) % tabs.length].dataset.mode as Mode, true)
    })
  }
  get('color-close').addEventListener('click', () => void closeDialog(dialog))
  get('color-cancel').addEventListener('click', () => void closeDialog(dialog))
  dialog.addEventListener('click', event => { if (event.target === dialog) void closeDialog(dialog) })
  apply.addEventListener('click', () => {
    if (write(hsvToRgba(color))) void closeDialog(dialog)
    else { validation = 'color.conflict'; render() }
  })

  return {
    open(value: RGBA, commit: typeof write) {
      initial = value
      write = commit
      color = rgbaToHsv(value)
      originalChip.style.backgroundColor = hexColor(value)
      chooseMode(mode)
      openDialog(dialog)
    },
  }
}
