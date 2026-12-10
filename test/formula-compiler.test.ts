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
