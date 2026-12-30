import { type DrawCommand, type ProgramTemplate } from '../command/draw.ts'
import { parseEmitter, validateEmitterReplacement, validateUvGridMode, type EmitterCommand, type ParticleOperation } from '../command/emitter.ts'
import { CommandInput, CommandIssue, MAX_PARTICLES, type MessageArgs, type Vec3 } from '../command/input.ts'
import type { CameraShot, LocalOperation } from '../command/local.ts'
import type { MorphOptions, PointResolver, PointTarget } from '../command/morph.ts'
import type { CommandEntry } from '../command/parse.ts'
import type { Field } from '../command/fields.ts'
import { drawing } from './drawing.ts'
import { emission, REWIND_PARTICLE_BUDGET } from './emission.ts'
import { subtract } from './geometry.ts'
import { type DensePoints, type Frame, type Point, type Preview } from './model.ts'
import { pointSetOperation, querySegmentIndices } from './pointsets.ts'
import { QueryStorage } from './query-storage.ts'
import { forceFields } from './fields.ts'
import { coverage } from './coverage.ts'
import { LocalRuntime } from './runtime.ts'
import { ParticleOutput, ParticleOutputReport } from './particle-output.ts'

const origin: Vec3 = [0, 0, 0]
const SCENE_REWIND_PARTICLE_BUDGET = 40 * MAX_PARTICLES
const MAX_SYNCED_SOURCES = 8192
type Group = { command: DrawCommand; preview?: Preview; draft?: MorphOptions; offset: number }
type Instance = { command: EmitterCommand; operations: ParticleOperation[]; stopped?: boolean }
type EmitterEntry = { declaration: EmitterCommand; instances: Instance[]; offset: number }
type EmitterTemplate = { template: ProgramTemplate; base?: EmitterCommand; bodyOffset?: number }

function fragment(source: string, offset = 0, parameters?: Record<string, string>) {
  const input = new CommandInput(source, parameters)
  input.documentOffset = offset
  return input
}

export function scenario(entries: CommandEntry[], external?: PointResolver): Preview {
  const named = new Map<string, Group>()
  const anonymous: Preview[] = []
  const emitters = new Map<string, EmitterEntry>()
  const pointsets = new Map<string, Vec3[]>()
  const storage = new QueryStorage()
  const programs = new Map<string, ProgramTemplate>()
  const templates = new Map<string, EmitterTemplate>()
  const fields = new Map<string, Field>()
  const notes: NonNullable<Preview['notes']> = []
  const warnings = new Set<string>()
  let offset = 0
  let camera: CameraShot | undefined
  let reloadTextures = false
  let inspection: Vec3[] | undefined

  const notify = (key: string, args: MessageArgs = {}) => { notes.push({ key, args }) }
  const list = (source: ReadonlyMap<string, unknown>) => notify(source.size ? 'notice.list' : 'notice.emptyList', { names: [...source.keys()].join(', ') })
  const requireName = <T>(map: Map<string, T>, name: string): T => {
    const value = map.get(name)
    if (!value) throw new CommandIssue('issue.localName', 0, { name })
    return value
  }
  const resolver: PointResolver = (target, count) => {
    if (target.kind === 'pointset') return requireName(pointsets, target.name)
    if (target.kind === 'group') {
      const group = requireName(named, target.name)
      return group.preview?.frame(0).points.map(point => point.position) ?? []
    }
    const sample = external?.(target, count)
    if (!sample?.length) throw new CommandIssue('issue.pointSource', 0, { token: 'asset' in target ? target.asset : target.kind })
    return sample
  }
  const runtime = new LocalRuntime({ emitter: name => requireName(emitters, name).declaration,
    points: name => requireName(pointsets, name), notify })

  for (const { command, start } of entries) {
    offset = start
    try {
      if (command.kind === 'draw') {
        const layer = command.name ?? (anonymous.length ? `draw.${anonymous.length + 1}` : 'draw')
        const preview = drawing(command, resolver, programs, layer)
        if (command.dryrun) warnings.add('warning.dryrun')
        else if (command.name) named.set(command.name, { command: { ...command, actions: preview.actions }, preview, offset })
        else anonymous.push(preview)
      } else if (command.kind === 'emitter') installEmitter(command)
      else if (command.kind === 'compose') command.emitters.forEach(installEmitter)
      else apply(command)
    } catch (error) { rethrowAt(error, offset) }
  }

  const previews = [...anonymous, ...Array.from(named.values(), entry => entry.preview).filter((value): value is Preview => Boolean(value))]
  const fieldQuery = fields.size ? forceFields([...fields.values()]) : undefined
  const runtimeSources = [...runtime.sources()]
  let emitterCount = runtimeSources.length
  for (const entry of emitters.values()) emitterCount += entry.instances.length
  // Many per-member emitters share the rewind budget so their tick histories cannot grow independently.
  const rewindBudget = Math.min(REWIND_PARTICLE_BUDGET, Math.floor(SCENE_REWIND_PARTICLE_BUDGET / Math.max(1, emitterCount)))
  for (const entry of emitters.values()) {
    for (const { command, operations, stopped } of entry.instances) {
      try {
        const anchor = resolveAnchor(command, new Set([command.name]))
        previews.push(emission({ ...command, origin: anchor, until: stopped ? Math.min(command.until, 1) : command.until },
          resolver, fieldQuery, operations, rewindBudget))
      } catch (error) { rethrowAt(error, entry.offset) }
    }
  }
  for (const source of runtimeSources) previews.push(emission(source.command, source.resolve ?? resolver, fieldQuery, [], rewindBudget))
  const inspectionOutput = new ParticleOutput('pointset')
  const previewPoints = !previews.length && inspection ? inspection.filter(point => inspectionOutput.position(point)) : []
  const fallback: Frame = {
    points: previewPoints.map(position => ({ position, color: [.55, .87, 1, 1], scale: 1, look: { size: [.07, .07], glow: true } })),
    segments: [], count: previewPoints.length,
  }
  if (!previews.length && !previewPoints.length && !notes.length && !warnings.size) notify('notice.localReady')
  if (previews.length + (fallback.count ? 1 : 0) > 1) warnings.add('warning.scriptSimultaneous')
  const duration = previews.reduce((max, model) => Math.max(max, model.duration), 0)
  return {
    duration, anchor: previews[0]?.anchor ?? origin,
    bounds: [...previewPoints, ...previews.flatMap(model => model.bounds)],
    warnings: [...new Set([...warnings, ...previews.flatMap(model => model.warnings)])],
    textures: [...new Set(previews.flatMap(model => model.textures ?? []))],
    routeHints: previews.flatMap(model => model.routeHints ?? []),
    notes: notes.slice(-5), queryStorage: storage.records, camera, reloadTextures,
    prepareFrame(tick, deadline) {
      return previews.every(preview => preview.prepareFrame?.(tick, deadline) !== false)
    },
    frame(tick) {
      if (!previews.length) return inspectionOutput.attach(fallback)
      if (previews.length === 1) return previews[0].frame(tick)
      const results = previews.map(preview => preview.frame(tick))
      const regularPoints: Point[] = []
      const densePoints: DensePoints[] = []
      let points: Point[] | undefined
      const frame: Frame = { get points() {
        if (!densePoints.length) return regularPoints
        if (!points) {
          points = []
          for (const result of results) for (const point of result.points) points.push(point)
        }
        return points
      }, segments: [], count: 0 }
      let report: ParticleOutputReport | undefined
      for (const result of results) {
        for (const point of result.regularPoints ?? result.points) regularPoints.push(point)
        for (const dense of result.densePoints ?? []) densePoints.push(dense)
        for (const segment of result.segments) frame.segments.push(segment)
        if (result.trails) {
          const trails = frame.trails ??= []
          for (const trail of result.trails) trails.push(trail)
        }
        frame.count += result.count
        if (result.nonFinite) (report ??= new ParticleOutputReport()).merge(result.nonFinite)
      }
      if (densePoints.length) Object.defineProperties(frame, {
        densePoints: { value: densePoints }, regularPoints: { value: regularPoints },
      })
      if (report?.result) frame.nonFinite = report.result
      return frame
    },
  }

  function installEmitter(command: EmitterCommand) {
    const origin = resolveAnchor(command, new Set([command.name]))
    if (command.action && command.mode === 'synced') validateSyncedSources(command.name)
    const replacement = prepareReplacement({ ...command, origin }, true)
    if (command.dryrun) {
      if (command.action && !command.replacement) emission(command, resolver)
      warnings.add('warning.dryrun')
      return
    }
    replacement?.()
    emitters.set(command.name, { declaration: { ...command, action: undefined, replacement: undefined },
      instances: command.action ? [{ command, operations: [] }] : [], offset })
    if (!command.action) notify('notice.emitterDefined', { name: command.name })
  }

  function validateSyncedSources(replacedName?: string) {
    let active = 0
    for (const [name, emitter] of emitters) {
      if (name === replacedName) continue
      for (const instance of emitter.instances) {
        if (!instance.stopped && instance.command.mode === 'synced' && ++active >= MAX_SYNCED_SOURCES) {
          throw new CommandIssue('issue.syncedSources', 0, { max: MAX_SYNCED_SOURCES })
        }
      }
    }
  }

  function prepareReplacement(command: EmitterCommand, installing = false) {
    const operation = command.replacement
    if (!operation) return
    const targets = [...emitters].filter(([, entry]) => entry.declaration.groups.has(operation.name))
    if (!targets.length) throw new CommandIssue('issue.localName', 0, { name: operation.name })
    validateEmitterReplacement(operation.where, targets.map(([, entry]) => entry.declaration))
    const replacesOwnEmitter = installing && targets.some(([name, entry]) => name === command.name && entry.instances.length)
    const instances = targets.flatMap(([, entry]) => entry.instances)
    if (instances.length > 65_536) throw new CommandIssue('issue.particleLimit', 0)
    if (replacesOwnEmitter || instances.some(({ command }) => command.mode === 'gpu' || command.mode === 'synced')) {
      throw new CommandIssue('issue.option', 0, { label: 'replace' })
    }
    emission({ ...command, dryrun: false }, resolver, fields.size ? forceFields([...fields.values()]) : undefined)
    return () => { for (const instance of instances) instance.operations.push(operation) }
  }

  function resolveAnchor(command: EmitterCommand, seen: Set<string>): Vec3 {
    const { parent, origin } = command
    if (!parent) return origin
    if (seen.has(parent)) throw new CommandIssue('issue.emitterLink', 0, { name: parent })
    seen.add(parent)
    const at = resolveAnchor(requireName(emitters, parent).declaration, seen)
    return [at[0] + origin[0], at[1] + origin[1], at[2] + origin[2]]
  }

  function apply(command: LocalOperation) {
    switch (command.kind) {
      case 'help': notify('notice.help'); break
      case 'textureReload': if (!command.dryrun) reloadTextures = true; notify('notice.texturesReload'); break
      case 'camera': if (!command.dryrun) camera = command.shot; notify(command.shot ? 'notice.camera' : 'notice.localReady'); break
      case 'runtime': {
        if (command.runtime.op !== 'coverage') {
          runtime.apply(command.runtime, command.dryrun)
          break
        }
        const result = coverage(command.runtime.request)
        inspection = result.samples
        notify('notice.coverage', { count: result.samples.length, gap: Number(result.gap.toPrecision(4)) })
        if (result.truncated) warnings.add('warning.coverageLimit')
        break
      }
      case 'field':
        if (command.op === 'list') list(fields)
        else if (command.op === 'remove') remove(fields, command.name, command.dryrun)
        else if (command.op === 'anchor') {
          const field = requireName(fields, command.name)
          if (!command.dryrun) fields.set(command.name, { ...field, position: command.position })
          notify('notice.named', { name: command.name })
        } else if (command.op === 'define') {
          const { field } = command
          if (!fields.has(field.name) && fields.size >= 256) throw new CommandIssue('issue.fieldLimit', command.offset)
          if (!command.dryrun) fields.set(field.name, field)
          notify('notice.named', { name: field.name })
        }
        break
      case 'pointset':
        if (command.op === 'list') list(pointsets)
        else if (command.op === 'delete') remove(pointsets, command.name, command.dryrun)
        else if (command.op === 'query_segment') {
          const points = requireName(pointsets, command.source)
          const indices = querySegmentIndices(points, command.start, command.end, command.radius)
          storage.write(command.storage, command.path, indices, command.offset)
          notify('notice.pointsetQuery', { name: command.source, count: indices.length, storage: command.storage, path: command.path })
        } else {
          const localResolve: PointResolver = (target, count) => target.kind === 'group'
            ? resolver(target, count).map(point => subtract(point, requireName(named, target.name).command.pivot))
            : resolver(target, count)
          const points = pointSetOperation(command, pointsets, localResolve)
          if (points) {
            inspection = points
            notify('notice.pointset', { name: command.name, count: points.length })
          }
        }
        break
      case 'group': applyGroup(command); break
      case 'program':
        if (command.op === 'list') list(programs)
        else if (command.op === 'delete') remove(programs, command.name, command.dryrun)
        else if (command.op === 'inspect') {
          requireName(programs, command.name)
          notify('notice.named', { name: command.name })
        } else if (command.op === 'define' && !command.dryrun) {
          programs.set(command.name, command.template)
          notify('notice.named', { name: command.name })
        }
        break
      case 'template':
        if (command.op === 'list') list(templates)
        else if (command.op === 'delete') remove(templates, command.name!, command.dryrun)
        else if (command.op === 'inspect') { requireName(templates, command.name!); notify('notice.named', { name: command.name! }) }
        else if (command.op === 'define') {
          const base = command.emitter ? requireName(emitters, command.emitter).declaration : undefined
          if (!base) parseEmitter(new CommandInput(command.template.body, command.template.parameters), warnings, undefined, command.name)
          if (!command.dryrun) templates.set(command.name, { template: command.template, base, bodyOffset: command.bodyOffset })
          notify('notice.named', { name: command.name })
        }
        break
      case 'use': {
        const { base, template, bodyOffset } = requireName(templates, command.template)
        for (const key of Object.keys(command.args)) if (!Object.hasOwn(template.parameters, key)) {
          throw new CommandIssue('issue.localName', command.offset, { name: key })
        }
        const parameters = { ...template.parameters, ...command.args }
        const declaration = base ?? parseEmitter(fragment(template.body, bodyOffset, parameters), warnings, undefined, command.name)
        installEmitter(parseEmitter(fragment(command.overrides, command.overridesOffset, parameters), warnings, declaration, command.name))
        break
      }
      case 'emitterControl':
        if (command.op === 'list') list(emitters)
        else {
          const name = command.name!
          const entry = requireName(emitters, name)
          if (command.op === 'edit') {
            const update = parseEmitter(fragment(command.overrides ?? '', command.overridesOffset), warnings, entry.declaration, name)
            resolveAnchor(update, new Set([name]))
            for (const instance of entry.instances) validateUvGridMode({ ...update, mode: instance.command.mode }, command.offset)
            if (!update.dryrun) {
              entry.declaration = update
              entry.instances = entry.instances.map(instance => ({ ...instance,
                command: { ...update, action: instance.command.action, mode: instance.command.mode },
              }))
            }
          }
          notify('notice.emitterDefined', { name })
        }
        break
      case 'particleOperation': {
        const { operation } = command
        const selection = operation.group ? [...emitters.values()].filter(entry => entry.declaration.groups.has(operation.name))
          : [requireName(emitters, operation.name)]
        if (!selection.length) throw new CommandIssue('issue.localName', command.offset, { name: operation.name })
        for (const entry of selection) for (const instance of entry.instances) {
          const { mode } = instance.command
          if (mode === 'gpu' || operation.op === 'impulse' && mode === 'synced') {
            throw new CommandIssue('issue.option', command.offset, { label: mode })
          }
          if (!command.dryrun) instance.operations.push(operation.op === 'impulse' ? operation : {
            ...operation, where: operation.where ?? entry.declaration.select,
            rules: operation.op === 'apply' ? entry.declaration.change : operation.rules,
            fields: operation.op === 'apply' ? entry.declaration.fields : operation.fields,
          })
        }
        notify('notice.named', { name: operation.name })
        break
      }
      case 'control': applyControl(command); break
    }
  }

  function applyGroup(command: Extract<LocalOperation, { kind: 'group' }>) {
    const { op } = command
    if (op === 'list') { list(named); return }
    if (op === 'clear_all') {
      if (!command.dryrun) { named.clear(); anonymous.length = 0 }
      notify('notice.cleared')
      return
    }
    if (!('name' in command)) return
    const name = command.name
    if (op === 'create' || op === 'reset') {
      if (op === 'create' && named.has(name)) throw new CommandIssue('issue.localExists', command.offset, { name })
      if (!command.dryrun) named.set(name, { command: { kind: 'draw', name, pivot: command.pivot, figures: [], actions: [], dryrun: false }, offset })
      notify('notice.named', { name })
      return
    }
    const entry = requireName(named, name)
    const definition = { ...entry.command }
    switch (op) {
      case 'status': notify('notice.group', { name, count: entry.preview?.frame(0).count ?? 0 }); return
      case 'morphReset': if (!command.dryrun) entry.draft = undefined; notify('notice.named', { name }); return
      case 'morphInspect':
        if (!entry.draft) throw new CommandIssue('issue.localName', command.offset, { name: name + ' morph' })
        notify('notice.morphDraft', { name, target: entry.draft.target.kind, space: entry.draft.space })
        return
      case 'morphConfigure':
        if (!command.dryrun) entry.draft = command.morph
        notify('notice.morphDraft', { name, target: command.morph.target.kind, space: command.morph.space })
        return
      case 'morphStart':
        if (!entry.draft) throw new CommandIssue('issue.localName', command.offset, { name: name + ' morph' })
        definition.actions = [...definition.actions, { type: 'morph', options: entry.draft, tick: 0, duration: entry.draft.ticks, ease: 'linear' }]
        break
      case 'append':
        if (definition.actions.length) throw new CommandIssue('issue.groupProgrammed', command.offset, { name })
        definition.figures = [...definition.figures, ...command.figures]
        break
      case 'program':
        definition.actions = [...(command.replace ? [] : definition.actions), ...command.actions]
        break
    }
    if (!definition.figures.length) throw new CommandIssue('issue.groupEmpty', command.offset, { name })
    const preview = drawing(definition, resolver, programs)
    if (!command.dryrun) {
      entry.command = { ...definition, actions: preview.actions }
      entry.preview = preview
    }
  }

  function applyControl(command: Extract<LocalOperation, { kind: 'control' }>) {
    const { op, name, dryrun } = command
    if (command.target === 'group') {
      if (op === 'delete') return remove(named, name, dryrun)
      for (const key of matches(named, name)) {
        const group = named.get(key)!
        if (!dryrun) {
          group.command = { ...group.command, figures: [], actions: [] }
          group.preview = undefined
          group.draft = undefined
        }
      }
      notify('notice.cleared')
    } else if (command.target === 'template') remove(templates, name, dryrun)
    else if (op === 'start' || op === 'burst') {
      const emitter = requireName(emitters, name)
      if (op === 'start' && emitter.instances.some(({ command, stopped }) => command.action === 'start' && !stopped)) {
        throw new CommandIssue('issue.localExists', command.offset, { name })
      }
      const fields = new Map(emitter.declaration.fields)
      fields.set(op, { from: offset + command.offset, to: offset + command.offset + op.length })
      const instance = { ...emitter.declaration, action: op, mode: command.mode ?? 'standard', replacement: command.replacement, fields }
      validateUvGridMode(instance, command.offset)
      if (instance.mode === 'synced') validateSyncedSources()
      const replacement = prepareReplacement({ ...instance, origin: resolveAnchor(instance, new Set([name])) })
      if (dryrun) {
        if (!replacement) emission(instance, resolver)
      } else {
        replacement?.()
        emitter.instances.push({ command: instance, operations: [] })
      }
    } else if (op === 'delete') {
      const keys = new Set(matches(emitters, name))
      for (const [key, emitter] of emitters) {
        if (!keys.has(key) && emitter.declaration.parent && keys.has(emitter.declaration.parent)) {
          throw new CommandIssue('issue.emitterLink', command.offset, { name: emitter.declaration.parent })
        }
      }
      remove(emitters, name, dryrun)
    } else if (op === 'stop') {
      for (const key of matches(emitters, name)) if (!dryrun) for (const instance of emitters.get(key)!.instances) {
        instance.stopped = true
      }
      notify('notice.named', { name })
    } else {
      for (const key of matches(emitters, name)) if (!dryrun) emitters.get(key)!.instances = []
      notify('notice.cleared')
    }
  }

  function matches(map: ReadonlyMap<string, unknown>, name: string) {
    if (!name.includes('*') && !name.includes('?')) {
      if (!map.has(name)) throw new CommandIssue('issue.localName', 0, { name })
      return [name]
    }
    const regex = new RegExp('^' + name.replace(/[.]/g, '\\.').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
    return [...map.keys()].filter(id => regex.test(id))
  }

  function remove(map: Map<string, unknown>, name: string, dryrun: boolean) {
    const keys = matches(map, name)
    if (!dryrun) keys.forEach(key => map.delete(key))
    notify('notice.removed', { count: keys.length })
  }
}

function rethrowAt(error: unknown, start: number): never {
  if (error instanceof CommandIssue) throw new CommandIssue(error.key, error.offset + start, error.args, error.kind)
  throw error
}
