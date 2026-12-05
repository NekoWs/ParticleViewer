export type Example = {
  id: string
  poster: number
  command: string
}

type Component = { id: string; poster: number; source: string; setup?: string; camera?: string }

export function project(id: string, camera: string, components: Component[]) {
  return {
    id,
    entries: components.map((component): Example => ({
      id: id + '-' + component.id, poster: component.poster,
      command: [component.camera ?? camera, component.setup, component.source].filter(Boolean).join('\n\n'),
    })),
  }
}
