import {
  BookOpen, ChartSpline, Check, ChevronDown, ChevronsLeft, ChevronsRight, Clipboard, Code, Hash,
  Crosshair, Download, Film, Globe, Grid2X2, Link2, Maximize, Minimize, Orbit, PanelBottom, PanelLeft, PanelRight, PanelTop,
  PanelsTopLeft, Pause, Pencil, PictureInPicture2, Pipette, Play, RotateCcw, SkipBack,
  SkipForward, Sparkles, Square, Terminal, TextWrap, Trash2, X, Image, FolderOpen, Ellipsis, ListIndentIncrease, createElement,
} from 'lucide'
import brandMarkUrl from '../assets/brand-logo.png?no-inline'
import { exampleGroups } from './examples.ts'
import { languages } from '../i18n/locale.ts'
import { DEFAULT_FILMSTRIP_SAMPLES, MAX_FILMSTRIP_SAMPLES } from '../preview/filmstrip.ts'
import { dockEdges, resizeEdges } from './dock-layout.ts'
import { editorTools } from './editor-tools.ts'

const icons = {
  docs: BookOpen, check: Check, down: ChevronDown, copy: Clipboard, terminal: Terminal,
  fit: Crosshair, globe: Globe, grid: Grid2X2, maximize: Maximize, minimize: Minimize, orbit: Orbit,
  play: Play, pause: Pause, reset: RotateCcw, stop: Square, previousFrame: SkipBack, nextFrame: SkipForward, sparkles: Sparkles,
  clear: Trash2, previousSecond: ChevronsLeft, nextSecond: ChevronsRight,
  texture: Image, folder: FolderOpen, close: X, format: ListIndentIncrease, edit: Pencil, wrap: TextWrap,
  dock: PanelsTopLeft, float: PictureInPicture2,
  top: PanelTop, right: PanelRight, bottom: PanelBottom, left: PanelLeft,
  chart: ChartSpline, code: Code, hash: Hash, pipette: Pipette, link: Link2, more: Ellipsis, download: Download, film: Film,
}
type IconName = keyof typeof icons

export const icon = (name: IconName) => createElement(icons[name], { 'aria-hidden': 'true', width: 18, height: 18, 'stroke-width': 1.65 })
const button = (id: string, drawing: IconName, key: string, className = 'icon-button', pressed = '') =>
  '<button type="button" class="' + className + '" id="' + id + '" data-tip="' + key + '"' + pressed +
  '><i data-icon="' + drawing + '"></i></button>'

export function mountLayout(root: HTMLElement) {
  const languageOptions = Object.entries(languages).map(([value, label]) => `
    <button class="language-option" type="button" data-language="${value}" role="option" aria-selected="false" tabindex="-1">
      <span lang="${value}">${label}</span><i data-icon="check"></i>
    </button>`).join('')
  const exampleTabs = exampleGroups.map(({ id }, index) => `
    <button type="button" role="tab" id="example-tab-${id}" aria-controls="example-group-${id}"
      aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-i18n="examples.group.${id}"></button>
  `).join('')
  const exampleOptions = exampleGroups.map(({ id, entries }, index) => `
    <div class="example-list" role="tabpanel" id="example-group-${id}" aria-labelledby="example-tab-${id}" ${index ? 'hidden' : ''}>
      ${entries.map(example => `
        <button class="example" type="button" data-example="${example.id}" aria-pressed="false">
          <canvas width="300" height="168" aria-hidden="true"></canvas>
          <span class="example-title" data-i18n="examples.${example.id}"></span>
          <i class="example-check" data-icon="check"></i>
        </button>
      `).join('')}
    </div>
  `).join('')
  root.innerHTML = `
    <header class="top-bar">
      <div class="brand">
        <img class="brand-mark" src="${brandMarkUrl}" alt="" width="38" height="38" />
        <h1 data-i18n="app.title"></h1>
        <span class="brand-divider"></span>
        <span class="brand-context" data-i18n="app.context"></span>
      </div>
      <div class="header-actions" id="site-actions">
        <button class="docs-button texture-button" type="button" id="textures" data-tip="textures.title">
          <i data-icon="texture"></i><span data-i18n="textures.title"></span>
        </button>
        <div class="language-control" id="language-control">
          <button class="language-trigger" id="language" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="language-options">
            <i data-icon="globe"></i><span id="language-value"></span><i class="language-chevron" data-icon="down"></i>
          </button>
          <div class="popup language-options" id="language-options" role="listbox" data-label="header.language" inert>${languageOptions}</div>
        </div>
        <a class="docs-button" href="https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md" target="_blank" rel="noopener noreferrer" data-tip="header.docs">
          <i data-icon="docs"></i><span data-i18n="header.docs"></span>
        </a>
      </div>
    </header>
    <div class="workspace" id="workspace" data-dock="left" data-floating="false">
      <aside class="sidebar">
        <section class="panel command-panel" aria-labelledby="command-heading">
          <div class="panel-heading editor-heading" id="editor-heading">
            <div class="heading-label"><i data-icon="terminal"></i><h2 id="command-heading" data-i18n="editor.title"></h2></div>
            <div class="button-row">
              ${button('dock-editor', 'dock', 'dock.editor', 'icon-button', ' aria-expanded="false" aria-controls="dock-choices"')}
              <div class="popup dock-choices" id="dock-choices" role="group" data-label="dock.editor" inert>
                ${dockEdges.map(edge => `<button type="button" data-edge="${edge}" aria-pressed="false"><i data-icon="${edge}"></i><span data-i18n="dock.${edge}"></span></button>`).join('')}
              </div>
              <div class="example-control" id="example-control">
                ${button('examples', 'sparkles', 'examples.title', 'icon-button', ' aria-expanded="false" aria-controls="examples-panel"')}
                <div class="popup example-popover" id="examples-panel" role="group" data-label="examples.title" inert>
                  <div class="example-tabs" role="tablist" data-label="examples.groups">${exampleTabs}</div>
                  <div class="example-scroll">${exampleOptions}</div>
                </div>
              </div>
              ${button('inspect-command', 'chart', 'editor.inspect', 'icon-button touch-inspect', ' aria-haspopup="dialog"')}
              <input id="command-file" type="file" accept=".mcfunction,.txt,text/plain,.png,.jpg,.jpeg,.webp" hidden />
              <div class="button-row editor-actions" id="editor-actions">
                ${button('open-command', 'folder', 'editor.open')}
                ${button('format-command', 'format', 'editor.format', 'icon-button', ' aria-keyshortcuts="Alt+Shift+F"')}
                ${button('wrap-lines', 'wrap', 'editor.wrapLines', 'icon-button', ' aria-pressed="true"')}
                ${button('copy', 'copy', 'editor.copy', 'icon-button', ' aria-haspopup="dialog" aria-controls="copy-commands-dialog"')}
                ${button('clear', 'clear', 'editor.clear')}
              </div>
              ${button('editor-tools', 'more', 'editor.tools', 'icon-button editor-tools-trigger', ' aria-haspopup="dialog" aria-controls="editor-tools-sheet" aria-expanded="false"')}
            </div>
          </div>
          <div class="command-input" id="editor"></div>
          <div class="diagnostics" id="diagnostics" aria-live="polite">
            <div class="diagnostic-content" id="diagnostic-content"></div>
          </div>
        </section>
      </aside>
      <div class="editor-splitter" id="editor-splitter" role="separator" tabindex="0" data-label="dock.resizeEditor" aria-controls="editor"></div>
      <section class="panel preview-panel" id="preview-panel" data-label="viewport.title">
        <div class="viewport-stage">
          <div class="canvas-host" id="viewport"></div>
          <a id="open-editor" class="open-editor" hidden><i data-icon="edit"></i><span data-i18n="viewport.openEditor"></span></a>
          <div class="floating-title-zone" id="move-preview" role="group" tabindex="0" data-label="dock.movePreview"></div>
          ${button('phone-tools', 'more', 'header.tools', 'icon-button phone-tools-trigger', ' aria-haspopup="dialog" aria-controls="phone-tools-sheet" aria-expanded="false"')}
          <div class="button-row viewport-actions" role="group" data-label="viewport.controls">
            ${button('grid', 'grid', 'viewport.grid', 'icon-button', ' aria-pressed="true"')}
            ${button('fit', 'fit', 'viewport.fit')}
            ${button('reset-view', 'reset', 'viewport.reset')}
            <span class="toolbar-divider"></span>
            ${button('float-preview', 'float', 'dock.floatPreview', 'icon-button', ' aria-pressed="false"')}
            ${button('share-preview', 'link', 'share.title', 'icon-button', ' aria-haspopup="dialog"')}
            ${button('export-preview', 'download', 'export.title', 'icon-button', ' aria-haspopup="dialog" aria-controls="export-dialog" disabled')}
          </div>
          <div class="viewport-info">
            <div class="view-mode"><span class="camera-dot"></span><span id="viewport-mode" data-i18n="viewport.perspective"></span></div>
            <div id="particle-count" class="particle-count"></div>
            <details id="particle-output-status" class="particle-output-status" hidden>
              <summary id="particle-output-count" aria-live="polite"></summary>
              <ul id="particle-output-fields"></ul>
            </details>
            <div id="texture-state" class="texture-state" role="status"></div>
          </div>
          <div class="viewport-empty" id="viewport-empty"><i data-icon="orbit"></i><span id="viewport-message"></span></div>
          <div class="axes" id="axes" aria-hidden="true">
            <div class="axis axis-x"><i></i><span>X</span></div>
            <div class="axis axis-y"><i></i><span>Y</span></div>
            <div class="axis axis-z"><i></i><span>Z</span></div>
            <div class="axis-origin"></div>
          </div>
          <span class="viewport-toast" id="viewport-toast" role="status"></span>
          <div class="command-drop" id="command-drop" aria-hidden="true" hidden>
            <div><i data-icon="folder"></i><span data-i18n="editor.dropHint"></span></div>
          </div>
        </div>
        <div class="timeline" id="timeline" role="group" data-label="timeline.title">
          <input id="progress" type="range" min="0" max="1" step="1" value="0" data-tip="timeline.drag" />
          <div class="timeline-controls">
            <div class="playback-actions">
              ${button('play', 'play', 'timeline.play', 'icon-button play-button')}
              ${button('replay', 'reset', 'timeline.replay', 'icon-button', ' aria-keyshortcuts="R"')}
              ${button('stop', 'stop', 'timeline.stop')}
            </div>
            <div class="readout"><output id="timecode">00:00.00</output><span class="readout-divider">/</span><span id="endcode">00:00.00</span></div>
            <div class="transport">
              ${button('previous-second', 'previousSecond', 'timeline.previousSecond')}
              ${button('previous-frame', 'previousFrame', 'timeline.previousFrame')}
              ${button('next-frame', 'nextFrame', 'timeline.nextFrame')}
              ${button('next-second', 'nextSecond', 'timeline.nextSecond')}
            </div>
            ${button('fullscreen', 'maximize', 'viewport.fullscreen')}
          </div>
        </div>
        <dialog class="panel export-dialog" id="export-dialog" aria-labelledby="export-title">
          <div class="panel-heading">
            <div class="heading-label"><i data-icon="download"></i><h2 id="export-title" data-i18n="export.title"></h2></div>
            ${button('export-close', 'close', 'export.close')}
          </div>
          <div class="export-body">
            <div class="export-range">
              <label><span data-i18n="export.start"></span><input id="export-start" type="number" min="0" step="any"></label>
              <label><span data-i18n="export.end"></span><input id="export-end" type="number" min="0" step="any"></label>
            </div>
            <div class="export-range">
              <label><span data-i18n="export.resolution"></span><select id="export-resolution">
                <option value="854x480">854 × 480</option>
                <option value="1280x720" selected>1280 × 720</option>
                <option value="1920x1080">1920 × 1080</option>
                <option value="2560x1440">2560 × 1440</option>
                <option value="480x854">480 × 854</option>
                <option value="720x1280">720 × 1280</option>
                <option value="1080x1920">1080 × 1920</option>
                <option value="1440x2560">1440 × 2560</option>
              </select></label>
              <label><span data-i18n="export.bitrate"></span><input id="export-bitrate" type="number" min="0.5" max="50" step="any" inputmode="decimal"></label>
            </div>
            <details class="export-advanced" id="export-advanced">
              <summary data-i18n="export.filmstripAdvanced"></summary>
              <div class="export-filmstrip">
                <div class="export-range">
                  <label><span data-i18n="export.filmstripMode"></span><select id="export-filmstrip-mode" aria-describedby="export-filmstrip-hint">
                    <option value="count" data-i18n="export.filmstripModeCount"></option>
                    <option value="interval" data-i18n="export.filmstripModeInterval"></option>
                    <option value="times" data-i18n="export.filmstripModeTimes"></option>
                  </select></label>
                  <label><span data-i18n="export.filmstripColumns"></span><input id="export-filmstrip-columns" type="number" min="1" step="1" inputmode="numeric"></label>
                  <label class="export-wide-field"><span data-i18n="export.filmstripCount"></span><input id="export-filmstrip-count" type="number" min="1" max="${MAX_FILMSTRIP_SAMPLES}" step="1" value="${DEFAULT_FILMSTRIP_SAMPLES}" inputmode="numeric"></label>
                  <label class="export-wide-field" hidden><span data-i18n="export.filmstripInterval"></span><input id="export-filmstrip-interval" type="number" min="0" step="any" value="1" inputmode="decimal"></label>
                  <label class="export-wide-field" hidden><span data-i18n="export.filmstripTimes"></span><input id="export-filmstrip-times" type="text" placeholder="0, 0.5, 1.25" spellcheck="false" aria-describedby="export-filmstrip-hint"></label>
                </div>
                <p id="export-filmstrip-hint" class="export-status"></p>
                <p id="export-filmstrip-status" class="export-status" role="status"></p>
                <div id="export-filmstrip-preview" class="export-filmstrip-preview" role="region" data-label="export.filmstripPreview" tabindex="0" hidden></div>
              </div>
            </details>
            <progress id="export-progress" max="1" data-label="export.progress" hidden></progress>
            <p id="export-status" class="export-status" role="status" hidden></p>
          </div>
          <div class="export-actions">
            <button type="button" id="export-cancel" data-i18n="export.cancel" hidden></button>
            <button type="button" id="export-png"><i data-icon="texture"></i><span data-i18n="export.png"></span></button>
            <button type="button" id="export-mp4" autofocus><i data-icon="film"></i><span data-i18n="export.mp4"></span></button>
          </div>
        </dialog>
        ${resizeEdges.map(edge => `<div class="floating-resize" data-resize="${edge}" aria-hidden="true"></div>`).join('')}
      </section>
      <div class="dock-guide" id="dock-guide" aria-hidden="true">
        <div class="dock-outline"></div>
        ${dockEdges.map(edge => `<span data-edge="${edge}"><i data-icon="${edge}"></i><span data-i18n="dock.${edge}"></span></span>`).join('')}
      </div>
    </div>
    <dialog class="panel phone-sheet examples-sheet" id="examples-sheet" data-label="examples.title">
      ${button('examples-close', 'close', 'examples.close', 'icon-button examples-close')}
    </dialog>
    <dialog class="panel phone-sheet tools-sheet" id="phone-tools-sheet" aria-labelledby="phone-tools-title">
      <div class="panel-heading">
        <h2 id="phone-tools-title" data-i18n="header.tools"></h2>
        ${button('phone-tools-close', 'close', 'header.closeTools')}
      </div>
    </dialog>
    <dialog class="panel phone-sheet tools-sheet" id="editor-tools-sheet" aria-labelledby="editor-tools-title">
      <div class="panel-heading">
        <h2 id="editor-tools-title" data-i18n="editor.tools"></h2>
        ${button('editor-tools-close', 'close', 'header.closeTools')}
      </div>
    </dialog>
    <dialog class="panel copy-commands-dialog" id="copy-commands-dialog" aria-labelledby="copy-commands-title">
      <div class="panel-heading">
        <div class="heading-label"><i data-icon="copy"></i><h2 id="copy-commands-title" data-i18n="copyCommands.title"></h2></div>
        ${button('copy-commands-close', 'close', 'copyCommands.close', 'icon-button', ' autofocus')}
      </div>
      <ol class="copy-commands-list" id="copy-commands-list"></ol>
      <p class="copy-commands-empty" id="copy-commands-empty" data-i18n="copyCommands.empty" hidden></p>
      <textarea class="copy-commands-fallback" id="copy-commands-fallback" readonly rows="3" data-label="copyCommands.title" hidden></textarea>
      <div class="copy-commands-footer">
        <p class="copy-commands-status" id="copy-commands-status" role="status"></p>
        <button class="copy-command-button" type="button" id="copy-commands-all"><i data-icon="copy"></i><span data-i18n="copyCommands.all"></span></button>
      </div>
    </dialog>
    <dialog class="panel share-dialog" id="share-dialog" aria-labelledby="share-title">
      <div class="panel-heading">
        <div class="heading-label"><i data-icon="link"></i><h2 id="share-title" data-i18n="share.title"></h2></div>
        ${button('share-close', 'close', 'share.close')}
      </div>
      <div class="share-body">
        <label class="share-option"><input type="checkbox" id="share-timeline" checked><span data-i18n="share.timeline"></span></label>
        <label class="share-option"><input type="checkbox" id="share-view" checked><span data-i18n="share.view"></span></label>
        <label class="share-option"><input type="checkbox" id="share-visual-code"><span data-i18n="share.visualCode"></span></label>
        <textarea id="share-value" class="share-value" readonly hidden rows="3" data-label="share.value"></textarea>
        <p class="share-status" id="share-status" role="status" hidden></p>
        <div class="share-actions">
          <button type="button" id="share-iframe"><i data-icon="code"></i><span data-i18n="share.iframe"></span></button>
          <button type="button" id="share-link"><i data-icon="copy"></i><span data-i18n="share.link"></span></button>
        </div>
        <div class="share-image">
          <img class="share-image-preview" id="share-image-preview" alt="" data-label="share.imagePreview" hidden />
          <p class="share-status" id="share-image-status" role="status" hidden></p>
          <div class="share-actions">
            <button type="button" id="share-png" disabled><i data-icon="download"></i><span data-i18n="share.png"></span></button>
            <button type="button" id="share-image-copy" disabled><i data-icon="copy"></i><span data-i18n="share.imageCopy"></span></button>
          </div>
        </div>
      </div>
    </dialog>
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
      <div class="texture-browser">
        <div id="texture-list" class="texture-list"></div>
        <section class="texture-preview" aria-labelledby="texture-preview-title">
          <div class="texture-preview-heading">
            <h3 id="texture-preview-title" data-i18n="textures.preview"></h3>
            ${button('texture-copy', 'copy', 'textures.copySelected')}
          </div>
          <div class="texture-preview-stage">
            <canvas id="texture-preview-image" width="240" height="180" aria-hidden="true"></canvas>
            <span id="texture-preview-message" role="status"></span>
          </div>
          <code class="texture-preview-name" id="texture-preview-name"></code>
          <div class="texture-preview-readout"><span id="texture-preview-size"></span><output id="texture-frame-index" for="texture-frame"></output></div>
          <div class="texture-transport">
            ${button('texture-previous', 'previousFrame', 'textures.previousFrame')}
            ${button('texture-play', 'play', 'textures.playFrames')}
            ${button('texture-next', 'nextFrame', 'textures.nextFrame')}
            <input id="texture-frame" type="range" min="0" max="1" value="0" step="1" data-label="textures.selectFrame" />
          </div>
        </section>
      </div>
    </dialog>
    <dialog class="panel color-dialog" id="color-dialog" aria-labelledby="color-title">
      <div class="panel-heading">
        <div class="heading-label"><i data-icon="pipette"></i><h2 id="color-title" data-i18n="color.title"></h2></div>
        ${button('color-close', 'close', 'color.close')}
      </div>
      <div class="color-body">
        <div class="color-plane" id="color-plane" tabindex="0" role="group" data-label="color.plane">
          <span id="color-point" aria-hidden="true"></span>
        </div>
        <div class="color-sliders">
          <label class="color-slider"><span data-i18n="color.hue"></span><input id="color-hue" type="range" min="0" max="360" step="1" /></label>
          <label class="color-slider"><span data-i18n="color.alpha"></span><input id="color-alpha" type="range" min="0" max="100" step=".1" /></label>
          <div class="color-chip" aria-hidden="true"><span id="color-original"></span><span id="color-current"></span></div>
        </div>
        <div class="color-modes" role="tablist" data-label="color.format">
          <button type="button" role="tab" id="color-tab-hsv" aria-controls="color-fields" aria-selected="true" data-mode="hsv">HSV</button>
          <button type="button" role="tab" id="color-tab-rgb" aria-controls="color-fields" aria-selected="false" data-mode="rgb" tabindex="-1">RGBA</button>
          <button type="button" role="tab" id="color-tab-hex" aria-controls="color-fields" aria-selected="false" data-mode="hex" tabindex="-1">HEX</button>
        </div>
        <div class="color-fields" id="color-fields" role="tabpanel" aria-labelledby="color-tab-hsv"></div>
        <p class="color-error" id="color-error" role="status" hidden></p>
      </div>
      <div class="color-footer">
        <button class="color-cancel" id="color-cancel" type="button" data-i18n="color.cancel"></button>
        <button class="color-apply" id="color-apply" type="button" data-i18n="color.apply"></button>
      </div>
    </dialog>
    <dialog class="panel formula-dialog" id="formula-dialog" aria-labelledby="formula-title">
      <div class="panel-heading">
        <div class="heading-label"><i data-icon="chart"></i><h2 id="formula-title" data-i18n="formula.title"></h2></div>
        ${button('formula-close', 'close', 'formula.close')}
      </div>
      <div class="formula-body">
        <div class="formula-source">
          <div class="formula-source-heading">
            <span id="formula-code-label" data-i18n="formula.source"></span>
            <button type="button" id="formula-apply" data-i18n="formula.apply" hidden></button>
          </div>
          <div class="formula-code" id="formula-code"></div>
        </div>
        <div class="formula-settings">
          <div class="formula-axes-row"><span data-i18n="formula.horizontal"></span><div class="formula-axes" id="formula-axes" role="group" data-label="formula.horizontal"></div></div>
          <div class="formula-inputs" id="formula-inputs"></div>
          <p class="formula-context" data-i18n="formula.context"></p>
        </div>
        <div class="formula-cursor" id="formula-cursor" hidden>
          <output id="formula-x" for="formula-progress"></output>
          <input id="formula-progress" type="range" min="0" step="1" data-label="formula.cursor"/>
        </div>
        <p class="formula-status" id="formula-status" role="status" hidden></p>
        <div class="formula-plots" id="formula-plots"></div>
      </div>
    </dialog>
  `
  for (const element of root.querySelectorAll<HTMLElement>('[data-icon]')) element.replaceChildren(icon(element.dataset.icon as IconName))
  editorTools(root)
}
