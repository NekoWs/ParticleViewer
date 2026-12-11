import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFormula, FormulaSlotLayout, setFormulaVariable, type Variables } from '../src/command/formula.ts'

test('compiled formulas evaluate only the needed branches in order', () => {
  const reads: string[] = []
  const vars: Variables = {
    get subject() { reads.push('subject'); return 2 },
    get label() { reads.push('label'); return 2.0000001 },
    get left() { reads.push('left'); return 3 },
    get right() { reads.push('right'); return 4 },
    get skipped(): number { throw new Error('Unexpected formula input') },
  }
  const formula = compileFormula('when (subject) { label -> vec3(false && skipped, left || skipped, true ? right : skipped); ' +
    'skipped -> skipped; else -> skipped }')
  assert.deepEqual(formula(vars), [false, 3, 4])
  assert.deepEqual(reads, ['subject', 'label', 'left', 'right'])
  assert.ok(Number.isNaN(compileFormula('42[skipped]')(vars)))
})

test('compiled formulas keep qualified lookup priority and fall back to earlier paths', () => {
  const vars: Variables = { sample: { pos: { x: 2 } }, 'sample.pos': { x: 3 }, 'sample.pos.x': 4 }
  setFormulaVariable(vars, 'sample', 5)
  const formula = compileFormula('[sample, sample.pos.x]', undefined, undefined, undefined, true)
  assert.deepEqual(formula(vars), [5, 4])
  delete vars['sample.pos.x']
  assert.deepEqual(formula(vars), [5, 2])
  const partial: Variables = { sample: { pos: {} }, 'sample.pos': { x: 3 } }
  setFormulaVariable(partial, 'sample', 5)
  assert.deepEqual(formula(partial), [5, 3])
})

test('compiled formulas preserve operators, vector broadcasts and quoted text', () => {
  const text = JSON.stringify('"\\\n\u2028{}${i}')
  assert.deepEqual(compileFormula('(2 ^ 3 ^ 2 - 5 - 2) + (true ? [1, +x, -x] : 0)')({ x: 3 }), [506, 508, 502])
  assert.equal(compileFormula(`when (${text}) { ${text} -> ${text}; else -> "" }`)({}), JSON.parse(text))
  assert.ok(Object.is(compileFormula('x * 0')({ x: -3 }), -0))
  assert.ok(Object.is(compileFormula('-x')({ x: 0 }), 0))
  assert.throws(() => compileFormula('x.constructor'), { key: 'issue.formula', offset: 2 })
})

test('long left-associative expressions compile and run without walking a deep call stack', () => {
  const source = 'x' + ' + 1'.repeat(8000)
  assert.equal(compileFormula(source)({ x: 2 }), 8002)
})

test('slot JIT writes fixed vector results into caller storage with ordinary Number semantics', () => {
  const formula = compileFormula('mix(vec3(vec2(x).y, sin(x), x * 0), rgb(1, 2, 3), t) + vec3(0.2)')
  const slots = new FormulaSlotLayout(new Set(['x', 't']))
  const output: [number, number, number] = [0, 0, 0]
  const borrowed = slots.bindVectorOutput(formula, output)!
  for (const vars of [{ x: -3, t: 0 }, { x: 2.51, t: 0.723 }, { x: Infinity, t: 0.5 }]) {
    const expected = formula(vars)
    assert.equal(borrowed(slots.attach(vars)), output)
    assert.deepEqual(output, expected)
  }
  assert.equal(slots.bindVectorOutput(compileFormula('vec3(false, 1, 2)'), output), undefined)
})

test('vector rotation kernels keep each formula’s constants, functions and output storage', () => {
  const slots = new FormulaSlotLayout(new Set(['x']))
  const formulas = [
    compileFormula('vec3(x, 2, -3).rotateX(sin(x)).rotateY(0.2).rotateZ(x)'),
    compileFormula('vec3(x, 5, -7).rotateX(cos(x)).rotateY(0.3).rotateZ(x)'),
  ]
  const buffers: [number, number, number][] = [[0, 0, 0], [0, 0, 0]]
  const kernels = formulas.map((formula, i) => slots.bindVectorOutput(formula, buffers[i])!)
  for (const vars of [{ x: 0 }, { x: 1.234 }, { x: Math.PI }, { x: -0 }]) {
    for (const [index, kernel] of kernels.entries()) {
      assert.equal(kernel(slots.attach(vars)), buffers[index])
      assert.deepEqual(buffers[index], formulas[index](vars))
    }
  }
})

test('polar and spherical constructors keep the same coordinates in the slot compiler', () => {
  const slots = new FormulaSlotLayout(new Set(['r', 'theta', 'elevation']))
  const vars = { r: 2, theta: Math.PI / 2, elevation: Math.PI / 6 }
  for (const [source, cartesian] of [
    ['polar(r, theta)', 'vec3(r*cos(theta), 0, r*sin(theta))'],
    ['math.polar(r, theta, elevation)', 'vec3(r*cos(theta), elevation, r*sin(theta))'],
    ['math.spherical(r, theta, elevation)', 'vec3(r*cos(elevation)*cos(theta), r*sin(elevation), r*cos(elevation)*sin(theta))'],
  ]) {
    const formula = compileFormula(source)
    const output: [number, number, number] = [0, 0, 0]
    const borrowed = slots.bindVectorOutput(formula, output)!
    const expected = compileFormula(cartesian)(vars)
    assert.deepEqual(formula(vars), expected)
    assert.equal(borrowed(slots.attach(vars)), output)
    assert.deepEqual(output, expected)
  }
  for (const invalid of ['polar(2)', 'polar(2, 0, 3, 4)', 'spherical(2, 0)', 'math.spherical(2, 0, 0, 1)']) {
    assert.throws(() => compileFormula(invalid), { key: 'issue.formula' })
  }
})

test('compose slots keep dynamic string results and inherited paint bindings across samples', async () => {
  const { parseCommand } = await import('../src/command/parse.ts')
  const { createPreview } = await import('../src/preview/create-preview.ts')
  const { command, issue } = parseCommand(`pdraw particle compose slots at ~ ~ ~ {
    let x = sample.u;
    let label = ease_linear("x", 1, 0);
    look { alpha = x; }
    repeat 2 as row {
      let x = 2 + row.index;
      draw curve vec3(label == "xNaN" ? x : 0, sample.ordinal, 0) render points samples 2;
    }
  }`)
  assert.ok(command, JSON.stringify(issue))
  const model = createPreview(command)
  for (const time of [0, 1, 0]) {
    const points = model.frame(time).points
    assert.deepEqual(points.map(point => [point.position[0] - model.anchor[0], point.position[1], point.color[3]]),
      [[2, 0, 0], [2, 1, 1], [3, 0, 0], [3, 1, 1]])
  }
})
