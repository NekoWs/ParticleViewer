import { parseCommand, type ParseResult } from './command/parse.ts'
import { t } from './i18n/locale.ts'
import { makeEditor } from './ui/editor.ts'
import './editor.css'

export interface ParticleEditorOptions {
  source?: string
  label?: string
  placeholder?: string
  /** Called for document edits including undo, redo, completion and formatting. */
  onChange?: (source: string, typing: boolean) => void
  onFormat?: (skipped: boolean) => void
  textureFrames?: () => ReadonlyMap<string, number>
}

export interface ParticleEditor {
  readonly source: string
  readonly lineWrapping: boolean
  /** Returns the current parser issue and warnings, including before highlighting updates. */
  readonly diagnostics: Pick<ParseResult, 'issue' | 'warnings'>
  /** Replaces the document as a separate undo step without calling onChange. */
  setSource(source: string): void
  focus(): void
  /** Focus a field at document offsets [from, to). Ignore ranges outside the current draft. */
  selectField(from: number, to: number): void
  format(): void
  toggleLineWrapping(): void
  destroy(): void
}

export interface MountedParticleEditor extends ParticleEditor {
  /** Update the accessible name and empty document hint without resetting history. */
  setLanguage(label: string, placeholder: string): void
}

export function mountParticleEditor(parent: HTMLElement, options: ParticleEditorOptions = {}): MountedParticleEditor {
  const emptyCatalog = new Map<string, number>()
  let replacing = false
  let destroyed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let parsedFor: string | undefined
  let parsed: ParseResult
  const editor = makeEditor(parent, options.source ?? '', (source, typing) => {
    clearTimeout(timer)
    timer = setTimeout(updateHighlight, 90)
    if (!replacing) options.onChange?.(source, typing)
  }, options.textureFrames ?? (() => emptyCatalog), count => t('textures.frames', { count }), () => false,
  skipped => options.onFormat?.(skipped), true)

  function currentParse() {
    const source = editor.source
    if (source !== parsedFor) {
      parsed = parseCommand(source)
      parsedFor = source
    }
    return parsed
  }

  function updateHighlight() {
    const { spans, issue, formulas } = currentParse()
    editor.highlight(spans, issue, formulas)
  }

  editor.setLanguage(options.label ?? t('editor.label'), options.placeholder ?? t('editor.placeholder'))
  updateHighlight()
  return {
    get source() { return editor.source },
    get lineWrapping() { return editor.lineWrapping },
    get diagnostics() {
      const { issue, warnings } = currentParse()
      return { issue, warnings: [...warnings] }
    },
    setSource(source) {
      const normalized = source.replace(/\r\n?/g, '\n')
      if (editor.source === normalized) return
      replacing = true
      try {
        editor.replace(normalized, false, true)
      } finally {
        replacing = false
      }
    },
    setLanguage: editor.setLanguage,
    focus: editor.focus,
    selectField: editor.selectField,
    format: editor.format,
    toggleLineWrapping: editor.toggleLineWrapping,
    destroy() {
      if (destroyed) return
      destroyed = true
      clearTimeout(timer)
      editor.destroy()
    },
  }
}
