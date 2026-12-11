import type { Timeline } from './timeline.ts'

type Control =
  | { type: 'particleviewer:load'; command: string; playing: boolean }
  | { type: 'particleviewer:play' | 'particleviewer:pause' | 'particleviewer:replay' }

function isControl(value: unknown): value is Control {
  if (!value || typeof value !== 'object' || !('type' in value)) return false
  if (value.type === 'particleviewer:load') {
    return 'command' in value && typeof value.command === 'string' && value.command.length <= 1_048_576 &&
      Boolean(value.command.trim()) && 'playing' in value && typeof value.playing === 'boolean'
  }
  return value.type === 'particleviewer:play' || value.type === 'particleviewer:pause' ||
    value.type === 'particleviewer:replay'
}

export function connectPreview(origin: string, player: Timeline, load: (source: string) => boolean, update: () => void) {
  if (window.parent === window) return
  const reply = (type: string) => window.parent.postMessage({ type: 'particleviewer:' + type }, origin)
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== origin || !isControl(event.data)) return
    const message = event.data
    if (message.type === 'particleviewer:load') {
      if (!load(message.command)) {
        reply('error')
        return
      }
      if (message.playing) player.replay()
      update()
      reply('loaded')
      return
    }
    if (message.type === 'particleviewer:replay') player.replay()
    else if (player.playing !== (message.type === 'particleviewer:play')) player.toggle()
    update()
  })
  reply('ready')
}
