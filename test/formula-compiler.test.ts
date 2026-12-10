import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFormula, setFormulaVariable, type Variables } from '../src/command/formula.ts'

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
