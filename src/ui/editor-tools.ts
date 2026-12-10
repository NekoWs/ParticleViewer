import { closeDialog, openDialog } from './dialog-motion.ts'

export function editorTools(root: HTMLElement) {
  const compact = matchMedia('(pointer: coarse) and (max-width: 480px)')
  const actions = root.querySelector<HTMLElement>('#editor-actions')!
  const row = actions.parentElement!
  const trigger = root.querySelector<HTMLButtonElement>('#editor-tools')!
  const sheet = root.querySelector<HTMLDialogElement>('#editor-tools-sheet')!

  function adapt() {
    root.toggleAttribute('data-compact-editor-tools', compact.matches)
    if (compact.matches) sheet.append(actions)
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
  compact.addEventListener('change', adapt)
  adapt()
}
