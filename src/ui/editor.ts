import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { autocompletion } from '@codemirror/autocomplete'
import type { CommandIssue, Span } from '../command/input.ts'
import { textureCandidates } from '../assets/texture-reference.ts'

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
  const extensions: Extension[] = [
    colors,
    lineNumbers(),
    EditorView.lineWrapping,
    copy.of([]),
    EditorView.updateListener.of(update => {
      if (update.docChanged) changed(update.state.doc.toString())
    }),
    history(),
    autocompletion({ activateOnTyping: true, maxRenderedOptions: 12, override: [context => {
      const typed = context.matchBefore(/(?:^|\s)texture[ \t]+(?:"[^"\r\n]*|[^\s"]*)$/)
      if (!typed) return null
      const prefix = typed.text.trimStart().replace(/^texture[ \t]+/, '')
      const tail = context.state.sliceDoc(context.pos, context.state.doc.length)
      const suffix = prefix.startsWith('"') ? /^[^"\r\n]*"?/.exec(tail)?.[0] ?? '' : /^\S*/.exec(tail)?.[0] ?? ''
      const options = textureCandidates(prefix, catalog()).map(item => ({ label: item.label, apply: item.apply, detail: describe(item.frames), type: 'constant' }))
      return { from: context.pos - prefix.length, to: context.pos + suffix.length, options, filter: false }
    }] }),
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
