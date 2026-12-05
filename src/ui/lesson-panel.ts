import { language, t } from '../i18n/locale.ts'
import { TICKS_PER_SECOND } from '../preview/model.ts'
import type { Example } from './examples.ts'

export function lessonPanel(
  panel: HTMLElement,
  observe: (tick: number) => void,
  replay: () => void,
) {
  const details = panel.querySelector<HTMLDetailsElement>('details')!
  const title = panel.querySelector<HTMLElement>('#lesson-title')!
  const firstStep = panel.querySelector<HTMLElement>('#lesson-step-1')!
  const secondStep = panel.querySelector<HTMLElement>('#lesson-step-2')!
  const moment = panel.querySelector<HTMLButtonElement>('#lesson-observe')!
  let lesson: Example | undefined

  function refreshLocale() {
    if (!lesson) return
    const key = 'examples.' + lesson.id
    title.textContent = t(key)
    firstStep.textContent = t(key + '.step1')
    secondStep.textContent = t(key + '.step2')
    const seconds = new Intl.NumberFormat(language(), { maximumFractionDigits: 2 }).format(lesson.poster / TICKS_PER_SECOND)
    moment.textContent = t('lesson.observe', { seconds })
  }

  panel.querySelector('#lesson-close')!.addEventListener('click', () => {
    panel.hidden = true
    document.getElementById('examples')?.focus()
  })
  moment.addEventListener('click', () => { if (lesson) observe(lesson.poster) })
  panel.querySelector('#lesson-replay')!.addEventListener('click', replay)

  return {
    show(example: Example) {
      lesson = example
      refreshLocale()
      details.open = true
      panel.hidden = false
      panel.scrollTop = 0
    },
    refreshLocale,
  }
}
