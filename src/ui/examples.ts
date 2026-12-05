import { appearance } from '../presets/appearance.ts'
import { choreography } from '../presets/choreography.ts'
import { emitters } from '../presets/emitters.ts'
import { fields } from '../presets/fields.ts'
import { geometry } from '../presets/geometry.ts'
import { morphs } from '../presets/morphs.ts'
import { pointsets } from '../presets/pointsets.ts'
import { runtime } from '../presets/runtime.ts'
import { scripts } from '../presets/scripts.ts'

export const exampleGroups = [
  { id: 'geometry', entries: geometry },
  { id: 'appearance', entries: appearance },
  { id: 'choreography', entries: choreography },
  { id: 'emitters', entries: emitters },
  { id: 'morphs', entries: morphs },
  { id: 'pointsets', entries: pointsets },
  { id: 'fields', entries: fields },
  { id: 'scripts', entries: scripts },
  { id: 'runtime', entries: runtime },
] as const

export type Example = typeof exampleGroups[number]['entries'][number]
export type ExampleId = Example['id']
export const examples = exampleGroups.flatMap<Example>(group => group.entries)
