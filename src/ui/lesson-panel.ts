import { t } from '../i18n/locale.ts'
import type { Example } from './examples.ts'

export function lessonPanel(panel: HTMLElement) {
  const details = panel.querySelector<HTMLDetailsElement>('details')!
  const title = panel.querySelector<HTMLElement>('#lesson-title')!
  const firstStep = panel.querySelector<HTMLElement>('#lesson-step-1')!
  const secondStep = panel.querySelector<HTMLElement>('#lesson-step-2')!
  let lesson: Example | undefined

  function refreshLocale() {
    if (!lesson) return
    const key = 'examples.' + lesson.id
    title.textContent = t(key)
    firstStep.textContent = t(key + '.step1')
    secondStep.textContent = t(key + '.step2')
  }

  panel.querySelector('#lesson-close')!.addEventListener('click', () => {
    panel.hidden = true
    document.getElementById('examples')?.focus()
  })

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
