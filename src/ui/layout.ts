import {
  Aperture, BookOpen, Box, Check, ChevronDown, ChevronsLeft, ChevronsRight, Clipboard, Command,
  Crosshair, Globe, Grid2X2, Maximize, Minimize, Mouse, Orbit, Pause, Play, RotateCcw, SkipBack,
  SkipForward, Sparkles, Terminal, Trash2, Waves, X, Image, FolderOpen, createElement,
} from 'lucide'
import { examples } from './examples.ts'
import { languages } from '../i18n/locale.ts'

const icons = {
  aperture: Aperture, docs: BookOpen, sphere: Box, check: Check, down: ChevronDown, copy: Clipboard, terminal: Terminal,
  fit: Crosshair, globe: Globe, grid: Grid2X2, maximize: Maximize, minimize: Minimize, mouse: Mouse, orbit: Orbit,
  play: Play, pause: Pause, reset: RotateCcw, previousFrame: SkipBack, nextFrame: SkipForward, sparkles: Sparkles,
  clear: Trash2, waves: Waves, previousSecond: ChevronsLeft, nextSecond: ChevronsRight, command: Command,
  texture: Image, folder: FolderOpen, close: X,
}
type IconName = keyof typeof icons

export const icon = (name: IconName) => createElement(icons[name], { 'aria-hidden': 'true', width: 18, height: 18, 'stroke-width': 1.65 })
const button = (id: string, drawing: IconName, key: string, className = 'icon-button', pressed = '') =>
  '<button type="button" class="' + className + '" id="' + id + '" data-tip="' + key + '"' + pressed +
  '><i data-icon="' + drawing + '"></i></button>'

export function mountLayout(root: HTMLElement) {
  const languageOptions = Object.entries(languages).map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('')
  const exampleOptions = examples.map(({ id, icon: name }) => `
    <button class="example" type="button" data-example="${id}" aria-pressed="false">
      <span class="example-icon" data-example-icon="${id}"><i data-icon="${name}"></i></span>
      <span class="example-text">
        <span class="example-name" data-i18n="examples.${id}"></span>
        <span class="example-description" data-i18n="examples.${id}Description"></span>
      </span>
      <i class="example-check" data-icon="check"></i>
    </button>
  `).join('')
  root.innerHTML = `
    <header class="top-bar">
      <div class="brand">
        <div class="brand-mark"><i data-icon="aperture"></i></div>
        <h1 data-i18n="app.title"></h1>
        <span class="brand-divider"></span>
        <span class="brand-context" data-i18n="app.context"></span>
      </div>
      <div class="header-actions">
        <button class="docs-button texture-button" type="button" id="textures" data-tip="textures.title">
          <i data-icon="texture"></i><span data-i18n="textures.title"></span>
        </button>
        <label class="language-control">
          <i data-icon="globe"></i>
          <select id="language" data-tip="header.language">${languageOptions}</select>
          <i class="language-chevron" data-icon="down"></i>
        </label>
        <a class="docs-button" href="https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md" target="_blank" rel="noopener noreferrer" data-tip="header.docs">
          <i data-icon="docs"></i><span data-i18n="header.docs"></span>
        </a>
      </div>
    </header>
    <div class="workspace">
      <aside class="sidebar">
        <section class="panel command-panel" aria-labelledby="command-heading">
          <div class="panel-heading">
            <div class="heading-label"><i data-icon="terminal"></i><h2 id="command-heading" data-i18n="editor.title"></h2></div>
            <div class="button-row">
              ${button('copy', 'copy', 'editor.copy')}
              ${button('clear', 'clear', 'editor.clear')}
            </div>
          </div>
          <div class="command-input" id="editor"></div>
          <div class="editor-footer">
            <span class="command-state" id="state"><i class="status-dot"></i><span id="state-text"></span></span>
            <span class="editor-metric" id="characters"></span>
          </div>
          <div class="diagnostics" id="diagnostics" aria-live="polite">
            <div class="diagnostic-content" id="diagnostic-content"></div>
          </div>
        </section>
        <section class="panel example-panel" aria-labelledby="examples-heading">
          <div class="panel-heading">
            <div class="heading-label"><i data-icon="sparkles"></i><h2 id="examples-heading" data-i18n="examples.title"></h2></div>
          </div>
          <div class="example-list">${exampleOptions}</div>
        </section>
      </aside>
      <section class="panel preview-panel" id="preview-panel" aria-labelledby="preview-heading">
        <div class="panel-heading viewport-toolbar">
          <div class="heading-label">
            <i data-icon="sphere"></i><h2 id="preview-heading" data-i18n="viewport.title"></h2>
          </div>
          <div class="button-row viewport-actions">
            ${button('grid', 'grid', 'viewport.grid', 'icon-button', ' aria-pressed="true"')}
            ${button('fit', 'fit', 'viewport.fit')}
            ${button('reset-view', 'reset', 'viewport.reset')}
            <span class="toolbar-divider"></span>
            ${button('fullscreen', 'maximize', 'viewport.fullscreen')}
          </div>
        </div>
        <div class="viewport-stage">
          <div class="canvas-host" id="viewport"></div>
          <div class="viewport-info">
            <div class="view-mode"><span class="camera-dot"></span><span data-i18n="viewport.perspective"></span></div>
            <div id="particle-count" class="particle-count"></div>
            <div id="texture-state" class="texture-state" role="status"></div>
          </div>
          <div class="viewport-empty" id="viewport-empty"><i data-icon="orbit"></i><span id="viewport-message"></span></div>
          <div class="viewport-hints">
            <i data-icon="mouse"></i>
            <span data-i18n="viewport.orbit"></span><b></b>
            <span data-i18n="viewport.zoom"></span><b></b>
            <span data-i18n="viewport.pan"></span>
          </div>
          <div class="axes" id="axes" aria-hidden="true">
            <div class="axis axis-x"><i></i><span>X</span></div>
            <div class="axis axis-y"><i></i><span>Y</span></div>
            <div class="axis axis-z"><i></i><span>Z</span></div>
            <div class="axis-origin"></div>
          </div>
          <span class="viewport-toast" id="viewport-toast" role="status"></span>
        </div>
        <div class="timeline" aria-labelledby="timeline-heading">
          <div class="timeline-top">
            <h2 id="timeline-heading" data-i18n="timeline.title"></h2>
            <div class="transport">
              ${button('previous-second', 'previousSecond', 'timeline.previousSecond')}
              ${button('previous-frame', 'previousFrame', 'timeline.previousFrame')}
              ${button('play', 'play', 'timeline.play', 'icon-button play-button')}
              ${button('next-frame', 'nextFrame', 'timeline.nextFrame')}
              ${button('next-second', 'nextSecond', 'timeline.nextSecond')}
            </div>
            <div class="readout"><output id="timecode">00:00.00</output><span class="readout-divider">/</span><span id="endcode">00:00.00</span></div>
          </div>
          <div class="scrubber">
            <input id="progress" type="range" min="0" max="1" step="1" value="0" data-tip="timeline.drag" />
            <div class="ruler" id="ruler" aria-hidden="true"></div>
          </div>
          <div class="timeline-footer"><span id="frame-index"></span><span id="tick-rate"></span></div>
        </div>
      </section>
    </div>
    <dialog class="panel texture-dialog" id="textures-dialog" aria-labelledby="textures-title">
      <div class="panel-heading">
        <div class="heading-label"><i data-icon="texture"></i><h2 id="textures-title" data-i18n="textures.heading"></h2></div>
        ${button('texture-close', 'close', 'textures.close')}
      </div>
      <div class="texture-tools">
        <input id="texture-search" type="search" data-tip="textures.search" />
        <button id="texture-import" class="docs-button" type="button" data-tip="textures.import"><i data-icon="folder"></i><span data-i18n="textures.import"></span></button>
        <input id="texture-files" type="file" hidden multiple accept=".zip,.jar,.png,.obj" />
      </div>
      <div class="texture-intro"><span data-i18n="textures.summary"></span><span id="texture-import-status" aria-live="polite"></span></div>
      <div id="texture-list" class="texture-list"></div>
    </dialog>
  `
  for (const element of root.querySelectorAll<HTMLElement>('[data-icon]')) element.replaceChildren(icon(element.dataset.icon as IconName))
}
