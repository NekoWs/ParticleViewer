import type { RouteHint } from '../command/particle-routes.ts'
import { language, t } from '../i18n/locale.ts'

export function routeMessage(hint: RouteHint) {
  const number = new Intl.NumberFormat(language())
  const selected = hint.selected === undefined ? '' : number.format(hint.selected)
  const total = hint.total === undefined ? '' : number.format(hint.total)
  const scope = hint.conditional ? selected && hint.selected !== hint.total ? t('routes.dynamic', { selected, total }) : t('routes.runtime')
    : hint.selected === hint.total ? t('routes.all', { total }) : t('routes.part', { selected, total })
  return { label: `${hint.source} · ${hint.field}`, scope, advice: t('routes.' + hint.cause) }
}

/** Keep the editor usable on a narrow screen even when a file contains many emitters. */
export function routeNavigator(content: HTMLElement, locate: (hint: RouteHint) => void) {
  const panel = content.parentElement!
  const row = document.createElement('div')
  const jump = document.createElement('button')
  const next = document.createElement('button')
  const label = document.createElement('strong')
  const advice = document.createElement('span')
  const scope = document.createElement('span')
  jump.type = next.type = 'button'
  row.className = 'route-hint'
  jump.className = 'route-jump'
  next.className = 'route-next'
  jump.append(label, scope, advice)
  row.append(jump, next)
  let entries: readonly RouteHint[] = []
  let index = 0
  function show() {
    const hint = routeMessage(entries[index])
    label.textContent = hint.label
    scope.textContent = hint.scope
    advice.textContent = hint.advice
    jump.title = t('routes.locate')
    next.hidden = entries.length < 2
    next.title = t('routes.next')
    next.setAttribute('aria-label', next.title)
    next.textContent = `${index + 1}/${entries.length} ›`
  }
  jump.addEventListener('click', () => locate(entries[index]))
  next.addEventListener('click', () => {
    index = (index + 1) % entries.length
    show()
  })
  return (error: string, hints: readonly RouteHint[] = []) => {
    const open = !error && hints.length > 0
    if (hints !== entries) index = 0
    entries = hints
    panel.dataset.open = String(Boolean(error || open))
    panel.classList.toggle('has-route', open)
    if (open) {
      show()
      if (row.parentElement !== content) content.replaceChildren(row)
    } else if (content.textContent !== error) content.textContent = error
  }
}
