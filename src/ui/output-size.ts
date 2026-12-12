import { t } from '../i18n/locale.ts'

export type OutputSize = { width: number; height: number }
type Axis = keyof OutputSize
export const OUTPUT_SIZE_LIMITS = { min: 64, max: 4096 } as const
const { min: minEdge, max: maxEdge } = OUTPUT_SIZE_LIMITS
const defaultSize = { width: 1280, height: 720 }
const presets: readonly OutputSize[] = [
  { width: 854, height: 480 },
  defaultSize,
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 3840, height: 2160 },
  { width: 480, height: 854 },
  { width: 720, height: 1280 },
  { width: 1080, height: 1920 },
  { width: 1440, height: 2560 },
  { width: 2160, height: 3840 },
]
const ratios = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9', '9:21'] as const
const sizeKey = ({ width, height }: OutputSize) => width + 'x' + height
const safeEdge = (value: number) => Number.isInteger(value) && value >= minEdge && value <= maxEdge

export function validOutputSize(size: OutputSize) {
  return safeEdge(size.width) && safeEdge(size.height)
}

/** Preserve the edited edge, rounding the linked edge to the nearest whole pixel. */
export function linkedOutputSize(size: OutputSize, axis: Axis, ratio: string): OutputSize {
  if (!safeEdge(size[axis]) || !/^[1-9]\d{0,3}:[1-9]\d{0,3}$/.test(ratio)) return size
  const [width, height] = ratio.split(':').map(Number)
  return axis === 'width'
    ? { width: size.width, height: Math.round(size.width * height / width) }
    : { width: Math.round(size.height * width / height), height: size.height }
}

export function fitOutputRatio(size: OutputSize, axis: Axis, ratio: string) {
  const linked = linkedOutputSize(size, axis, ratio)
  if (linked === size || validOutputSize(linked)) return linked
  if (linked.width > maxEdge) return linkedOutputSize({ ...linked, width: maxEdge }, 'width', ratio)
  if (linked.height > maxEdge) return linkedOutputSize({ ...linked, height: maxEdge }, 'height', ratio)
  if (linked.width < minEdge) return linkedOutputSize({ ...linked, width: minEdge }, 'width', ratio)
  if (linked.height < minEdge) return linkedOutputSize({ ...linked, height: minEdge }, 'height', ratio)
  return linked
}

type OutputSizeScope = 'export' | 'share'

export function outputSizeControls(scope: OutputSizeScope) {
  const automatic = scope === 'share'
  return `<fieldset class="output-size-fields">
    <legend class="output-size-legend" data-i18n="outputSize.label"></legend>
    <label><span data-i18n="outputSize.label"></span><select id="${scope}-resolution" aria-describedby="${scope}-size-error">
      ${automatic ? '<option value="auto" selected data-i18n="outputSize.viewport"></option>' : ''}
      ${presets.map(size => `<option value="${sizeKey(size)}"${!automatic && size === defaultSize ? ' selected' : ''}>${size.width} × ${size.height}</option>`).join('')}
      <option value="custom" data-i18n="outputSize.custom"></option>
    </select></label>
    <label data-custom-output hidden><span data-i18n="outputSize.ratio"></span><select id="${scope}-aspect">
      <option value="" data-i18n="outputSize.unlocked"></option>
      <option value="lock" data-i18n="outputSize.lock"></option>
      ${ratios.map(ratio => `<option value="${ratio}">${ratio}</option>`).join('')}
    </select></label>
    <label data-custom-output hidden><span data-i18n="outputSize.width"></span><input id="${scope}-width" type="number" inputmode="numeric" min="${minEdge}" max="${maxEdge}" step="1" value="${defaultSize.width}" aria-describedby="${scope}-size-error"></label>
    <label data-custom-output hidden><span data-i18n="outputSize.height"></span><input id="${scope}-height" type="number" inputmode="numeric" min="${minEdge}" max="${maxEdge}" step="1" value="${defaultSize.height}" aria-describedby="${scope}-size-error"></label>
    <p id="${scope}-size-error" class="output-size-error" role="status" hidden></p>
  </fieldset>`
}

export function bindOutputSize(dialog: HTMLDialogElement, scope: OutputSizeScope, {
  automatic, onChange,
}: {
  automatic?: () => OutputSize | undefined
  onChange?: () => void
} = {}) {
  const get = <T extends HTMLElement>(name: string) => dialog.querySelector<T>('#' + scope + '-' + name)!
  const resolution = get<HTMLSelectElement>('resolution')
  const aspect = get<HTMLSelectElement>('aspect')
  const width = get<HTMLInputElement>('width')
  const height = get<HTMLInputElement>('height')
  const error = get<HTMLElement>('size-error')
  const customFields = Array.from(resolution.closest('fieldset')!.querySelectorAll<HTMLElement>('[data-custom-output]'))
  let lastValid = defaultSize
  let customEdited = false
  let lockedRatio = ''
  let lastEdit: Axis = 'width'

  const dimensions = () => ({ width: width.valueAsNumber, height: height.valueAsNumber })
  const read = () => {
    const size = resolution.value === 'auto' ? automatic?.()
      : resolution.value === 'custom' ? dimensions()
      : presets.find(size => sizeKey(size) === resolution.value)
    return size && validOutputSize(size) ? size : undefined
  }
  const refresh = () => {
    const size = read()
    if (size) lastValid = size
    const custom = resolution.value === 'custom'
    for (const field of customFields) field.hidden = !custom
    for (const input of [width, height]) {
      if (custom && !safeEdge(input.valueAsNumber)) input.setAttribute('aria-invalid', 'true')
      else input.removeAttribute('aria-invalid')
    }
    error.hidden = Boolean(size) || (resolution.value === 'auto' && !automatic?.())
    error.textContent = error.hidden ? '' : t('outputSize.invalid', { min: minEdge, max: maxEdge })
  }
  const changed = () => { refresh(); onChange?.() }
  const assign = (size: OutputSize) => {
    if (Number.isFinite(size.width)) width.value = String(size.width)
    if (Number.isFinite(size.height)) height.value = String(size.height)
  }
  resolution.addEventListener('change', () => {
    if (resolution.value === 'custom' && !customEdited) assign(lastValid)
    changed()
  })
  for (const axis of ['width', 'height'] as const) {
    const input = axis === 'width' ? width : height
    input.addEventListener('input', () => {
      customEdited = true
      lastEdit = axis
      const size = dimensions()
      const linked = linkedOutputSize(size, axis, aspect.value === 'lock' ? lockedRatio : aspect.value)
      const other = axis === 'width' ? 'height' : 'width'
      if (linked !== size) (axis === 'width' ? height : width).value = String(linked[other])
      changed()
    })
  }
  aspect.addEventListener('change', () => {
    customEdited = true
    if (aspect.value === 'lock') {
      const size = read() ?? lastValid
      lockedRatio = size.width + ':' + size.height
      assign(size)
    } else assign(fitOutputRatio(dimensions(), lastEdit, aspect.value))
    changed()
  })
  return {
    read, refresh,
    selectPreset(size: OutputSize) {
      resolution.value = sizeKey(size)
      refresh()
    },
    setDisabled(disabled: boolean) {
      for (const control of [resolution, aspect, width, height]) control.disabled = disabled
    },
  }
}
