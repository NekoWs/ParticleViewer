import { armillary } from '../presets/armillary.ts'
import { gravity } from '../presets/gravity.ts'
import { molten } from '../presets/molten.ts'
import { prism } from '../presets/prism.ts'
import { supernova } from '../presets/supernova.ts'
import type { Example } from '../presets/project.ts'

export type { Example }
export type ExampleId = Example['id']
export const exampleGroups = [armillary, supernova, gravity, prism, molten]
export const examples = exampleGroups.flatMap(project => project.entries)
