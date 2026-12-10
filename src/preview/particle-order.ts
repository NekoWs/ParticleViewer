type DepthSample = { depth: number }
type Entry = DepthSample & { group: Group; index: number }
type Group = {
  through: boolean
  additive: boolean
  collect(entries: Entry[]): void
  write(nextOrder: () => number): void
  writeRun(entries: Entry[], start: number, end: number, nextOrder: () => number): void
}

// Over and additive particles can occlude each other across textures, models and ribbons.
// Merge only consecutive samples with the same material into a draw call.
export class ParticleOrder {
  private readonly groups: Group[] = []

  add<T extends DepthSample>(samples: T[], through: boolean, additive: boolean, write: (samples: T[], nextOrder: () => number) => void) {
    const group: Group = {
      through, additive,
      collect(entries) {
        for (let index = 0; index < samples.length; index++) entries.push({ depth: samples[index].depth, group, index })
      },
      write(nextOrder) {
        if (!additive) samples.sort((a, b) => a.depth - b.depth)
        write(samples, nextOrder)
      },
      writeRun(entries, start, end, nextOrder) {
        const sorted = new Array<T>(end - start)
        for (let i = start; i < end; i++) sorted[i - start] = samples[entries[i].index]
        write(sorted, nextOrder)
      },
    }
    this.groups.push(group)
  }

  flush() {
    let order = 2
    const nextOrder = () => order++
    if (this.groups.length <= 1 || this.groups.every(group => group.additive)) {
      for (const group of this.groups) group.write(nextOrder)
      return
    }
    const entries: Entry[] = []
    for (const group of this.groups) group.collect(entries)
    entries.sort((a, b) => Number(a.group.through) - Number(b.group.through) || a.depth - b.depth)
    for (let start = 0; start < entries.length;) {
      const group = entries[start].group
      let end = start + 1
      while (end < entries.length && entries[end].group === group) end++
      group.writeRun(entries, start, end, nextOrder)
      start = end
    }
  }
}
