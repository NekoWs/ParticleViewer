import { acceptCompletion, startCompletion } from '@codemirror/autocomplete'
import { insertTab, indentLess, toggleLineComment } from '@codemirror/commands'
import { EditorState, Prec } from '@codemirror/state'
import { keymap, type EditorView } from '@codemirror/view'
import { formulaTokens } from '../command/formula.ts'
import { splitCommands } from '../command/parse.ts'

export function editingKeys(formula = false) {
  return [
    EditorState.tabSize.of(2),
    EditorState.languageData.of(() => [{ commentTokens: { line: '#' } }]),
    Prec.highest(keymap.of([
      { key: 'Tab', run: view => {
        if (view.state.selection.ranges.every(range => range.empty) && acceptCompletion(view)) {
          startCompletion(view)
          return true
        }
        return insertTab(view)
      }, shift: indentLess, preventDefault: true },
      { key: 'Mod-/', run: view => toggleComment(view, formula), preventDefault: true },
    ])),
  ]
}

function toggleComment(view: EditorView, formula: boolean) {
  const { state } = view
  const source = state.doc.toString()
  const selection = state.selection.main
  const first = state.doc.lineAt(selection.from)
  const last = state.doc.lineAt(Math.max(selection.from, selection.to - 1))
  const structure = { blocks: [] as { from: number; to: number }[], comments: [] as { from: number; to: number }[] }
  if (formula) {
    structure.blocks.push({ from: 0, to: source.length })
    structure.comments = formulaTokens(source).filter(token => token.text.startsWith('/*'))
  } else splitCommands(source, false, structure)

  const { blocks, comments } = structure
  const existing = comments.find(({ from, to }) =>
    (from <= selection.from && selection.to <= to) ||
    (first.from <= from && to <= last.to && !source.slice(first.from, from).trim() && !source.slice(to, last.to).trim()))
  if (existing && source.slice(existing.to - 2, existing.to) === '*/') {
    const { from, to } = existing
    view.dispatch({ changes: [
      { from, to: from + (source[from + 2] === ' ' ? 3 : 2) },
      { from: to - (to > from + 5 && source[to - 3] === ' ' ? 3 : 2), to },
    ], userEvent: 'input.comment' })
    return true
  }

  // A whole command can be commented line by line. Inside a block, keep its delimiters active.
  const block = blocks.find(({ from, to }) => first.from <= to && last.to >= from &&
    (first.from >= from || last.to <= to || (selection.empty && from <= selection.head && selection.head <= to)))
  if (!block) return toggleLineComment(view)
  let from = Math.max(first.from, block.from)
  let to = Math.min(last.to, block.to)
  if (!selection.empty && selection.from >= block.from && selection.to <= block.to) {
    from = selection.from
    to = selection.to
  }
  for (const child of blocks) {
    if (child === block || child.from < block.from || child.to > block.to) continue
    if (from < child.from && child.from <= to && to <= child.to) to = Math.min(block.to, child.to + 1)
    if (child.from <= from && from <= child.to && child.to < to) {
      const header = state.doc.lineAt(child.from - 1)
      from = Math.max(block.from, header.from)
    }
  }
  const content = source.slice(from, to)
  if (content.includes('*/')) return false
  from += content.length - content.trimStart().length
  to = Math.max(from, to - (content.length - content.trimEnd().length))
  view.dispatch({ changes: [{ from, insert: '/* ' }, { from: to, insert: ' */' }], userEvent: 'input.comment' })
  return true
}
