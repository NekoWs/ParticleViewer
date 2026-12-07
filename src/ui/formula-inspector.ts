import { formulaParameters, sampleFormula, type CurveSamples, type CurveSeries, type FormulaParameter } from '../command/formula-curves.ts'
import type { CommandCompletion } from '../command/completion.ts'
import type { FormulaInspection } from '../command/formula.ts'
import type { FormulaDraft } from '../command/parse.ts'
import { diagnosticText } from '../i18n/diagnostics.ts'
import { language, t } from '../i18n/locale.ts'
import { closeDialog, openDialog } from './dialog-motion.ts'
import { makeFormulaEditor } from './formula-editor.ts'

type Context = { time: number; duration: number; members: number }
type Edits = {
  compile(source: string): FormulaDraft
  complete(source: string, caret: number, explicit: boolean): CommandCompletion | undefined
  apply(draft: FormulaDraft): boolean
}
type Plot = { canvas: HTMLCanvasElement; lines: CurveSeries[]; values: HTMLOutputElement[]; visible: boolean[] }
const colors = ['#ff869e', '#b6ec83', '#82b7ff', '#ffd187', '#c8a1ff', '#7ce7e1']
const left = 48, right = 12, top = 9, bottom = 22
const indexCounts: Readonly<Record<string, string>> = { i: 'n', 'sample.localIndex': 'n', 'sample.index': 'sample.count' }

export function formulaInspector(dialog: HTMLDialogElement) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!
  const apply = get<HTMLButtonElement>('formula-apply')
  const axisList = get('formula-axes')
  const inputs = get('formula-inputs')
  const status = get('formula-status')
  const plotsNode = get('formula-plots')
  const cursor = get('formula-cursor')
  const progress = get<HTMLInputElement>('formula-progress')
  const xLabel = get('formula-x')
  const close = get<HTMLButtonElement>('formula-close')
  let formula: FormulaInspection
  let original: FormulaInspection
  let appliedText: string
  let draft: FormulaDraft | undefined
  let edits: Edits
  let context: Context
  let axes: string[] = []
  let parameters: FormulaParameter[] = []
  let fixed: Record<string, number> = {}
  let axis = 't'
  let start = 0
  let end = 1
  let samples: CurveSamples | undefined
  let plots: Plot[] = []
  let backdropPressed = false
  let standard = new Intl.NumberFormat(language(), { maximumSignificantDigits: 5 })
  let scientific = new Intl.NumberFormat(language(), { notation: 'scientific', maximumSignificantDigits: 5 })
  const number = (value: number) => {
    const magnitude = Math.abs(value)
    return (magnitude >= 1e6 || (magnitude > 0 && magnitude < 1e-4) ? scientific : standard).format(value)
  }
  const settings = get('formula-inputs').parentElement!
  const code = makeFormulaEditor(get('formula-code'), dialog, text => {
    draft = text === appliedText ? undefined : edits.compile(text)
    if (!draft) useFormula(original)
    else if (draft.formula?.evaluate) useFormula(draft.formula)
    recalculate()
  }, (text, caret, explicit) => edits.complete(text, caret, explicit))

  function range(name: string): [number, number] {
    if (name === 't') return [0, Math.max(50, Math.min(context.duration, 60_000_000))]
    const parameter = parameters.find(param => param.name === name)
    if (parameter?.min === 0 && parameter.max === 1) return [0, 1]
    if (Object.hasOwn(indexCounts, name)) return [0, Math.max(1, fixed[indexCounts[name]] - 1)]
    if (name === 'age') return [0, Math.max(1, context.duration / 50)]
    if (name === 'n' || name === 'sample.count') return [1, Math.max(2, fixed[name])]
    const anchor = fixed[name] ?? 0
    return [anchor - 1, anchor + 1]
  }

  function renderControls() {
    axisList.replaceChildren(...axes.map(name => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.textContent = axisName(name)
      btn.setAttribute('aria-pressed', String(name === axis))
      btn.addEventListener('click', () => {
        axis = name
        const [from, to] = range(axis)
        start = from
        end = to
        renderControls()
        axisList.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
        recalculate(fixed[axis] ?? start)
      })
      return btn
    }))
    const boundaries = [
      input(t('formula.from'), start, {}, value => { start = value; recalculate() }),
      input(t('formula.to'), end, {}, value => { end = value; recalculate() }),
    ]
    const constants = parameters.filter(param => param.name !== axis)
    inputs.replaceChildren(...boundaries, ...constants.map(param => input(axisName(param.name), fixed[param.name], param, value => {
      if (Object.hasOwn(indexCounts, axis) && param.name === indexCounts[axis] && end === Math.max(1, fixed[param.name] - 1)) {
        end = Math.max(1, value - 1)
        boundaries[1].querySelector('input')!.value = String(end)
      }
      fixed[param.name] = value
      recalculate()
    })))
  }

  function recalculate(cursorAt = samples?.x[Number(progress.value)] ?? start) {
    const valid = Boolean(draft ? draft.formula?.evaluate : formula.evaluate)
    apply.hidden = !draft
    apply.disabled = !valid
    code.setInvalid(!valid)
    settings.hidden = !valid
    if (!valid) {
      clearPlots()
      displayStatus('formula.invalid')
      if (draft?.issue) status.textContent = diagnosticText(draft.issue)
      return
    }
    if (end <= start || !Number.isFinite(end - start)) {
      clearPlots()
      displayStatus('formula.range')
      return
    }
    const visibility = new Map(plots.flatMap(plot => plot.lines.map((line, i) => [line.name, plot.visible[i]] as const)))
    samples = sampleFormula(formula, axis, start, end, fixed)
    const groups = new Map<string, CurveSeries[]>()
    for (const series of samples.series) {
      const list = groups.get(series.group) ?? []
      list.push(series)
      groups.set(series.group, list)
    }
    plots = []
    plotsNode.replaceChildren(...[...groups].map(([group, lines]) => makePlot(group, lines, visibility)))
    cursor.hidden = !samples.series.length
    progress.max = String(samples.x.length - 1)
    progress.value = String(Math.round((cursorAt - start) / (end - start) * (samples.x.length - 1)))
    displayStatus(!samples.series.length ? 'formula.empty' : samples.failures ? 'formula.gaps' : '', samples.failures)
    redraw()
  }

  function clearPlots() {
    samples = undefined
    plots = []
    plotsNode.replaceChildren()
    cursor.hidden = true
  }

  function useFormula(next: FormulaInspection, reset = false) {
    formula = next
    const model = formulaParameters(formula, context.time, context.members)
    axes = model.axes
    parameters = model.parameters
    fixed = Object.fromEntries(parameters.map(param => [param.name, reset ? param.value : fixed[param.name] ?? param.value]))
    if (reset || !axes.includes(axis)) {
      axis = axes[0]
      const [from, to] = range(axis)
      start = from
      end = to
    }
    renderControls()
  }

  function displayStatus(key: string, count = 0) {
    status.hidden = !key
    status.textContent = key ? t(key, { count }) : ''
  }

  function makePlot(group: string, lines: CurveSeries[], previous: Map<string, boolean>) {
    const section = document.createElement('section')
    section.className = 'formula-plot'
    const heading = document.createElement('div')
    heading.className = 'formula-plot-heading'
    const title = document.createElement('h3')
    title.textContent = t('formula.group.' + group)
    const legend = document.createElement('div')
    legend.className = 'formula-legend'
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    const plot: Plot = { canvas, lines, values: [], visible: lines.map(line => previous.get(line.name) ?? true) }
    lines.forEach((line, i) => {
      const label = document.createElement('label')
      label.style.setProperty('--series', colors[i % colors.length])
      const check = document.createElement('input')
      check.type = 'checkbox'
      check.checked = plot.visible[i]
      check.addEventListener('change', () => { plot.visible[i] = check.checked; redraw() })
      const name = document.createElement('code')
      name.textContent = line.name
      name.title = line.name
      check.setAttribute('aria-label', line.name)
      const value = document.createElement('output')
      value.setAttribute('aria-live', 'off')
      plot.values.push(value)
      label.append(check, name, value)
      legend.append(label)
    })
    function inspectSample(event: PointerEvent) {
      const rect = canvas.getBoundingClientRect()
      progress.value = String(Math.round((event.clientX - rect.left - left) / Math.max(1, rect.width - left - right) * Number(progress.max)))
      redraw()
    }
    canvas.addEventListener('pointerdown', inspectSample)
    canvas.addEventListener('pointermove', inspectSample)
    heading.append(title, legend)
    section.append(heading, canvas)
    plots.push(plot)
    return section
  }

  function redraw() {
    if (!dialog.open || !samples?.x.length) return
    const index = Number(progress.value)
    const selected = samples.x[index]
    const unit = axis === 't' ? ' ms' : ''
    xLabel.textContent = axis + ' = ' + number(selected) + unit
    xLabel.title = axis + ' = ' + selected + unit
    progress.setAttribute('aria-valuetext', xLabel.textContent)
    for (const plot of plots) {
      for (const [i, value] of plot.values.entries()) {
        const at = plot.lines[i].values[index]
        value.textContent = at === null ? '—' : number(at)
        value.title = at === null ? '' : String(at)
      }
      paintPlot(plot, index, samples.x.length, start, end, number)
    }
  }

  close.addEventListener('click', () => void closeDialog(dialog))
  dialog.addEventListener('pointerdown', event => { backdropPressed = event.target === dialog }, true)
  dialog.addEventListener('click', event => {
    if (backdropPressed && event.target === dialog) void closeDialog(dialog)
    backdropPressed = false
  })
  progress.addEventListener('input', redraw)
  apply.addEventListener('click', () => {
    if (!draft?.formula?.evaluate) return
    if (!edits.apply(draft)) { displayStatus('formula.conflict'); return }
    original = draft.formula
    appliedText = code.source
    draft = undefined
    code.focus()
    recalculate()
  })
  new ResizeObserver(redraw).observe(plotsNode)

  return {
    open(target: FormulaInspection, defaults: Context, editor: Edits) {
      original = target
      context = defaults
      edits = editor
      draft = undefined
      backdropPressed = false
      code.reset(target.source)
      appliedText = code.source
      clearPlots()
      useFormula(target, true)
      recalculate(fixed[axis] ?? start)
      openDialog(dialog)
      redraw()
    },
    refreshLocale() {
      standard = new Intl.NumberFormat(language(), { maximumSignificantDigits: 5 })
      scientific = new Intl.NumberFormat(language(), { notation: 'scientific', maximumSignificantDigits: 5 })
      if (!dialog.open) return
      renderControls()
      recalculate()
    },
  }
}

function axisName(name: string) { return name === 't' ? 't (ms)' : name }

function input(title: string, value: number, options: Pick<FormulaParameter, 'min' | 'max' | 'integer'>, change: (value: number) => void) {
  const label = document.createElement('label')
  const heading = document.createElement('span')
  heading.textContent = title
  const control = document.createElement('input')
  control.type = 'number'
  control.step = options.integer ? '1' : 'any'
  if (options.min !== undefined) control.min = String(options.min)
  if (options.max !== undefined) control.max = String(options.max)
  control.value = String(value)
  const update = (normalize: boolean) => {
    const parsed = control.valueAsNumber
    if (!Number.isFinite(parsed)) {
      if (normalize) control.value = String(value)
      return
    }
    const next = Math.min(options.max ?? Infinity, Math.max(options.min ?? -Infinity, options.integer ? Math.round(parsed) : parsed))
    if (normalize) control.value = String(next)
    if (next !== value) { value = next; change(value) }
  }
  control.addEventListener('input', () => update(false))
  control.addEventListener('change', () => update(true))
  label.append(heading, control)
  return label
}

function paintPlot(plot: Plot, cursor: number, count: number, start: number, end: number, format: (value: number) => string) {
  const ctx = plot.canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = plot.canvas.getBoundingClientRect()
  if (width < left + right || height < top + bottom) return
  const dpr = Math.min(2, devicePixelRatio)
  const w = Math.round(width * dpr), h = Math.round(height * dpr)
  if (plot.canvas.width !== w || plot.canvas.height !== h) { plot.canvas.width = w; plot.canvas.height = h }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const columns = width - left - right, rows = height - top - bottom
  const values = plot.lines.flatMap((line, i) => plot.visible[i] ? line.values.filter((value): value is number => value !== null) : [])
  let low = values.length ? Math.min(...values) : 0, high = values.length ? Math.max(...values) : 1
  if (high === low) { const pad = Math.max(.005, Math.abs(high) * .05); high += pad; low -= pad }
  const x = (i: number) => left + i / Math.max(1, count - 1) * columns
  const y = (value: number) => top + (high - value) / (high - low) * rows
  ctx.lineWidth = 1
  ctx.font = '11px monospace'
  ctx.fillStyle = '#a4adbf'
  ctx.strokeStyle = '#2a3040'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= 4; i++) {
    const yy = top + i * rows / 4, xx = left + i * columns / 4
    ctx.beginPath()
    ctx.moveTo(left, yy); ctx.lineTo(width - right, yy)
    ctx.moveTo(xx, top); ctx.lineTo(xx, top + rows)
    ctx.stroke()
    ctx.fillText(format(high - (high - low) * i / 4), left - 6, yy, left - 9)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let i = 0; i <= 4; i++) {
    const xx = left + i * columns / 4
    ctx.textAlign = i === 4 ? 'right' : i === 0 ? 'left' : 'center'
    ctx.fillText(format(start + (end - start) * i / 4), xx, height - bottom + 5, columns / 4)
  }
  ctx.strokeStyle = '#748097'
  ctx.beginPath(); ctx.moveTo(x(cursor), top); ctx.lineTo(x(cursor), top + rows); ctx.stroke()
  plot.lines.forEach((line, i) => {
    if (!plot.visible[i]) return
    ctx.strokeStyle = colors[i % colors.length]
    ctx.lineWidth = 1.6
    ctx.beginPath()
    let connecting = false
    line.values.forEach((value, point) => {
      if (value === null) { connecting = false; return }
      if (connecting) ctx.lineTo(x(point), y(value))
      else ctx.moveTo(x(point), y(value))
      connecting = true
    })
    ctx.stroke()
    const value = line.values[cursor]
    if (value !== null && value !== undefined) {
      ctx.fillStyle = ctx.strokeStyle
      ctx.beginPath(); ctx.arc(x(cursor), y(value), 3, 0, 2 * Math.PI); ctx.fill()
    }
  })
}
