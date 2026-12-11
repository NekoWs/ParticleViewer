import assert from 'node:assert/strict'
import test from 'node:test'
import { formulaDraftCompletion } from '../src/command/completion.ts'
import { compileFormulaDraft, formulaAt, parseCommand } from '../src/command/parse.ts'

function editor(source: string, original: string) {
  assert.equal(parseCommand(source).issue, undefined)
  const formula = formulaAt(source, source.indexOf(original))
  assert.ok(formula)
  return (marked: string, explicit = false) => {
    const caret = marked.indexOf('|')
    assert.ok(caret >= 0)
    return formulaDraftCompletion(source, formula, marked.replace('|', ''), caret, explicit)
  }
}

test('ordinary formula drafts complete the shared bare and math-qualified helpers', () => {
  const source = '/pdraw particle emitter wave sample count 3 spawn "vec3(0,0,0)" burst'
  const complete = editor(source, 'vec3')
  for (const name of ['hypot', 'length', 'distance', 'hsv', 'bezier', 'rgb', 'mix']) {
    for (const namespace of ['', 'math.']) {
      const completion = complete(namespace + name.slice(0, 2) + '|' + name.slice(2))!
      assert.equal(completion.from, namespace.length)
      assert.equal(completion.to, namespace.length + name.length)
      assert.equal(completion.options.find(option => option.label === namespace + name)?.insert, name)
    }
  }
})

test('compose completions follow the draw scope and use draft ranges for members', () => {
  const source = `/pdraw particle compose wave at ~ ~ ~ {
    path circle radius (2)
    repeat 2 as ring {
      let rise = ring.index + 1
      draw path from (0) to (1) offset local.y (path.u + rise) render ribbon samples 4
    }
    draw circle radius (3.75) render points samples 2
  }`
  const complete = editor(source, 'path.u + rise')
  const member = complete('sin(\nring /* turn */ .i|ndex +')
  assert.equal(member?.from, 'sin(\nring /* turn */ .'.length)
  assert.equal(member?.to, 'sin(\nring /* turn */ .index'.length)
  assert.equal(member?.options.find(option => option.label === 'ring.index')?.insert, 'index')
  assert.deepEqual(complete('ring.|count')?.options.map(option => option.label), ['ring.index', 'ring.u', 'ring.count'])
  assert.deepEqual(complete('path.|')?.options.map(option => option.label), ['path.u'])
  assert.deepEqual(complete('sample.co|')?.options.map(option => option.label), ['sample.count'])
  assert.equal(complete('time.m|')?.options[0].label, 'time.ms')
  assert.equal(complete('ri|')?.options.some(option => option.label === 'rise'), true)
  assert.equal(editor(source, '3.75')('ring.|'), undefined)
  assert.equal(editor(source, 'ring.index')('ris|'), undefined)
})

test('phased completions honor init, state, and phase-local lets', () => {
  const source = `/pdraw particle emitter phased at ~ ~ ~ {
    emit burst count 2
    init { let rating = rand01(4); pos.y = rating; }
    state { speed = rating; }
    tick { let stride = speed + 2; speed = stride; }
    frame { pos.y = speed + rating + sample.u; }
  }`
  const frame = editor(source, 'speed + rating')
  assert.equal(frame('spe|')?.options[0].label, 'speed')
  assert.equal(frame('rati|')?.options[0].label, 'rating')
  assert.ok(frame('ran|')?.options.some(option => option.label === 'rand01'))
  assert.equal(frame('stri|'), undefined)
  assert.equal(frame('sample.u|v.')?.options[0].label, 'sample.u')
  assert.equal(editor(source, 'rand01(4)')('spe|'), undefined)
  assert.equal(editor(source, 'stride;')('stri|')?.options[0].label, 'stride')
})

test('legacy formula programs complete prior draft locals and skip comments and strings', () => {
  const draw = editor('/pdraw draw circle then variable set radius 2 then expression local 4 "pos=vec3(i,t,0)"', 'vec3')
  assert.equal(draw('radiusLocal=2;\npos=vec3(radiusL|,')?.options[0].label, 'radiusLocal')
  assert.ok(draw('pos=vec3(rad|')?.options.some(option => option.label === 'radius'))
  assert.equal(draw('pos=vec3(si|n(')?.options.some(option => option.insert === 'sin'), true)
  assert.equal(draw('pos=vec3(1 /* si|', true), undefined)
  assert.equal(draw('pos=vec3("si|', true), undefined)
  assert.equal(draw('pos=vec3(1 // si|', true), undefined)
  assert.equal(draw('pos=vec3(1 + |'), undefined)
  assert.ok(draw('pos=vec3(1 + |', true)?.options.some(option => option.label === 'PI'))
  assert.equal(draw('pos=vec3(sample.ind|')?.options[0].label, 'sample.index')

  const emitter = editor('/pdraw particle emitter demo with variable phaseAdvance 1 let radius "u" spawn set y "radius"', '"radius"')
  assert.equal(emitter('phaseA|')?.options[0].label, 'phaseAdvance')
  assert.equal(emitter('radi|')?.options[0].label, 'radius')
  assert.equal(emitter('sample.local|')?.options[0].label, 'sample.localIndex')
  assert.equal(emitter('sample.ind|')?.options[0].label, 'sample.index')
  assert.equal(emitter('sample.ord|')?.options[0].label, 'sample.ordinal')
})

test('placeholder completions replace raw names and braces without using expanded offsets', () => {
  const source = '/pdraw draw dot\n/pdraw particle template wave param angle "t/100" param height 3\n' +
    'let shift "sin({angle})+{height}" spawn set y "shift" dryrun'
  const complete = editor(source, 'sin(')
  const match = complete('sin(\n{an|gle}) +')
  assert.equal(match?.from, 5)
  assert.equal(match?.to, 12)
  assert.equal(match?.options[0].insert, '{angle}')
  const incomplete = 'cos(\n{an'
  const completion = complete(incomplete + '|')!
  const draft = incomplete.slice(0, completion.from) + completion.options[0].insert + ')'
  const formula = formulaAt(source, source.indexOf('sin'))!
  assert.equal(compileFormulaDraft(source, formula, draft).formula?.evaluate?.({ t: 0 }), 1)
})

test('nested drawing expressions inherit earlier action variables while branch conditions use their own scope', () => {
  const source = '/pdraw draw circle then variable set radius 2 ' +
    'then if "n > 1" then repeat 2 then expression local 4 "pos=vec3(radius,i,0)" end end'
  assert.equal(editor(source, 'vec3')('pos=vec3(radi|')?.options[0].label, 'radius')
  assert.equal(editor(source, 'n > 1')('radi|'), undefined)
})
