import { Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, hoverTooltip, keymap, showTooltip, type Tooltip } from '@codemirror/view'
import { acceptCompletion, autocompletion, completionKeymap, currentCompletions, selectedCompletionIndex, setSelectedCompletion, type Completion } from '@codemirror/autocomplete'
import type { Candidate, CommandCompletion } from '../command/completion.ts'
import { argumentHintAt, commandHintAt, completionHint, hintText } from '../command/hints.ts'
import { icon } from './layout.ts'
import { t } from '../i18n/locale.ts'

type CommandOption = Completion & { candidate: Candidate }
const completionIcons = { keyword: 'terminal', formula: 'chart', number: 'hash', texture: 'texture', value: 'code' } as const
const completionNavigation = Prec.highest(keymap.of(completionKeymap.filter(binding => binding.run !== acceptCompletion)))

export function animatedTooltipHost(parent = document.body) {
  const host = document.createElement('div')
  parent.append(host)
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

export function tooltipViewport(view: EditorView) {
  const doc = view.dom.ownerDocument
  const viewport = doc.defaultView?.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  return { left, top, right: left + (viewport?.width ?? doc.documentElement.clientWidth),
    bottom: top + (viewport?.height ?? doc.documentElement.clientHeight) }
}

export function editorAutocomplete(lookup: (source: string, caret: number, explicit: boolean) => CommandCompletion | undefined,
  options?: {
    describeFrames(frames: number): string
    apply(view: EditorView, from: number, to: number, item: Candidate, completion: Completion): void
  }) {
  return [completionNavigation, autocompletion({ defaultKeymap: false, activateOnTyping: true, interactionDelay: 0, maxRenderedOptions: 12, icons: false,
    addToOptions: [
      { position: 10, render(option, _, view) {
        const item = (option as Partial<CommandOption>).candidate
        if (!item) return null
        const glyph = view.dom.ownerDocument.createElement('span')
        glyph.className = 'command-completion-icon'
        glyph.append(icon(completionIcons[item.kind]))
        selectCompletionOnHover(glyph, option, view)
        return glyph
      } },
    ], override: [context => {
      const result = lookup(context.state.doc.toString(), context.pos, context.explicit)
      if (!result) return null
      const completions: CommandOption[] = result.options.map(item => {
        const hint = completionHint(item)
        return {
          label: item.label, detail: item.replacement ? t('editor.deprecatedFormulaAlias', { replacement: item.replacement })
            : item.frames === undefined ? undefined : options?.describeFrames(item.frames),
          candidate: item, info: hint ? () => hintContent(hint.label, hintText(hint)) : undefined,
          apply: options ? (view, completion, from, to) => options.apply(view, from, to, item, completion) : item.insert,
        }
      })
      return { ...result, options: completions, filter: false }
    }] })]
}

function hintContent(label: string, message: string, owner: Document = document) {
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

const argumentFocus = StateEffect.define<boolean>()
const argumentTooltip = StateField.define<{ focused: boolean; tooltip: Tooltip | null }>({
  create: () => ({ focused: false, tooltip: null }),
  update(value, transaction) {
    const focused = transaction.effects.find(effect => effect.is(argumentFocus))?.value ?? value.focused
    if (focused === value.focused && (!focused || !transaction.docChanged && !transaction.selection)) return value
    const { main } = transaction.newSelection
    const label = focused && main.empty ? argumentHintAt(transaction.newDoc.toString(), main.head) : undefined
    return { focused, tooltip: label ? {
      pos: main.head, above: true,
      create(view) {
        const dom = view.dom.ownerDocument.createElement('div')
        dom.className = 'command-argument-hint'
        dom.setAttribute('role', 'tooltip')
        dom.textContent = `[<${t(label)}>]`
        return { dom, offset: { x: 0, y: 3 } }
      },
    } : null }
  },
  provide: field => showTooltip.from(field, value => value.tooltip),
})

export const caretArgumentHint = [argumentTooltip, EditorView.focusChangeEffect.of((_, focused) => argumentFocus.of(focused))]

export const keywordHover = hoverTooltip((view, position, side) => {
  const hint = commandHintAt(view.state.doc.toString(), position, side)
  if (!hint) return null
  return {
    pos: hint.from, end: hint.to, above: true, arrow: true,
    create: () => ({ dom: hintContent(hint.label, hintText(hint), view.dom.ownerDocument) }),
  }
}, { hoverTime: 600, hideOnChange: true })

function selectCompletionOnHover(icon: HTMLElement, completion: Completion, view: EditorView) {
  queueMicrotask(() => {
    icon.parentElement?.addEventListener('pointermove', () => {
      const index = currentCompletions(view.state).indexOf(completion)
      if (index >= 0 && index !== selectedCompletionIndex(view.state)) {
        view.dispatch({ effects: setSelectedCompletion(index) })
      }
    })
  })
}
