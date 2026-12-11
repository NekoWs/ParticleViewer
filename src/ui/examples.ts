import { basics } from '../presets/basics.ts'
import { compose } from '../presets/compose.ts'
import { emitter } from '../presets/emitter.ts'
import { showcase } from '../presets/showcase.ts'
import type { Example } from '../presets/project.ts'

export type { Example }
export type ExampleId = Example['id']
export const exampleGroups = [basics, compose, emitter, showcase]
export const examples = exampleGroups.flatMap(project => project.entries)
