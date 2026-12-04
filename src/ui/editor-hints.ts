import { hoverTooltip, type EditorView } from '@codemirror/view'
import { currentCompletions, selectedCompletionIndex, setSelectedCompletion, type Completion } from '@codemirror/autocomplete'
import { commandHintAt, hintText } from '../command/hints.ts'

export function animatedTooltipHost() {
  const host = document.createElement('div')
  document.body.append(host)
  const kinds = '.cm-tooltip-autocomplete, .cm-tooltip-hover, .cm-completionInfo'
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  new MutationObserver(records => {
    if (motion.matches) return
    for (const { target, removedNodes } of records) {
      if (!(target instanceof HTMLElement) || !target.isConnected) continue
      for (const node of removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected || !node.matches(kinds) ||
          node.classList.contains('tooltip-exiting') || node.style.top === '-10000px' ||
          node.style.visibility === 'hidden') continue
        if (node.matches('.cm-completionInfo') && target.querySelector('.cm-completionInfo:not(.tooltip-exiting)')) continue
        node.classList.add('tooltip-exiting')
        node.inert = true
        node.setAttribute('aria-hidden', 'true')
        node.removeAttribute('id')
        for (const item of node.querySelectorAll('[id]')) item.removeAttribute('id')
        target.append(node)
        const clear = () => node.remove()
        node.addEventListener('animationend', clear, { once: true })
        window.setTimeout(clear, 200)
      }
    }
  }).observe(host, { childList: true, subtree: true })
  return host
}

export function hintContent(label: string, message: string, owner: Document = document) {
  const body = owner.createElement('div')
  body.className = 'command-hint'
  body.setAttribute('role', 'tooltip')
  const title = owner.createElement('code')
  title.textContent = label
  const text = owner.createElement('span')
  text.textContent = message
  body.append(title, text)
  return body
}

export const keywordHover = hoverTooltip((view, position, side) => {
  const hint = commandHintAt(view.state.doc.toString(), position, side)
  if (!hint) return null
  return {
    pos: hint.from, end: hint.to, above: true, arrow: true,
    create: () => ({ dom: hintContent(hint.label, hintText(hint), view.dom.ownerDocument) }),
  }
}, { hoverTime: 600, hideOnChange: true })

export function selectCompletionOnHover(icon: HTMLElement, completion: Completion, view: EditorView) {
  queueMicrotask(() => {
    icon.parentElement?.addEventListener('pointermove', () => {
      const index = currentCompletions(view.state).indexOf(completion)
      if (index >= 0 && index !== selectedCompletionIndex(view.state)) {
        view.dispatch({ effects: setSelectedCompletion(index) })
      }
    })
  })
}
