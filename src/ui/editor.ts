import { Compartment, EditorState, Prec, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, lineNumbers, placeholder, tooltips } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { acceptCompletion, autocompletion, completionStatus, type Completion } from '@codemirror/autocomplete'
import type { CommandIssue, Span } from '../command/input.ts'
import { commandCompletion, type Candidate } from '../command/completion.ts'

const highlight = StateEffect.define<{ spans: Span[]; issue?: CommandIssue }>()
const colors = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(highlight)) continue
      const { spans, issue } = effect.value
      const errorStart = issue?.kind === 'error' ? issue.offset : transaction.newDoc.length
      const ranges = []
      for (const span of spans) {
        const until = Math.min(span.to, errorStart)
        if (span.from < until) ranges.push(Decoration.mark({ class: 'syntax-' + span.kind }).range(span.from, until))
      }
      if (errorStart < transaction.newDoc.length) {
        ranges.push(Decoration.mark({ class: 'syntax-error' }).range(errorStart, transaction.newDoc.length))
      }
      value = Decoration.set(ranges, true)
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

export function makeEditor(parent: HTMLElement, document: string, changed: (source: string) => void,
  catalog: () => ReadonlyMap<string, number>, describe: (frames: number) => string) {
  const copy = new Compartment()
  const insert = (view: EditorView, from: number, to: number, candidate: Candidate) => {
    const suffix = view.state.sliceDoc(to, to + 1)
    const text = candidate.insert + (candidate.kind !== 'formula' && (!suffix || !/\s/.test(suffix)) ? ' ' : '')
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.complete' })
  }
  const extensions: Extension[] = [
    colors,
    lineNumbers(),
    EditorView.lineWrapping,
    copy.of([]),
    EditorView.updateListener.of(update => {
      if (update.docChanged) changed(update.state.doc.toString())
    }),
    history(),
    tooltips({ parent: window.document.body }),
    autocompletion({ activateOnTyping: true, interactionDelay: 0, maxRenderedOptions: 12, override: [context => {
      const result = commandCompletion(context.state.doc.toString(), context.pos, catalog())
      if (!result) return null
      const options: Completion[] = result.options.map(item => ({
        label: item.label, detail: item.frames === undefined ? undefined : describe(item.frames),
        type: item.kind === 'texture' ? 'constant' : item.kind,
        apply: (view, _completion, from, to) => insert(view, from, to, item),
      }))
      return { ...result, options, filter: false }
    }] }),
    Prec.highest(keymap.of([{ key: 'Tab', run(view) {
      if (completionStatus(view.state) === 'active' && acceptCompletion(view)) return true
      const { main } = view.state.selection
      if (!main.empty) return false
      const result = commandCompletion(view.state.doc.toString(), main.head, catalog())
      if (!result) return false
      insert(view, result.from, result.to, result.options[0])
      return true
    } }])),
    keymap.of([...defaultKeymap, ...historyKeymap]),
  ]
  const editor = new EditorView({ parent, state: EditorState.create({ doc: document, extensions }) })
  return {
    get source() { return editor.state.doc.toString() },
    replace(source: string, focus = false) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: source },
        selection: { anchor: 0 },
        scrollIntoView: true,
      })
      if (focus) editor.focus()
    },
    highlight(spans: Span[], issue?: CommandIssue) {
      editor.dispatch({ effects: highlight.of({ spans, issue }) })
    },
    setLanguage(label: string, hint: string) {
      editor.dispatch({ effects: copy.reconfigure([
        EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off' }),
        placeholder(hint),
      ]) })
    },
  }
}
