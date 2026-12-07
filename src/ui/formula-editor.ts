import { acceptCompletion } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { EditorState, Prec, StateField } from '@codemirror/state'
import { Decoration, EditorView, keymap, tooltips } from '@codemirror/view'
import type { CommandCompletion } from '../command/completion.ts'
import { colorFormula, formulaTokens } from '../command/formula.ts'
import { CommandInput } from '../command/input.ts'
import { animatedTooltipHost, editorAutocomplete, tooltipViewport } from './editor-hints.ts'

function highlightFormula(value: string) {
  const input = new CommandInput(value)
  const offsets = Array.from({ length: value.length + 1 }, (_, index) => index)
  colorFormula(input, { offsets, value, from: 0, to: value.length }, formulaTokens(value))
  return Decoration.set(input.spans.map(span => Decoration.mark({ class: 'syntax-' + span.kind }).range(span.from, span.to)))
}

const syntax = StateField.define({
  create: state => highlightFormula(state.doc.toString()),
  update: (previous, transaction) => transaction.docChanged ? highlightFormula(transaction.newDoc.toString()) : previous,
  provide: field => EditorView.decorations.from(field),
})

export function makeFormulaEditor(parent: HTMLElement, dialog: HTMLDialogElement, changed: (source: string) => void,
  complete: (source: string, caret: number, explicit: boolean) => CommandCompletion | undefined) {
  const extensions = [
    syntax, history(), EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      'aria-labelledby': 'formula-code-label', 'aria-describedby': 'formula-status',
      spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off', autocomplete: 'off',
    }),
    EditorView.updateListener.of(update => { if (update.docChanged) changed(update.state.doc.toString()) }),
    tooltips({ parent: animatedTooltipHost(dialog), position: 'absolute', tooltipSpace: tooltipViewport }),
    editorAutocomplete(complete),
    Prec.highest(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
    keymap.of([...defaultKeymap, ...historyKeymap]),
  ]
  const editor = new EditorView({ parent, state: EditorState.create({ extensions }) })
  return {
    get source() { return editor.state.doc.toString() },
    reset(doc: string) { editor.setState(EditorState.create({ doc, extensions })) },
    setInvalid(invalid: boolean) { editor.contentDOM.setAttribute('aria-invalid', String(invalid)) },
    focus() { editor.focus() },
  }
}
