import { readLook, type Look } from './appearance.ts'
import { parseEmitter, type EmitterCommand } from './emitter.ts'
import { evaluateFormula, readInlineFormula, type Formula, type Variables } from './formula.ts'
import { CommandInput, CommandIssue, MAX_PARTICLES, type Vec3 } from './input.ts'

type Plane = 'xz' | 'xy' | 'yz'
type Axis = 'x' | 'y' | 'z'
type OffsetAxis = Axis | 'radial' | 'normal' | 'tangent'
type ColorField = 'color' | 'alpha' | 'scale'
type Binding = { name: string; formula: Formula }
type Circle = { kind: 'circle'; plane: Plane; radius: Formula }
type Shape = Circle | { kind: 'curve'; position: Formula } | { kind: 'radial'; start: Formula; end: Formula }
type Copy = { count: number; name: string; guide?: Circle; phase?: Formula }
type Rotation = { axis: Axis; angle: Formula }
type Paint = { look: Look; lets: Binding[]; fields: Partial<Record<ColorField, Formula>> }
type Draw = { shape: Shape; offsets: [OffsetAxis, Formula][]; samples: number; ribbon: boolean; at: number }
type Scope = { lets: Binding[]; copy?: Copy; rotations: Rotation[]; guide?: Circle; paint?: Paint; children: (Scope | Draw)[] }
type Frame = { radial: Vec3; normal: Vec3; tangent: Vec3 }
export type ComposeCommand = { kind: 'compose'; name: string; dryrun: boolean; emitters: EmitterCommand[]; separators: number[] }

const MAX_DEPTH = 12
const MAX_DRAWS = 32
const rootNames = ['i', 'n', 'u', 't', 'dt', 'time', 'sample', 'age', 'life', 'progress', 'pos', 'initial', 'seed',
  'velocity', 'acceleration', 'color', 'scale', 'glow', 'light', 'world', 'field']
const scopeWords = ['let', 'repeat', 'transform', 'path', 'along', 'draw', 'look']
const lookWords = ['let', 'color', 'alpha', 'scale', 'texture', 'style', 'size', 'glow'] as const
const numericNames = /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i
const separator = /[;\r\n]/
const safeIdentifier = /^(?!__proto__$|constructor$|prototype$)[A-Za-z_]\w*$/
const expressionTokens = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[()\[\]{};\r\n]/g

export function parseCompose(input: CommandInput, warnings: Set<string>): ComposeCommand {
  const source = input.source
  const name = input.name()
  input.expect('at')
  const origin = input.position()
  const separators: number[] = []
  let life = 80, drawings = 0
  const root = block(new Set(rootNames), 0)
  const dryrun = input.finish()
  const emitters: EmitterCommand[] = []
  let total = 0
  collect(root, [], 1)
  if (!emitters.length) input.fail('issue.expected', { label: 'draw' })
  return { kind: 'compose', name, dryrun, emitters, separators }

  function block(names: Set<string>, depth: number, copy?: Copy, inheritedGuide?: Circle, attached = false): Scope {
    if (depth > MAX_DEPTH) input.fail('issue.range', { label: 'compose depth', min: 0, max: MAX_DEPTH }, input.cursor)
    symbol('{')
    const allNames = new Set([...names, ...localBindings()])
    const item: Scope = { lets: [], children: [], rotations: [], copy }
    const used = new Set<string>()
    let guide = inheritedGuide
    for (;;) {
      breaks()
      if (accept('}')) return item
      const word = choose(depth === 0 ? [...scopeWords, 'life', 'burst'] : scopeWords)
      const at = input.last
      switch (word) {
        case 'let': item.lets.push(binding(names, used)); break
        case 'repeat':
        case 'along': {
          let path: Circle | undefined
          if (word === 'along') {
            take('path')
            take('count')
            path = guide ?? input.fail('issue.expected', { label: 'path circle' }, at)
          }
          const count = integer('count', 1, MAX_PARTICLES)
          take('as')
          const id = bindName(allNames)
          const withAlias = new Set([...allNames, id])
          const phase = path && matches('phase') ? (take('phase'), parens(withAlias)) : undefined
          item.children.push(block(withAlias, depth + 1, { count, name: id, guide: path, phase }, guide, attached || Boolean(path)))
          break
        }
        case 'transform':
          once(used, word, at)
          do {
            const axis = choose(['rotate_x', 'rotate_y', 'rotate_z']).at(-1) as Axis
            item.rotations.push({ axis, angle: parens(allNames) })
            if (item.rotations.length > 16) input.fail('issue.range', { label: 'transform', min: 1, max: 16 }, at)
            if (!accept(',')) break
            take('then')
          } while (true)
          break
        case 'path':
          once(used, word, at)
          take('circle')
          item.guide = guide = circle(allNames)
          break
        case 'draw': {
          if (++drawings > MAX_DRAWS) input.fail('issue.range', { label: 'draw', min: 1, max: MAX_DRAWS }, at)
          const primitive = choose(['circle', 'curve', 'line'])
          let shape: Shape
          if (primitive === 'circle') shape = circle(allNames)
          else if (primitive === 'curve') shape = { kind: 'curve', position: parens(allNames) }
          else {
            take('radial')
            if (!attached) input.fail('issue.expected', { label: 'along path' }, at)
            take('from')
            const start = scalar(allNames)
            take('to')
            shape = { kind: 'radial', start, end: scalar(allNames) }
          }
          const offsets: Draw['offsets'] = []
          while (matches('offset')) {
            take('offset')
            const field = choose(['local.x', 'local.y', 'local.z', 'local.radial', 'local.normal', 'local.tangent'])
            const axis = field.slice(6) as OffsetAxis
            if (axis.length > 1 && shape.kind !== 'circle' && !attached) {
              input.fail('issue.expected', { label: 'circle or along path' })
            }
            offsets.push([axis, parens(allNames)])
          }
          take('render')
          const ribbon = choose(['ribbon', 'points']) === 'ribbon'
          take('samples')
          const samples = integer('samples', ribbon ? 2 : 1, MAX_PARTICLES)
          if (matches('seam')) {
            take('seam'); take('duplicate')
            if (shape.kind !== 'circle') input.fail('issue.option', { label: 'seam duplicate' })
          }
          item.children.push({ shape, offsets, samples, ribbon, at })
          break
        }
        case 'look':
          once(used, word, at)
          item.paint = paint(new Set(allNames))
          break
        case 'life':
          once(used, word, at)
          life = integer('life', 1, 1_000_000)
          break
        case 'burst':
          once(used, word, at)
          take('instanced')
          break
      }
      endStatement()
    }
    function circle(scope: Set<string>): Circle {
      const plane = matches('plane') ? (take('plane'), choose(['xz', 'xy', 'yz'])) : 'xz'
      take('radius')
      return { kind: 'circle', plane, radius: parens(scope) }
    }
  }

  function paint(names: Set<string>): Paint {
    const p: Paint = { look: {}, lets: [], fields: {} }
    const used = new Set<string>()
    symbol('{')
    const allNames = new Set([...names, ...localBindings()])
    for (;;) {
      breaks()
      if (accept('}')) return p
      const key = choose(lookWords)
      const at = input.last
      if (key === 'let') p.lets.push(binding(names, used))
      else {
        once(used, key, at)
        if (key === 'color' || key === 'alpha' || key === 'scale') {
          symbol('=')
          p.fields[key] = untilBreak(allNames, key)
        } else if (key === 'glow') {
          const mode = choose(['additive', 'normal', 'none'])
          p.look.glow = mode !== 'none'
          p.look.additive = mode === 'additive'
        } else {
          if (key === 'texture' && p.look.style || key === 'style' && p.look.texture) {
            input.fail('issue.duplicate', { label: 'texture/style' }, at)
          }
          const from = input.cursor
          const to = limit(from)
          const parameter = new CommandInput(key + ' ' + source.slice(from, to))
          try {
            const result = readLook(parameter, warnings, 'emitter')
            if (!parameter.done) {
              throw new CommandIssue('issue.unexpected', parameter.cursor, { token: parameter.peek() })
            }
            Object.assign(p.look, result)
            input.spans.push(...parameter.spans.filter(span => span.from > key.length)
              .map(span => ({ ...span, from: span.from - key.length - 1 + from, to: span.to - key.length - 1 + from })))
          } catch (error) {
            if (error instanceof CommandIssue) throw new CommandIssue(error.key,
              Math.max(at, from + error.offset - key.length - 1), error.args, error.kind)
            throw error
          }
          input.cursor = to
        }
      }
      endStatement()
    }
  }

  // Geometry/look declarations see all same-scope lets; lets themselves only see earlier lets.
  function localBindings() {
    const declared: string[] = []
    const pattern = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|[()\[\]{}]|\blet[ \t]+([A-Za-z_]\w*)[ \t]*=/g
    let depth = 0
    for (const match of source.slice(input.cursor).matchAll(pattern)) {
      const token = match[0]
      if (!depth && token === '}') break
      if (!depth && match[1]) declared.push(match[1])
      else if (token.length === 1 && '([{'.includes(token)) depth++
      else if (token.length === 1 && ')]}'.includes(token)) depth--
    }
    return declared
  }

  function binding(names: Set<string>, used: Set<string>): Binding {
    const variable = bindName(names, false)
    once(used, 'let ' + variable, input.last)
    symbol('=')
    const formula = untilBreak(names, variable)
    names.add(variable)
    return { name: variable, formula }
  }

  function bindName(names: Set<string>, alias = true) {
    const id = token(alias ? 'scope' : 'variable', 'variable')
    if (!safeIdentifier.test(id) || rootNames.includes(id) || (alias && names.has(id))) {
      input.fail('issue.name', { token: id })
    }
    return id
  }

  function skipSpaces() {
    while (/[ \t]/.test(source[input.cursor] ?? '')) input.cursor++
  }

  function breaks() {
    for (;;) {
      skipSpaces()
      const ch = source[input.cursor] ?? ''
      if (separator.test(ch)) {
        if (ch === '\n') separators.push(input.cursor)
        input.cursor++
      } else if (source.startsWith('//', input.cursor)) {
        const newline = source.indexOf('\n', input.cursor)
        input.cursor = newline < 0 ? source.length : newline
      } else if (source.startsWith('/*', input.cursor)) {
        const closure = source.indexOf('*/', input.cursor + 2)
        if (closure < 0) input.fail('issue.expected', { label: '*/' }, source.length, 'incomplete')
        input.cursor = closure + 2
      } else return
    }
  }

  function endStatement() {
    skipSpaces()
    const ch = source[input.cursor] ?? ''
    if (!ch) input.expectMore('}')
    if (ch === '}' || separator.test(ch) || source.startsWith('//', input.cursor) || source.startsWith('/*', input.cursor)) return
    input.fail('issue.expected', { label: '; or }' }, input.cursor)
  }

  function limit(start: number, closing = false) {
    let depth = 0
    for (const m of source.slice(start).matchAll(expressionTokens)) {
      if (m[0].startsWith('//') || m[0].startsWith('/*') || m[0].startsWith('"')) continue
      const c = m[0]
      if (!depth && (closing ? c === ')' : c === ';' || c === '}' || c === '\n' || c === '\r')) return start + m.index
      if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
    }
    return source.length
  }

  function untilBreak(names: Set<string>, label: string) {
    skipSpaces()
    const from = input.cursor
    const to = limit(from)
    input.cursor = to
    return readInlineFormula(input, from, to, label, names)
  }

  function parens(names: Set<string>) {
    symbol('(')
    const from = input.cursor
    const to = limit(from, true)
    input.cursor = to
    const formula = readInlineFormula(input, from, to, 'arg.formula', names)
    symbol(')')
    return formula
  }

  function scalar(names: Set<string>) {
    if (source[input.skip()] === '(') return parens(names)
    const value = token('arg.number', 'number')
    if (!numericNames.test(value) || !Number.isFinite(Number(value))) input.fail('issue.number', { label: 'arg.number' })
    const n = Number(value)
    return () => n
  }

  function once(used: Set<string>, key: string, at: number) {
    if (used.has(key)) input.fail('issue.duplicate', { label: key }, at)
    used.add(key)
  }

  function peek() {
    return /^[^\s{}();,=]+/.exec(source.slice(input.skip()))?.[0] ?? ''
  }

  function matches(word: string) {
    const saved = input.cursor
    const result = peek() === word
    input.cursor = saved
    return result
  }

  function token(label: string, kind: 'keyword' | 'value' | 'variable' | 'number' = 'keyword') {
    const value = peek()
    if (!value) input.want(label)
    input.last = input.cursor
    input.cursor += value.length
    input.mark(input.last, input.cursor, kind)
    return value
  }

  function choose<T extends string>(choices: readonly T[]): T {
    input.suggest(choices)
    if (!choices.includes(peek() as T)) input.want(choices.join('/'))
    return token(choices.join('/')) as T
  }

  function take(word: string) { choose([word]) }

  function accept(ch: string) {
    const saved = input.cursor
    const at = input.skip()
    if (source[at] !== ch) { input.cursor = saved; return false }
    input.last = at
    input.cursor++
    input.mark(at, at + 1, 'operator')
    return true
  }

  function symbol(ch: string) {
    input.suggest([ch])
    if (!accept(ch)) input.want(ch)
  }

  function integer(label: string, min: number, max: number) {
    const value = token(label, 'number')
    if (!/^\+?\d+$/.test(value)) input.fail('issue.integer', { label })
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < min || n > max) input.fail('issue.range', { label, min, max })
    return n
  }

  function collect(item: Scope, outer: Scope[], count: number) {
    const product = count * (item.copy?.count ?? 1)
    if (product > MAX_PARTICLES) input.fail('issue.range', { label: 'copies', min: 1, max: MAX_PARTICLES })
    const chain = [...outer, item]
    for (const child of item.children) {
      if (!('shape' in child)) collect(child, chain, product)
      else {
        total += product * child.samples
        if (total > MAX_PARTICLES) input.fail('issue.range', { label: 'samples', min: 1, max: MAX_PARTICLES }, child.at)
        const emitterName = emitters.length ? name + '.' + (emitters.length + 1) : name
        emitters.push(lower(child, chain, emitterName, origin, product * child.samples, life, dryrun, warnings))
      }
    }
  }
}

function lower(draw: Draw, chain: Scope[], name: string, origin: Vec3, count: number, life: number,
  dryrun: boolean, warnings: Set<string>): EmitterCommand {
  const base = parseEmitter(new CommandInput(''), warnings, undefined, name)
  const inheritedLook: Look = {}
  for (const { paint } of chain) if (paint) {
    if (paint.look.style) delete inheritedLook.texture
    if (paint.look.texture) delete inheritedLook.style
    Object.assign(inheritedLook, paint.look)
  }
  if (draw.ribbon) {
    if (inheritedLook.additive === false) throw new CommandIssue('issue.option', draw.at, { label: 'ribbon requires glow additive' })
    inheritedLook.additive = true
    inheritedLook.glow = true
  }
  const paintFields = new Map<ColorField, { scope: Scope; formula: Formula }>()
  for (const scope of chain) for (const field of ['color', 'alpha', 'scale'] as const) {
    const formula = scope.paint?.fields[field]
    if (formula) paintFields.set(field, { scope, formula })
  }
  const colorsByScope = new Map<Scope, [ColorField, Formula][]>()
  for (const [field, { scope, formula }] of paintFields) {
    if (!colorsByScope.has(scope)) colorsByScope.set(scope, [])
    colorsByScope.get(scope)!.push([field, formula])
  }
  const guides = chain.filter(scope => scope.guide).map(scope => scope.guide!)
  const guideIndexes = new Map(guides.map((guide, index) => [guide, index]))
  const dimensions = chain.map(scope => scope.copy?.count ?? 1)
  const suffix = draw.samples
  const strides = dimensions.map((_, i) => dimensions.slice(i + 1).reduce((a, b) => a * b, suffix))
  const resultKey = '$composeResult'
  const motion = new Map<string, Formula>([['pos', vars => (vars[resultKey] as Variables).pos]])
  for (const [field] of paintFields) {
    motion.set(field === 'alpha' ? 'color.a' : field, vars => (vars[resultKey] as Variables)[field])
  }
  const compute: Formula = vars => {
    const flat = Number(vars.i)
    const index = flat % draw.samples
    const u = index / Math.max(1, draw.samples - 1)
    const time = Number(vars.t)
    const values: Variables = { ...vars, time: { ms: time, s: time / 1000 }, sample: { index, count: draw.samples, u } }
    const results: Variables = {}
    const guideRadii: number[] = []
    const placements: ({ frame: Frame; radius: number } | undefined)[] = []
    const rotations: ([Axis, number][])[] = []
    for (const [scopeIndex, scope] of chain.entries()) {
      const copy = scope.copy
      if (copy) {
        const ordinal = Math.floor(flat / strides[scopeIndex]) % copy.count
        const u = ordinal / (copy.guide ? copy.count : Math.max(1, copy.count - 1))
        values[copy.name] = { index: ordinal, count: copy.count, u }
        if (copy.guide) {
          const radius = guideRadii[guideIndexes.get(copy.guide)!]
          const phase = copy.phase ? evaluateFormula(copy.phase, values, 'scalar') : 0
          placements[scopeIndex] = { frame: basis(copy.guide.plane, u + phase), radius }
        }
      }
      for (const binding of scope.lets) values[binding.name] = binding.formula(values)
      if (scope.guide) guideRadii[guideIndexes.get(scope.guide)!] = evaluateFormula(scope.guide.radius, values, 'scalar')
      rotations[scopeIndex] = scope.rotations.map(({ axis, angle }) => [axis, evaluateFormula(angle, values, 'scalar')])
      const winningFields = colorsByScope.get(scope)
      if (winningFields) {
        const paintValues = { ...values }
        for (const binding of scope.paint!.lets) paintValues[binding.name] = binding.formula(paintValues)
        for (const [field, formula] of winningFields) results[field] =
          field === 'color' ? evaluateFormula(formula, paintValues, 'vector') : evaluateFormula(formula, paintValues, 'scalar')
      }
    }
    let p: Vec3
    const shape = draw.shape
    const frame = shape.kind === 'circle' ? basis(shape.plane, u) : undefined
    if (shape.kind === 'circle') p = scaled(frame!.radial, evaluateFormula(shape.radius, values, 'scalar'))
    else if (shape.kind === 'curve') p = [...evaluateFormula(shape.position, values, 'vector')]
    else {
      const start = evaluateFormula(shape.start, values, 'scalar')
      const end = evaluateFormula(shape.end, values, 'scalar')
      p = [start + (end - start) * u, 0, 0]
    }
    for (const [axis, fn] of draw.offsets) {
      const delta = evaluateFormula(fn, values, 'scalar')
      if (axis === 'x' || axis === 'y' || axis === 'z') p['xyz'.indexOf(axis)] += delta
      else if (frame) p = sum(p, scaled(frame[axis], delta))
      else p[{ radial: 0, normal: 1, tangent: 2 }[axis]] += delta
    }
    for (let scopeIndex = chain.length - 1; scopeIndex >= 0; scopeIndex--) {
      for (const [axis, angle] of rotations[scopeIndex]) p = rotate(p, axis, angle)
      const placement = placements[scopeIndex]
      if (placement) {
        const { frame: f, radius } = placement
        p = sum(sum(scaled(f.radial, radius + p[0]), scaled(f.normal, p[1])), scaled(f.tangent, p[2]))
      }
    }
    results.pos = p
    return results
  }
  compute.offset = draw.at
  const sourceFormulas = [
    ...chain.flatMap(scope => [
      ...scope.lets.map(binding => binding.formula),
      ...scope.rotations.map(rotation => rotation.angle),
      scope.guide?.radius,
      scope.copy?.phase,
      ...scope.paint?.lets.map(binding => binding.formula) ?? [],
    ]),
    ...[...paintFields.values()].map(x => x.formula),
    ...draw.offsets.map(x => x[1]),
    ...(draw.shape.kind === 'circle' ? [draw.shape.radius] : draw.shape.kind === 'curve'
      ? [draw.shape.position] : [draw.shape.start, draw.shape.end]),
  ]
  if (sourceFormulas.some(formula => formula?.usesRandom)) compute.usesRandom = true
  return { ...base, origin, look: inheritedLook, dryrun, action: 'burst', mode: 'instanced', life,
    sample: { kind: 'count', count }, rate: count, maximum: count, strand: draw.ribbon ? draw.samples : 0,
    lets: new Map([[resultKey, compute]]), birth: motion, motion }
}

function basis(plane: Plane, u: number): Frame {
  const c = Math.cos(2 * Math.PI * u), s = Math.sin(2 * Math.PI * u)
  switch (plane) {
    case 'xy': return { radial: [c, s, 0], normal: [0, 0, 1], tangent: [-s, c, 0] }
    case 'yz': return { radial: [0, c, s], normal: [1, 0, 0], tangent: [0, -s, c] }
    case 'xz': return { radial: [c, 0, s], normal: [0, 1, 0], tangent: [-s, 0, c] }
  }
}

function sum(a: Vec3, b: Vec3): Vec3 { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
function scaled(a: Vec3, n: number): Vec3 { return [a[0] * n, a[1] * n, a[2] * n] }

function rotate([x, y, z]: Vec3, axis: Axis, angle: number): Vec3 {
  const c = Math.cos(angle), s = Math.sin(angle)
  switch (axis) {
    case 'x': return [x, y * c - z * s, y * s + z * c]
    case 'y': return [x * c + z * s, y, z * c - x * s]
    case 'z': return [x * c - y * s, x * s + y * c, z]
  }
}
