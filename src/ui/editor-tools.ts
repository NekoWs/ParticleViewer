import { closeDialog, openDialog } from './dialog-motion.ts'

export function editorTools(root: HTMLElement) {
  const touch = matchMedia('(pointer: coarse)')
  const heading = root.querySelector<HTMLElement>('#editor-heading')!
  const actions = root.querySelector<HTMLElement>('#editor-actions')!
  const row = actions.parentElement!
  const trigger = root.querySelector<HTMLButtonElement>('#editor-tools')!
  const sheet = root.querySelector<HTMLDialogElement>('#editor-tools-sheet')!

  function adapt() {
    const compact = heading.clientWidth < (touch.matches ? 480 : 330)
    if (compact === root.hasAttribute('data-compact-editor-tools')) return
    root.toggleAttribute('data-compact-editor-tools', compact)
    if (compact) sheet.append(actions)
    else {
      void closeDialog(sheet, true)
      row.insertBefore(actions, trigger)
    }
  }

  trigger.addEventListener('click', () => {
    openDialog(sheet)
    trigger.setAttribute('aria-expanded', 'true')
  })
  sheet.addEventListener('close', () => { if (!sheet.open) trigger.setAttribute('aria-expanded', 'false') })
  sheet.addEventListener('click', event => {
    if (event.target === sheet || (event.target as Element).closest('#editor-tools-close')) void closeDialog(sheet)
  })
  actions.addEventListener('click', event => {
    if (sheet.open && !(event.target as Element).closest('#copy')) void closeDialog(sheet, true)
  }, true)
  touch.addEventListener('change', adapt)
  new ResizeObserver(adapt).observe(heading)
  adapt()
}
