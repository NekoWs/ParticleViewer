import { appearance } from '../presets/appearance.ts'
import { choreography } from '../presets/choreography.ts'
import { emitters } from '../presets/emitters.ts'
import { geometry } from '../presets/geometry.ts'
import { morphs } from '../presets/morphs.ts'

export const exampleGroups = [
  { id: 'geometry', entries: geometry },
  { id: 'appearance', entries: appearance },
  { id: 'choreography', entries: choreography },
  { id: 'emitters', entries: emitters },
  { id: 'morphs', entries: morphs },
] as const

export type Example = typeof exampleGroups[number]['entries'][number]
export type ExampleId = Example['id']
export const examples = exampleGroups.flatMap<Example>(group => group.entries)
