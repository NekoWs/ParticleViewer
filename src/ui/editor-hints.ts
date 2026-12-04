import { EditorView, ViewPlugin, hoverTooltip, type ViewUpdate } from '@codemirror/view'
import { completionStatus } from '@codemirror/autocomplete'
import { commandHintAt, hintText } from '../command/hints.ts'

function hintContent(label: string, message: string, owner: Document) {
  const body = owner.createElement('div')
  body.className = 'command-hint'
  const title = owner.createElement('code')
  title.textContent = label
  const text = owner.createElement('span')
  text.textContent = message
  body.append(title, text)
  return body
}

const keywordHover = hoverTooltip((view, position, side) => {
  const hint = commandHintAt(view.state.doc.toString(), position, side)
  if (!hint) return null
  return {
    pos: hint.from, end: hint.to, above: true, arrow: true,
    create: () => ({ dom: hintContent(hint.label, hintText(hint), view.dom.ownerDocument) }),
  }
}, { hoverTime: 600, hideOnChange: true })

const completionHover = ViewPlugin.fromClass(class {
  private owner: Document
  private tip?: HTMLElement
  private option?: HTMLElement

  constructor(view: EditorView) {
    this.owner = view.dom.ownerDocument
    this.owner.addEventListener('pointerover', this.enter)
    this.owner.addEventListener('pointerout', this.leave)
    this.owner.addEventListener('scroll', this.close, { capture: true })
    this.owner.defaultView?.addEventListener('resize', this.close)
  }

  private enter = (event: PointerEvent) => {
    const option = (event.target as Element | null)?.closest<HTMLElement>('.cm-tooltip-autocomplete li[role=option]')
    if (!option || option === this.option) return
    const data = option.querySelector<HTMLElement>('.completion-hint-data')?.dataset
    if (!data?.label || !data.message) return
    this.close()
    this.option = option
    const tip = hintContent(data.label, data.message, this.owner)
    tip.id = option.id + '-meaning'
    tip.classList.add('completion-hint')
    tip.setAttribute('role', 'tooltip')
    option.setAttribute('aria-describedby', tip.id)
    this.owner.body.append(tip)
    this.tip = tip
    const area = this.owner.documentElement
    const row = option.getBoundingClientRect()
    const list = option.closest('.cm-tooltip-autocomplete')!.getBoundingClientRect()
    const gap = 8
    const fits = (x: number) => x >= gap && x + tip.offsetWidth <= area.clientWidth - gap
    const right = list.right + gap, left = list.left - tip.offsetWidth - gap
    const beside = fits(right) || fits(left)
    const x = fits(right) ? right : fits(left) ? left : Math.min(list.left, area.clientWidth - tip.offsetWidth - gap)
    const y = beside ? row.top : list.top >= tip.offsetHeight + 2 * gap ? list.top - tip.offsetHeight - gap : list.bottom + gap
    tip.style.left = Math.max(gap, x) + 'px'
    tip.style.top = Math.max(gap, Math.min(y, area.clientHeight - tip.offsetHeight - gap)) + 'px'
  }

  private leave = (event: PointerEvent) => {
    if (this.option?.contains(event.target as Node) && !this.option.contains(event.relatedTarget as Node | null)) this.close()
  }

  private close = () => {
    this.option?.removeAttribute('aria-describedby')
    this.tip?.remove()
    this.option = undefined
    this.tip = undefined
  }

  update(update: ViewUpdate) {
    if (this.tip && (update.docChanged || update.selectionSet || completionStatus(update.state) !== 'active')) this.close()
  }

  destroy() {
    this.close()
    this.owner.removeEventListener('pointerover', this.enter)
    this.owner.removeEventListener('pointerout', this.leave)
    this.owner.removeEventListener('scroll', this.close, { capture: true })
    this.owner.defaultView?.removeEventListener('resize', this.close)
  }
})

export const editorHints = [keywordHover, completionHover]

export function completionHintData(label: string, message: string, owner: Document) {
  const node = owner.createElement('span')
  node.className = 'completion-hint-data'
  node.hidden = true
  node.dataset.label = label
  node.dataset.message = message
  return node
}
