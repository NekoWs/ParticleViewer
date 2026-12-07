import { project } from './project.ts'
import { armillaryRails, armillaryMarks, armillaryStars, armillaryTails, armillaryCore, armillaryField } from './armillary-compose.ts'

// Adapted from the ParticleDrawing Armillary GPU HD data pack.
export const armillary = project('armillary', [
  {
    id: 'rings', poster: 28,
    source: armillaryRails,
  },
  {
    id: 'ticks', poster: 31,
    source: armillaryMarks,
  },
  {
    id: 'stars', poster: 31,
    source: armillaryStars,
  },
  {
    id: 'tails', poster: 34,
    source: armillaryTails,
  },
  {
    id: 'core', poster: 28,
    source: armillaryCore,
  },
  {
    id: 'field', poster: 41,
    source: armillaryField,
  },
])
