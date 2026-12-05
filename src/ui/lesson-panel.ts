import { language, t } from '../i18n/locale.ts'
import { TICKS_PER_SECOND } from '../preview/model.ts'
import type { Example } from './examples.ts'

export function lessonPanel(
  panel: HTMLElement,
  load: (source: string) => void,
  observe: (tick: number) => void,
  replay: () => void,
) {
  const details = panel.querySelector<HTMLDetailsElement>('details')!
  const title = panel.querySelector<HTMLElement>('#lesson-title')!
  const firstStep = panel.querySelector<HTMLElement>('#lesson-step-1')!
  const secondStep = panel.querySelector<HTMLElement>('#lesson-step-2')!
  const variation = panel.querySelector<HTMLElement>('#lesson-try')!
  const before = panel.querySelector<HTMLElement>('#lesson-before')!
  const after = panel.querySelector<HTMLElement>('#lesson-after')!
  const moment = panel.querySelector<HTMLButtonElement>('#lesson-observe')!
  const original = panel.querySelector<HTMLButtonElement>('#lesson-original')!
  const comparison = panel.querySelector<HTMLButtonElement>('#lesson-comparison')!
  let lesson: Example | undefined

  function refreshLocale() {
    if (!lesson) return
    const key = 'examples.' + lesson.id
    title.textContent = t(key)
    firstStep.textContent = t(key + '.step1')
    secondStep.textContent = t(key + '.step2')
    variation.textContent = t(key + '.try')
    const seconds = new Intl.NumberFormat(language(), { maximumFractionDigits: 2 }).format(lesson.poster / TICKS_PER_SECOND)
    moment.textContent = t('lesson.observe', { seconds })
  }

  panel.querySelector('#lesson-close')!.addEventListener('click', () => {
    panel.hidden = true
    document.getElementById('examples')?.focus()
  })
  original.addEventListener('click', () => { if (lesson) load(lesson.command) })
  comparison.addEventListener('click', () => { if (lesson) load(lesson.comparison) })
  moment.addEventListener('click', () => { if (lesson) observe(lesson.poster) })
  panel.querySelector('#lesson-replay')!.addEventListener('click', replay)

  return {
    show(example: Example) {
      lesson = example
      refreshLocale()
      before.textContent = example.before
      after.textContent = example.after
      details.open = true
      panel.hidden = false
      panel.scrollTop = 0
    },
    update(source: string) {
      if (!lesson || panel.hidden) return
      original.setAttribute('aria-pressed', String(source === lesson.command))
      comparison.setAttribute('aria-pressed', String(source === lesson.comparison))
    },
    refreshLocale,
  }
}
