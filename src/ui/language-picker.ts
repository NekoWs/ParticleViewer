import { language, languages, setLanguage, t } from '../i18n/locale.ts'

export function languagePicker(control: HTMLElement, changed: () => void) {
  const trigger = control.querySelector<HTMLButtonElement>('#language')!
  const value = control.querySelector<HTMLElement>('#language-value')!
  const list = control.querySelector<HTMLElement>('#language-options')!
  const options = [...list.querySelectorAll<HTMLButtonElement>('[data-language]')]
  const selected = () => options.find(button => button.dataset.language === language()) ?? options[0]
  const open = () => trigger.getAttribute('aria-expanded') === 'true'

  function show(visible: boolean, restore = false) {
    trigger.setAttribute('aria-expanded', String(visible))
    list.inert = !visible
    if (visible) selected().focus()
    else if (restore) trigger.focus()
  }

  function refresh() {
    value.textContent = languages[language()]
    value.lang = language()
    trigger.setAttribute('aria-label', t('header.language') + ' · ' + value.textContent)
    for (const option of options) option.setAttribute('aria-selected', String(option === selected()))
  }

  trigger.addEventListener('click', () => show(!open(), true))
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    show(true)
  })
  control.addEventListener('keydown', event => {
    if (!open()) return
    const current = options.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') show(false, true)
    else if (event.key === 'Home') options[0].focus()
    else if (event.key === 'End') options.at(-1)?.focus()
    else if (current !== -1 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      options[(current + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length].focus()
    } else return
    event.preventDefault()
  })
  list.addEventListener('click', event => {
    const option = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-language]')
    if (!option?.dataset.language) return
    setLanguage(option.dataset.language)
    show(false, true)
    changed()
  })
  control.addEventListener('focusout', event => {
    if (!control.contains(event.relatedTarget as Node | null)) show(false)
  })
  document.addEventListener('pointerdown', event => {
    if (open() && !control.contains(event.target as Node)) show(false)
  })
  return { refresh }
}
