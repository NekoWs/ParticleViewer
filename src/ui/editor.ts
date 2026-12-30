import { Compartment, EditorState, Prec, StateEffect, StateField, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, lineNumbers, placeholder, tooltips, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands'
import { pickedCompletion, type Completion } from '@codemirror/autocomplete'
import type { CommandIssue, Span } from '../command/input.ts'
import type { FormulaInspection } from '../command/formula.ts'
import { commandCompletion, type Candidate } from '../command/completion.ts'
import { formatCommands } from '../command/format.ts'
import { animatedTooltipHost, caretArgumentHint, editorAutocomplete, keywordHover, tooltipViewport } from './editor-hints.ts'
import { editingKeys } from './editor-keys.ts'

const followTouchCaret = ViewPlugin.fromClass(class {
  private observer: ResizeObserver
  private viewport: VisualViewport | null

  constructor(private view: EditorView) {
    this.viewport = view.dom.ownerDocument.defaultView?.visualViewport ?? null
    this.observer = new ResizeObserver(this.follow)
    this.observer.observe(view.scrollDOM)
    this.viewport?.addEventListener('resize', this.follow)
    this.viewport?.addEventListener('scroll', this.follow)
  }

  update({ docChanged, selectionSet, focusChanged }: ViewUpdate) {
    if (docChanged || selectionSet || focusChanged) this.follow()
  }

  private follow = () => {
    if (!this.view.hasFocus || !this.view.dom.ownerDocument.documentElement.hasAttribute('data-keyboard-editor')) return
    this.view.requestMeasure({
      key: this,
      read: view => {
        const doc = view.dom.ownerDocument
        if (!view.hasFocus || !doc.documentElement.hasAttribute('data-keyboard-editor')) return
        const position = view.state.selection.main.head
        const caret = view.coordsAtPos(position)
        if (!caret) return { position }
        const scroller = view.scrollDOM.getBoundingClientRect()
        const top = Math.max(scroller.top, this.viewport?.offsetTop ?? 0) + 8
        const bottom = Math.min(scroller.bottom, (this.viewport?.offsetTop ?? 0) +
          (this.viewport?.height ?? doc.documentElement.clientHeight)) - 8
        if (top >= bottom) return
        const offset = caret.bottom > bottom ? caret.bottom - bottom : Math.min(0, caret.top - top)
        return { offset }
      },
      write: (movement, view) => {
        if (movement?.offset) view.scrollDOM.scrollTop += movement.offset
        else if (movement?.position !== undefined) {
          const position = movement.position
          requestAnimationFrame(() => {
            if (view.hasFocus && view.state.selection.main.head === position &&
              view.dom.ownerDocument.documentElement.hasAttribute('data-keyboard-editor')) {
              view.dispatch({ effects: EditorView.scrollIntoView(position, { y: 'nearest', yMargin: 8 }) })
            }
          })
        }
      },
    })
  }

  destroy() {
    this.observer.disconnect()
    this.viewport?.removeEventListener('resize', this.follow)
    this.viewport?.removeEventListener('scroll', this.follow)
  }
})

const highlight = StateEffect.define<{ spans: Span[]; formulas: FormulaInspection[]; issue?: CommandIssue }>()
const lineWrappingKey = 'particle-viewer.editor.lineWrapping'
const colors = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(highlight)) continue
      const { spans, issue, formulas } = effect.value
      const errorStart = issue?.kind === 'error' ? issue.offset : transaction.newDoc.length
      const ranges = []
      for (const span of spans) {
        const until = Math.min(span.to, errorStart)
        if (span.from < until) ranges.push(Decoration.mark({ class: 'syntax-' + span.kind }).range(span.from, until))
      }
      for (const formula of formulas) {
        if (formula.from < formula.to) ranges.push(Decoration.mark({ class: 'formula-fragment' }).range(formula.from, formula.to))
      }
      if (errorStart < transaction.newDoc.length) {
        const line = transaction.newDoc.lineAt(errorStart)
        const rest = transaction.newDoc.sliceString(errorStart, line.to)
        const length = /^\S+/.exec(rest)?.[0].length ?? 1
        ranges.push(Decoration.mark({ class: 'syntax-error' }).range(errorStart, errorStart + length))
      }
      value = Decoration.set(ranges, true)
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

export function makeEditor(parent: HTMLElement, document: string, changed: (source: string, typing: boolean) => void,
  catalog: () => ReadonlyMap<string, number>, describe: (frames: number) => string, inspect: (offset: number, pointer?: boolean) => boolean,
  formatFeedback: (skipped: boolean) => void, embedded = false) {
  const copy = new Compartment()
  const wrapping = new Compartment()
  const tooltipHost = animatedTooltipHost(parent.ownerDocument.body)
  if (embedded) tooltipHost.parent.classList.add('particle-editor-embedded-tooltips')
  let wrapLines = true
  try { wrapLines = localStorage.getItem(lineWrappingKey) !== 'false' } catch { /* Keep the default when storage is unavailable. */ }
  const format = (view: EditorView) => {
    const { changes, skipped } = formatCommands(view.state.doc.toString())
    if (changes.length) view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input.format' })
    if (changes.length || skipped) formatFeedback(skipped)
    return true
  }
  const insert = (view: EditorView, from: number, to: number, candidate: Candidate, option?: Completion) => {
    const suffix = view.state.sliceDoc(to, to + 1)
    const separated = candidate.kind !== 'formula'
    const space = separated && (suffix === ' ' || suffix === '\t')
    const text = candidate.insert + (separated && !space ? ' ' : '')
    view.dispatch({
      changes: { from, to, insert: text }, selection: { anchor: from + text.length + Number(space) },
      annotations: option ? pickedCompletion.of(option) : undefined, userEvent: 'input.complete',
    })
  }
  const extensions: Extension[] = [
    colors,
    caretArgumentHint,
    keywordHover,
    followTouchCaret,
    lineNumbers(),
    wrapping.of(wrapLines ? EditorView.lineWrapping : []),
    copy.of([]),
    EditorView.updateListener.of(update => {
      if (update.docChanged) changed(update.state.doc.toString(), update.transactions.some(transaction => transaction.isUserEvent('input.type')))
    }),
    history(),
    EditorView.domEventHandlers({ mousedown(event, view) {
      if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return false
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
      if (position === null || !inspect(position, true)) return false
      event.preventDefault()
      return true
    } }),
    tooltips({ parent: tooltipHost.parent, tooltipSpace: tooltipViewport }),
    editorAutocomplete((source, caret) => commandCompletion(source, caret, catalog()), { describeFrames: describe, apply: insert }),
    editingKeys(),
    Prec.highest(keymap.of([{ key: 'Alt-Shift-f', run: format }, { key: 'Ctrl-Enter', run: view => inspect(view.state.selection.main.head) },
      { key: 'Meta-Enter', run: view => inspect(view.state.selection.main.head) }])),
    keymap.of([...defaultKeymap, ...historyKeymap]),
  ]
  if (embedded) extensions.push(EditorView.editorAttributes.of({ class: 'particle-editor-embedded' }))
  const editor = new EditorView({ parent, state: EditorState.create({ doc: document, extensions }) })
  return {
    get source() { return editor.state.doc.toString() },
    get lineWrapping() { return wrapLines },
    focus() { editor.focus() },
    selectField(from: number, to: number) {
      if (from < 0 || from >= to || to > editor.state.doc.length) return
      editor.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
      editor.focus()
    },
    destroy() {
      editor.destroy()
      tooltipHost.destroy()
    },
    toggleLineWrapping() {
      wrapLines = !wrapLines
      editor.dispatch({ effects: wrapping.reconfigure(wrapLines ? EditorView.lineWrapping : []) })
      try { localStorage.setItem(lineWrappingKey, String(wrapLines)) } catch { /* Apply the setting for this visit. */ }
    },
    format(focus = false) {
      format(editor)
      if (focus) editor.focus()
    },
    inspectSelection() { return inspect(editor.state.selection.main.head) },
    replaceArgument(from: number, to: number, insert: string) {
      editor.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input' })
    },
    replace(source: string, focus = false, separateUndo = false) {
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: source },
        selection: { anchor: 0 },
        scrollIntoView: true,
        annotations: separateUndo ? isolateHistory.of('full') : undefined,
      })
      if (focus) editor.focus()
    },
    highlight(spans: Span[], issue?: CommandIssue, formulas: FormulaInspection[] = []) {
      editor.dispatch({ effects: highlight.of({ spans, issue, formulas }) })
    },
    setLanguage(label: string, hint: string) {
      editor.dispatch({ effects: copy.reconfigure([
        EditorView.contentAttributes.of({ 'aria-label': label, 'aria-keyshortcuts': 'Control+Enter Alt+Shift+F', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off' }),
        placeholder(hint),
      ]) })
    },
  }
}
