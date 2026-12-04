export function phoneTools(root: HTMLElement) {
  const compact = matchMedia('(max-width: 599px), (pointer: coarse) and (max-width: 950px) and (max-height: 520px)')
  const header = root.querySelector<HTMLElement>('.top-bar')!
  const actions = root.querySelector<HTMLElement>('#site-actions')!
  const sheet = root.querySelector<HTMLDialogElement>('#phone-tools-sheet')!
  const trigger = root.querySelector<HTMLButtonElement>('#phone-tools')!

  function adapt() {
    root.dataset.compactControls = String(compact.matches)
    if (compact.matches) sheet.append(actions)
    else {
      if (sheet.open) sheet.close()
      header.append(actions)
    }
  }

  trigger.addEventListener('click', () => {
    sheet.showModal()
    trigger.setAttribute('aria-expanded', 'true')
  })
  sheet.querySelector('#phone-tools-close')!.addEventListener('click', () => sheet.close())
  sheet.addEventListener('close', () => { if (!sheet.open) trigger.setAttribute('aria-expanded', 'false') })
  sheet.addEventListener('click', event => {
    if (event.target === sheet) sheet.close()
  })
  actions.addEventListener('click', event => {
    if (sheet.open && (event.target as Element).closest('#textures, a')) sheet.close()
  }, true)
  compact.addEventListener('change', adapt)
  adapt()
  return compact
}
