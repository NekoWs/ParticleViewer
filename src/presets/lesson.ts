export function lesson<const Id extends string>(id: Id, poster: number, [before, after]: [string, string], ...lines: string[]) {
  const command = lines.join('\n')
  const comparison = command.replace(before, () => after)
  return { id, poster, command, comparison, before, after }
}
