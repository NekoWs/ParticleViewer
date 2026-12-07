export type Example = {
  id: string
  poster: number
  command: string
}

type Component = { id: string; poster: number; source: string }

export function project(id: string, components: Component[]) {
  return {
    id,
    entries: components.map((component): Example => ({
      id: id + '-' + component.id, poster: component.poster,
      command: component.source,
    })),
  }
}
