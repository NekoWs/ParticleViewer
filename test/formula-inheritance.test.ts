import assert from 'node:assert/strict'
import test from 'node:test'
import { formulaDraftCompletion } from '../src/command/completion.ts'
import { formulaAt, parseCommand } from '../src/command/parse.ts'

function complete(source: string, original: string, draft: string) {
  assert.equal(parseCommand(source).issue, undefined)
  const originalPosition = source.indexOf(original)
  assert.ok(originalPosition >= 0)
  const formula = formulaAt(source, originalPosition)
  assert.ok(formula, original)
  return formulaDraftCompletion(source, formula, draft, draft.length)?.options.map(option => option.label) ?? []
}

test('use overrides see template variables after substituting caller arguments', () => {
  const script = `/pdraw particle template wave param label defaultLabel param phase 3
    with variable {label} 1 let height "u + {phase}"
/pdraw particle use wave as left arg label callerLabel arg phase 4
    spawn set y "height * {phase}"`
  assert.deepEqual(complete(script, 'height *', 'callerL'), ['callerLabel'])
  assert.deepEqual(complete(script, 'height *', 'defaultL'), [])
  assert.deepEqual(complete(script, 'height *', 'heig'), ['height'])
  assert.deepEqual(complete(script, 'height *', 'height * {ph'), ['{phase}'])
})

test('named edits see current declaration and earlier templates retain their snapshot', () => {
  const script = `/pdraw particle emitter base let original "1" with variable pace 2
/pdraw particle template saved from emitter base
/pdraw particle emitter edit base without let let replacement "2" move set y "replacement + pace"
/pdraw particle use saved as snapshot move set y "original + pace"
/pdraw particle emitter edit base move set x "replacement - pace"
/pdraw particle emitter edit base without let move set z "0.125"`
  assert.deepEqual(complete(script, 'replacement +', 'pac'), ['pace'])
  assert.deepEqual(complete(script, 'original +', 'origi'), ['original'])
  assert.deepEqual(complete(script, 'original +', 'replac'), [])
  assert.deepEqual(complete(script, 'replacement -', 'replac'), ['replacement'])
  assert.deepEqual(complete(script, '0.125', 'replac'), [])
})

test('particle operations use exact declaration scopes and group intersections', () => {
  const script = `/pdraw particle emitter first with group swarm with variable sharedValue 1 let firstOnly "2" burst
/pdraw particle emitter second with group swarm with state sharedValue 2 let secondOnly "3" burst
/pdraw particle emitter apply first where "i > 0"
/pdraw particle emitter motion first set x "i + 1" where "i < 2"
/pdraw particle emitter motion group swarm { velocity.y = i + 5 } where "i <= 3"`
  assert.deepEqual(complete(script, 'i > 0', 'firstO'), ['firstOnly'])
  assert.deepEqual(complete(script, 'i + 1', 'firstO'), ['firstOnly'])
  assert.deepEqual(complete(script, 'i < 2', 'sharedV'), ['sharedValue'])
  assert.deepEqual(complete(script, 'i + 5', 'sharedV'), ['sharedValue'])
  assert.deepEqual(complete(script, 'i <= 3', 'firstO'), [])
  assert.deepEqual(complete(script, 'i <= 3', 'secondO'), [])
})

test('phased particle operations see per-particle state and init constants', () => {
  const script = `/pdraw particle emitter phased at ~ ~ ~ {
    emit burst count 2
    init { let seeded = 2; }
    state { advance = 0; }
    tick { let localSpeed = 1; advance = localSpeed; }
  }
/pdraw particle emitter remove_selected phased where "i > 0"`
  assert.deepEqual(complete(script, 'i > 0', 'seede'), ['seeded'])
  assert.deepEqual(complete(script, 'i > 0', 'advan'), ['advance'])
  assert.deepEqual(complete(script, 'i > 0', 'time.m'), ['time.ms'])
  assert.deepEqual(complete(script, 'i > 0', 'sample.in'), ['sample.index'])
  assert.deepEqual(complete(script, 'i > 0', 'localS'), [])
  assert.deepEqual(complete(script, 'i > 0', 'rand0'), [])
})

test('inheritance ignores dry runs, deletions, and later declarations', () => {
  const script = `/pdraw particle emitter kept with variable originalValue 1
/pdraw particle emitter edit kept with variable dryValue 2 dryrun
/pdraw particle clear emitter kept
/pdraw particle emitter motion kept set x "0.125"
/pdraw particle emitter removed with variable deletedValue 3
/pdraw particle delete emitter remo?ed
/pdraw particle emitter apply removed where "i > 2"
/pdraw particle emitter apply later where "i > 3"
/pdraw particle emitter later with variable futureValue 4`
  assert.deepEqual(complete(script, '0.125', 'originalV'), ['originalValue'])
  assert.deepEqual(complete(script, '0.125', 'dryV'), [])
  assert.deepEqual(complete(script, 'i > 2', 'deletedV'), [])
  assert.deepEqual(complete(script, 'i > 3', 'futureV'), [])
})
