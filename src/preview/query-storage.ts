import { CommandIssue } from '../command/input.ts'

export type QueryStorageCompound = ReadonlyMap<string, QueryStorageCompound | readonly { index: number }[]>
type MutableCompound = Map<string, MutableCompound | { index: number }[]>

export class QueryStorage {
  private readonly compounds = new Map<string, MutableCompound>()

  get records(): ReadonlyMap<string, QueryStorageCompound> {
    return this.compounds
  }

  write(id: string, path: string, indices: readonly number[], offset: number) {
    const keys = path.split('.')
    // A populated list has an extra compound and integer below the destination.
    if (keys.length + (indices.length ? 2 : 0) >= 512) throw new CommandIssue('issue.queryStoragePath', offset, { path })
    let compound: MutableCompound = this.compounds.get(id) ?? new Map()
    this.compounds.set(id, compound)
    const leaf = keys.pop()!
    for (const key of keys) {
      const existing: MutableCompound | { index: number }[] | undefined = compound.get(key)
      if (Array.isArray(existing)) throw new CommandIssue('issue.queryStoragePath', offset, { path })
      const child: MutableCompound = existing ?? new Map()
      if (!existing) compound.set(key, child)
      compound = child
    }
    compound.set(leaf, indices.map(index => ({ index })))
  }
}
