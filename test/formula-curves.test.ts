import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFormulaDraft, formulaAt, parseCommand } from '../src/command/parse.ts'
import { formulaParameters, sampleFormula } from '../src/command/formula-curves.ts'

test('the formula inspector uses the command expression program and groups component and intermediate curves', () => {
  const source = '/pdraw draw circle\nthen expression local 40\n"u=i/max(1,n-1); pos=vec3(6*u-3,sin(t/100),0); color=color(u,0.8,1,0.9); scale=2"'
  const formula = formulaAt(source, source.indexOf('sin'))!
  const layout = formulaParameters(formula, 150, 160)
  assert.deepEqual(layout.axes, ['t', 'i', 'n'])
  assert.equal(layout.parameters.find(parameter => parameter.name === 't')?.value, 150)
  const curves = sampleFormula(formula, 'i', 0, 4, { t: 0, n: 5 }, 5)
  assert.deepEqual(curves.series.find(series => series.name === 'pos.x')?.values, [-3, -1.5, 0, 1.5, 3])
  assert.deepEqual(curves.series.find(series => series.name === 'color.r')?.values, [0, .25, .5, .75, 1])
  assert.deepEqual(curves.series.find(series => series.name === 'u')?.values, [0, .25, .5, .75, 1])
  assert.deepEqual(curves.series.find(series => series.name === 'scale')?.values, [2, 2, 2, 2, 2])
})

test('formula positions resolve in multi-command input and non-finite samples remain gaps', () => {
  const source = '/pdraw draw dot\n/pdraw draw expr count 3 "vec3(1/(u-0.5),u,0)"'
  const formula = formulaAt(source, source.indexOf('1/('))!
  assert.equal(formula.from, source.indexOf('"'))
  const curves = sampleFormula(formula, 'u', 0, 1, { n: 3 }, 3)
  assert.deepEqual(curves.series[0].values, [-2, null, 2])
  assert.deepEqual(curves.series[1].values, [0, .5, 1])
  assert.equal(formulaAt(source, source.indexOf('count')), undefined)
})

test('formula edits preview in their command context and replace only the targeted argument', () => {
  const source = '/pdraw draw dot\n/pdraw draw circle then expression local 4 pos=vec3(i,0,0)\n/pdraw draw dot'
  const original = formulaAt(source, source.indexOf('vec3'))!
  const invalid = compileFormulaDraft(source, original, 'pos=vec3(')
  assert.equal(invalid.formula?.evaluate, undefined)
  assert.equal(invalid.issue?.kind, 'error')
  const text = 'pos=vec3(2*i,0,0);\nscale=2'
  const draft = compileFormulaDraft(source, original, text)
  assert.equal(draft.formula?.source, text)
  assert.deepEqual(draft.formula?.evaluate?.({ i: 3 }), { pos: [6, 0, 0], scale: 2 })
  const updated = source.slice(0, original.from) + draft.insert + source.slice(original.to)
  assert.equal(updated, '/pdraw draw dot\n/pdraw draw circle then expression local 4 "pos=vec3(2*i,0,0);\\nscale=2"\n/pdraw draw dot')
  assert.equal(parseCommand(updated).issue, undefined)
  const quoted = compileFormulaDraft(updated, draft.formula!, 'pos=vec3(i,0,0) /* "draft" */')
  assert.equal(quoted.formula?.source, 'pos=vec3(i,0,0) /* "draft" */')
  assert.ok(quoted.formula?.evaluate)
})
