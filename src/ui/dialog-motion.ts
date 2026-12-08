const closing = new WeakMap<HTMLDialogElement, { done: Promise<void>; finish(close: boolean): void }>()
const nativeExit = CSS.supports('overlay: auto') && CSS.supports('transition-behavior: allow-discrete')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

export function openDialog(dialog: HTMLDialogElement) {
  closing.get(dialog)?.finish(false)
  delete dialog.dataset.closeImmediately
  if (!dialog.open) dialog.showModal()
}

export function closeDialog(dialog: HTMLDialogElement, immediate = false): Promise<void> {
  if (immediate) dialog.dataset.closeImmediately = ''
  const pending = closing.get(dialog)
  if (pending) {
    if (immediate) pending.finish(true)
    return pending.done
  }
  if (!dialog.open) return Promise.resolve()
  if (immediate || nativeExit || reducedMotion.matches) {
    dialog.close()
    return Promise.resolve()
  }

  let resolve: () => void
  const done = new Promise<void>(complete => { resolve = complete })
  const end = (event: TransitionEvent) => {
    if (event.target === dialog && !event.pseudoElement && event.propertyName === 'opacity') finish(true)
  }
  const timer = window.setTimeout(() => finish(true), 200)
  const finish = (close: boolean) => {
    clearTimeout(timer)
    dialog.removeEventListener('transitionend', end)
    closing.delete(dialog)
    if (close && dialog.open) dialog.close()
    delete dialog.dataset.closing
    resolve()
  }
  closing.set(dialog, { done, finish })
  dialog.addEventListener('transitionend', end)
  dialog.dataset.closing = ''
  return done
}

export function animateDialogEscapes(root: ParentNode) {
  for (const dialog of root.querySelectorAll<HTMLDialogElement>('dialog')) {
    dialog.addEventListener('cancel', event => {
      if (event.defaultPrevented) return
      event.preventDefault()
      void closeDialog(dialog)
    })
  }
}
