import { TICKS_PER_SECOND } from '../preview/model.ts'

export class Timeline {
  frame = 0
  duration = 0
  playing = false

  replace(duration: number, reset: boolean) {
    this.duration = duration
    this.frame = reset ? 0 : Math.min(this.frame, duration)
    if (reset || this.frame >= duration) this.playing = false
  }

  toggle() {
    if (this.duration <= 0) return
    if (!this.playing && this.frame >= this.duration) this.frame = 0
    this.playing = !this.playing
  }

  replay() {
    this.frame = 0
    this.playing = this.duration > 0
  }

  seek(frame: number, keepPlaying = false) {
    this.frame = Math.max(0, Math.min(this.duration, frame))
    if (!keepPlaying || this.frame >= this.duration) this.playing = false
  }

  step(by: number, keepPlaying = false) {
    this.seek(Math.round(this.frame) + by, keepPlaying)
  }

  advance(seconds: number, loop = false) {
    if (!this.playing) return
    const next = this.frame + Math.min(seconds, .075) * TICKS_PER_SECOND
    this.frame = loop && this.duration > 0 ? next % this.duration : Math.min(this.duration, next)
    if (this.frame >= this.duration) this.playing = false
  }
}

export function timecode(tick: number) {
  const millis = Math.floor(tick * 1000 / TICKS_PER_SECOND + .01)
  const pad = (value: number) => String(value).padStart(2, '0')
  return pad(Math.floor(millis / 60000)) + ':' + pad(Math.floor(millis / 1000) % 60) + '.' + pad(Math.floor(millis / 10) % 100)
}
