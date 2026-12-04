import { hoverTooltip, type EditorView } from '@codemirror/view'
import { currentCompletions, selectedCompletionIndex, setSelectedCompletion, type Completion } from '@codemirror/autocomplete'
import { commandHintAt, hintText } from '../command/hints.ts'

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
