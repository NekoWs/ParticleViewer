import { hasSceneMaterial } from './appearance.ts'
import type { EmitterCommand, ParticleOperation } from './emitter.ts'
import { formulaAlpha, readsOwnOutput, selectedInterval, writesAlpha, type Formula } from './formula.ts'
import type { SourceRange } from './input.ts'

type Cause = 'frame' | 'alpha' | 'shading' | 'light' | 'serial' | 'stream' | 'geometry' | 'anchor' | 'replacement'
export type RouteHint = SourceRange & {
  source: string
  cause: Cause
  field: string
  selected?: number
  total?: number
  conditional: boolean
}

function constant(formula: Formula) {
  if (formula.usesRandom || formula.inputs?.length !== 0) return
  try {
    const value = formula({})
    if (typeof value === 'number' && Number.isFinite(value)) return value
  } catch { /* The simulator reports invalid formulas separately. */ }
}

type Selection = Exclude<ParticleOperation, { op: 'impulse' }>
type Region = [number, number]
type Pending = { ranges?: Region[]; hint: RouteHint; motion: boolean }

// Sample indices stay stable across deletion. Keep disjoint intervals, never a per-particle mask.
function subtract(ranges: Region[], [lo, hi]: Region): Region[] {
  const result: Region[] = []
  for (const [from, to] of ranges) {
    if (from < lo) result.push([from, Math.min(to, lo)])
    if (hi < to) result.push([Math.max(from, hi), to])
  }
  return result
}

function size(ranges: Region[]) {
  return ranges.reduce((n, [lo, hi]) => n + hi - lo, 0)
}

/** Static hints describe the launch and selection, never hardware, successful births or submitted draws. */
export function particleRoutes(command: EmitterCommand, operations: ParticleOperation[] = []): RouteHint[] {
  const { action, mode, name, fields, phased, look, sample, motion, birth } = command
  if (!fields || !action || mode !== 'instanced' || command.compose || hasSceneMaterial(look)) return []
  const total = sample.kind === 'asset' || sample.kind === 'text' || sample.kind === 'figure' || sample.kind === 'curve'
    || command.filter || command.kill || command.maximum > 0 && command.maximum < sample.count
    ? undefined : sample.count
  const hints: Pending[] = []
  const whole: Region | undefined = total === undefined ? undefined : [0, total]
  let alive = whole && [whole]
  let unknownRemoval = false
  function add(cause: Cause, field: string, at: SourceRange | undefined, range: Region | undefined,
    conditional = false, override = false) {
    if (!at || range && range[1] <= range[0]) return
    const ranges = range && alive?.map(([lo, hi]): Region => [Math.max(lo, range[0]), Math.min(hi, range[1])])
      .filter(([lo, hi]) => lo < hi)
    if (ranges?.length === 0 || alive?.length === 0) return
    const selected = ranges && !unknownRemoval ? size(ranges) : undefined
    const hint = { ...at, source: name, field, cause, selected, total, conditional: conditional || selected === undefined }
    hints.push({ ranges, hint, motion: override })
  }
  const full = (cause: Cause, field: string) => {
    add(cause, field, fields.get(field) ?? fields.get('emit') ?? fields.get(action) ?? fields.get('look'), whole)
    return hints.map(row => row.hint)
  }

  // ParticleEmitterBlock lowers both explicit frame outputs and look expressions to the display phase.
  if (phased?.frame.writes.size) return full('frame', 'frame.' + phased.frame.writes.keys().next().value)
  if (phased?.paint.writes.size) {
    const first = phased.paint.writes.keys().next().value
    return full('frame', 'look.' + (first === 'color.a' ? 'alpha' : first))
  }
  if (total !== undefined && total < 1024) return []
  if (command.replacement) return full('replacement', 'start')
  if (command.follow || command.orbit) return full('anchor', command.follow ? 'follow' : 'orbit')
  if (command.simulationRange) return full('stream', 'sim_range')
  if (sample.kind === 'curve') return full('stream', 'sample')
  if (command.rate > 0 && command.rate < sample.count) return full('stream', 'rate')
  if (action === 'start' && command.until !== command.from + 1 &&
    (command.life > 0 || command.maximum !== -1 && command.maximum !== sample.count)) {
    return full('stream', phased ? 'emit' : fields.has('window') ? 'window' : 'start')
  }
  if (look.light) return full('light', 'look.light')
  if (command.strand) return full('geometry', 'strand')
  if (look.style && look.style !== 'square') return full('geometry', 'look.style')
  if (look.billboard === false) return full('geometry', 'look.billboard')
  if (look.spin?.some(angle => angle !== 0)) return full('geometry', 'look.spin')
  const geometry = (['additive', 'model', 'texture', 'size', 'uv', 'uv_grid', 'align_velocity', 'through_blocks',
    'trail', 'alpha_curve', 'size_curve', 'red_curve', 'green_curve', 'blue_curve', 'soft'] as const).find(key => look[key])
  if (geometry) return full('geometry', geometry === 'additive' && !fields.has('look.additive') ? 'look.glow' : 'look.' + geometry)

  function check(rules: Map<string, Formula>, range: Region | undefined, locate: (field: string) => SourceRange | undefined,
    override = false) {
    for (const [field, formula] of rules) {
      if (readsOwnOutput(formula, field)) continue
      if (field === 'color.a' || field === 'color' && !rules.has('color.a')) {
        const a = field === 'color' ? formulaAlpha(formula) : constant(formula)
        if (a === undefined || Math.fround(a) < 1) add('alpha', field, locate(field), range, a === undefined, override)
      } else if (field === 'light' || field === 'glow') {
        const value = constant(formula)
        const light = field === 'light'
        if (value === undefined || (light ? value >= 1 : value === 0)) {
          add(light ? 'light' : 'shading', field, locate(field), range, value === undefined, override)
        }
      }
    }
  }

  const init = phased?.init.writes ?? birth
  check(init, whole, field => fields.get('spawn.' + field))
  check(motion, whole, field => fields.get('move.' + field))
  const initialColor = init.get('color')
  if (!init.has('color.a') && !(initialColor && writesAlpha(initialColor))) {
    const alpha = look.colorFormula ? formulaAlpha(look.colorFormula) : look.color?.[3] ?? 1
    if (alpha === undefined || Math.fround(alpha) < 1) add('alpha', 'look.color', fields.get('look.color'), whole, alpha === undefined)
  }
  if (!look.glow && !init.has('glow')) add('shading', 'look.glow', fields.get('look.glow') ?? fields.get('look') ??
    fields.get('emit') ?? fields.get(action), whole)

  for (const op of operations) {
    if (op.op === 'impulse') continue
    const region = selectedInterval(op.where, total ?? Number.MAX_SAFE_INTEGER)
    if (region && region[1] <= region[0]) continue
    const match = total === undefined ? undefined : region
    // A reset, removal or later write can supersede an earlier warning for the same known selection.
    for (let i = hints.length - 1; i >= 0; i--) {
      const prior = hints[i]
      if (!replaces(prior, op)) continue
      if (!op.where) hints.splice(i, 1)
      else if (match && prior.ranges) {
        prior.ranges = subtract(prior.ranges, match)
        if (prior.ranges.length === 0) hints.splice(i, 1)
        else if (prior.hint.selected !== undefined) prior.hint.selected = size(prior.ranges)
      } else {
        prior.hint.selected = undefined
        prior.hint.conditional = true
      }
    }
    if (op.op === 'remove_selected') {
      if (!op.where) alive = []
      else if (match && alive) alive = subtract(alive, match)
      else unknownRemoval = true
      continue
    }
    if (!op.rules) continue
    if (op.op === 'motion' && (total === undefined || total >= 16384)) {
      add('serial', 'motion', op.location, match, false, true)
    }
    check(op.rules, match, field => op.fields?.get((op.op === 'apply' ? 'change.' : '') + field) ?? op.location,
      op.op === 'motion')
  }
  const unique = new Map<string, RouteHint>()
  for (const { hint } of hints) unique.set([hint.cause, hint.from, hint.to].join('/'), hint)
  return [...unique.values()]
}

function replaces(previous: Pending, op: Selection) {
  if (op.op === 'remove_selected') return true
  if (op.op === 'motion') return previous.motion
  if (previous.motion) return false
  const field = previous.hint.cause === 'alpha' ? 'color.a' : previous.hint.cause === 'shading' ? 'glow' : 'light'
  const formula = op.rules?.get(field)
  if (formula) return !readsOwnOutput(formula, field)
  const color = op.rules?.get('color')
  return field === 'color.a' && color && writesAlpha(color) && !readsOwnOutput(color, 'color')
}
