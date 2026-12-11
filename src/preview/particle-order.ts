type DepthSample = { depth: number }
type Entry = { sample: DepthSample; group: Group }
type NextOrder = () => number
type Group = {
  samples: DepthSample[]
  through: boolean
  additive: boolean
  writer: (samples: DepthSample[], nextOrder: NextOrder) => void
}

// Over and additive particles can occlude each other across textures, models and ribbons.
// Merge only consecutive samples with the same material into a draw call.
export class ParticleOrder {
  private readonly groups: Group[] = []

  add<T extends DepthSample>(samples: T[], through: boolean, additive: boolean, write: (samples: T[], nextOrder: NextOrder) => void) {
    this.groups.push({
      samples, through, additive,
      // Runs merge only when their groups registered the same writer.
      writer: write as Group['writer'],
    })
  }

  flush() {
    let order = 2
    const nextOrder = () => order++
    if (this.groups.length <= 1 || this.groups.every(group => group.additive)) {
      for (const { samples, additive, writer } of this.groups) {
        if (!additive) samples.sort((a, b) => a.depth - b.depth)
        writer(samples, nextOrder)
      }
      return
    }
    const entries: Entry[] = []
    for (const group of this.groups) {
      for (const sample of group.samples) entries.push({ sample, group })
    }
    entries.sort((a, b) => Number(a.group.through) - Number(b.group.through) || a.sample.depth - b.sample.depth)
    for (let start = 0; start < entries.length;) {
      const { writer } = entries[start].group
      let end = start + 1
      while (end < entries.length && entries[end].group.writer === writer) end++
      const run = new Array<DepthSample>(end - start)
      for (let i = start; i < end; i++) run[i - start] = entries[i].sample
      writer(run, nextOrder)
      start = end
    }
  }
}
