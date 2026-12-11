type DepthSample = { depth: number }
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
  private readonly samples: DepthSample[] = []
  private readonly run: DepthSample[] = []
  private readonly counts = new Uint32Array(256)
  private readonly bits = new DataView(new ArrayBuffer(8))
  private key = new Uint32Array(0)
  private high = new Uint32Array(0)
  private low = new Uint32Array(0)
  private owners = new Uint32Array(0)
  private indices = new Uint32Array(0)
  private scratch = new Uint32Array(0)

  add<T extends DepthSample>(samples: T[], through: boolean, additive: boolean, write: (samples: T[], nextOrder: NextOrder) => void) {
    if (samples.length) this.groups.push({ samples, through, additive, writer: write as Group['writer'] })
  }

  flush() {
    let order = 2
    const nextOrder = () => order++
    try {
      if (!this.groups.length) return
      if (this.groups.length === 1) {
        const { samples, additive, writer } = this.groups[0]
        if (additive || ordered(samples)) {
          writer(samples, nextOrder)
          return
        }
      }
      const length = this.groups.reduce((sum, group) => sum + group.samples.length, 0)
      this.reserve(length)
      if (this.groups.every(group => group.additive)) {
        for (let owner = 0; owner < this.groups.length; owner++) {
          this.append(owner, false)
        }
      } else {
        this.sortPass(false)
        this.sortPass(true)
      }
      for (let start = 0; start < length;) {
        const writer = this.groups[this.owners[this.indices[start]]].writer
        let end = start
        do {
          this.run.push(this.samples[this.indices[end++]])
        } while (end < length && this.groups[this.owners[this.indices[end]]].writer === writer)
        writer(this.run, nextOrder)
        this.run.length = 0
        start = end
      }
    } finally {
      this.samples.length = 0
      this.groups.length = 0
      this.run.length = 0
    }
  }

  private sortPass(through: boolean) {
    // Strict separation is needed because equal depths keep the incoming order.
    let lastOver = -Infinity
    let firstAdditive = Infinity
    if (this.groups.some(group => group.through === through && group.additive)) {
      for (const group of this.groups) {
        if (group.through !== through) continue
        if (group.additive) {
          for (const sample of group.samples) firstAdditive = Math.min(firstAdditive, sample.depth || 0)
        } else {
          for (const sample of group.samples) lastOver = Math.max(lastOver, sample.depth || 0)
        }
      }
    }
    const separateAdditive = lastOver < firstAdditive
    const start = this.samples.length
    for (let owner = 0; owner < this.groups.length; owner++) {
      const group = this.groups[owner]
      if (group.through === through && (!separateAdditive || !group.additive)) this.append(owner, true)
    }
    const end = this.samples.length
    this.radix(this.key, start, end)
    this.refineTies(start, end)
    if (separateAdditive) {
      for (let owner = 0; owner < this.groups.length; owner++) {
        const group = this.groups[owner]
        if (group.through === through && group.additive) this.append(owner, false)
      }
    }
  }

  private append(owner: number, sorted: boolean) {
    for (const sample of this.groups[owner].samples) {
      const index = this.samples.length
      this.samples.push(sample)
      this.owners[index] = owner
      this.indices[index] = index
      if (sorted) {
        this.bits.setFloat32(0, sample.depth || 0)
        const raw = this.bits.getUint32(0)
        this.key[index] = raw ^ (raw >>> 31 ? 0xffffffff : 0x80000000)
      }
    }
  }

  private reserve(length: number) {
    if (this.key.length >= length) return
    const capacity = 2 ** Math.ceil(Math.log2(length))
    this.key = new Uint32Array(capacity)
    this.high = new Uint32Array(capacity)
    this.low = new Uint32Array(capacity)
    this.owners = new Uint32Array(capacity)
    this.indices = new Uint32Array(capacity)
    this.scratch = new Uint32Array(capacity)
  }

  private radix(key: Uint32Array, start: number, end: number) {
    if (end - start < 2) return
    let order = this.indices, output = this.scratch
    const counts = this.counts
    for (let shift = 0; shift < 32; shift += 8) {
      counts.fill(0)
      for (let i = start; i < end; i++) counts[(key[order[i]] >>> shift) & 255]++
      let next = start
      for (let bin = 0; bin < 256; bin++) {
        const count = counts[bin]
        counts[bin] = next
        next += count
      }
      for (let i = start; i < end; i++) {
        const index = order[i]
        output[counts[(key[index] >>> shift) & 255]++] = index
      }
      const swap = order
      order = output
      output = swap
    }
  }

  private refineTies(start: number, end: number) {
    // Camera-space depths are computed in JS Number precision. Preserve their full
    // order inside a Float32 bin, including depths too large for a finite Float32.
    for (; start < end;) {
      const key = this.key[this.indices[start]]
      let stop = start + 1
      let previous = this.samples[this.indices[start]].depth || 0
      let ordered = true
      for (; stop < end && this.key[this.indices[stop]] === key; stop++) {
        const depth = this.samples[this.indices[stop]].depth || 0
        ordered &&= previous <= depth
        previous = depth
      }
      if (!ordered) {
        if (stop - start <= 16) {
          // Nearby layers often collide in groups of just a few samples. Avoid
          // initializing eight radix histograms per group and keep equal depths stable.
          for (let i = start + 1; i < stop; i++) {
            const index = this.indices[i]
            const depth = this.samples[index].depth || 0
            let j = i
            while (j > start && (this.samples[this.indices[j - 1]].depth || 0) > depth) {
              this.indices[j] = this.indices[j - 1]
              j--
            }
            this.indices[j] = index
          }
        } else {
          for (let i = start; i < stop; i++) {
            const index = this.indices[i]
            this.bits.setFloat64(0, this.samples[index].depth || 0)
            const raw = this.bits.getUint32(0), sign = raw >>> 31
            this.high[index] = raw ^ (sign ? 0xffffffff : 0x80000000)
            this.low[index] = this.bits.getUint32(4) ^ (sign ? 0xffffffff : 0)
          }
          this.radix(this.low, start, stop)
          this.radix(this.high, start, stop)
        }
      }
      start = stop
    }
  }
}

function ordered(samples: DepthSample[]) {
  let previous = -Infinity
  for (const sample of samples) {
    const depth = sample.depth || 0
    if (previous > depth) return false
    previous = depth
  }
  return true
}
