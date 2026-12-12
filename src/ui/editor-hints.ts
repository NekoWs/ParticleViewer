import { Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, hoverTooltip, keymap, showTooltip, ViewPlugin, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { acceptCompletion, autocompletion, completionKeymap, currentCompletions, selectedCompletionIndex, setSelectedCompletion, type Completion } from '@codemirror/autocomplete'
import { ChartSpline, Code, Hash, Image, Terminal, createElement } from 'lucide'
import type { Candidate, CommandCompletion } from '../command/completion.ts'
import { argumentHintAt, commandHintAt, completionHint, hintText } from '../command/hints.ts'
import { t } from '../i18n/locale.ts'

type CommandOption = Completion & { candidate: Candidate }
const completionIcons = { keyword: Terminal, formula: ChartSpline, number: Hash, texture: Image, value: Code }
const completionNavigation = Prec.highest(keymap.of(completionKeymap.filter(binding => binding.run !== acceptCompletion)))

export function animatedTooltipHost(parent = document.body) {
  const host = parent.ownerDocument.createElement('div')
  host.className = 'particle-editor-tooltips'
  parent.append(host)
  const kinds = '.cm-tooltip-autocomplete, .cm-tooltip-hover, .cm-completionInfo'
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const observer = new MutationObserver(records => {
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
        const clear = () => {
          clearTimeout(timer)
          timers.delete(timer)
          node.remove()
        }
        const timer = setTimeout(clear, 200)
        timers.add(timer)
        node.addEventListener('animationend', clear, { once: true })
      }
    }
  })
  observer.observe(host, { childList: true, subtree: true })
  return {
    parent: host,
    destroy() {
      observer.disconnect()
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      host.remove()
    },
  }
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
        glyph.append(createElement(completionIcons[item.kind], { 'aria-hidden': 'true', width: 18, height: 18, 'stroke-width': 1.65 }))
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

const showArgumentHint = StateEffect.define<Tooltip | null>()
const argumentTooltip = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(showArgumentHint)) return effect.value
    return transaction.docChanged || transaction.selection ? null : value
  },
  provide: field => showTooltip.from(field),
})

const updateArgumentHint = ViewPlugin.fromClass(class {
  private timer = 0

  update({ view, docChanged, selectionSet, focusChanged }: ViewUpdate) {
    if (!docChanged && !selectionSet && !focusChanged) return
    clearTimeout(this.timer)
    if (!view.hasFocus || !view.state.selection.main.empty) return
    // Let the browser paint input before the argument lookup parses a command.
    this.timer = window.setTimeout(() => {
      const { state } = view
      const { head } = state.selection.main
      const label = argumentHintAt(state.doc.toString(), head)
      if (!label) return
      view.dispatch({ effects: showArgumentHint.of({
        pos: head, above: true,
        create(view) {
          const dom = view.dom.ownerDocument.createElement('div')
          dom.className = 'command-argument-hint'
          dom.setAttribute('role', 'tooltip')
          dom.textContent = `[<${t(label)}>]`
          return { dom, offset: { x: 0, y: 3 } }
        },
      }) })
    }, docChanged ? 70 : 0)
  }

  destroy() { clearTimeout(this.timer) }
})

export const caretArgumentHint = [argumentTooltip, updateArgumentHint,
  EditorView.focusChangeEffect.of((_, focused) => focused ? null : showArgumentHint.of(null))]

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
