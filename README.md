# Particle Viewer

English · [简体中文](README.zh-CN.md)

Particle Viewer is a browser-based 3D previewer for Minecraft ParticleDrawing commands. It supports live editing, interactive playback, embeddable scenes, and export to MP4 and timestamped filmstrips.

[Live preview](https://nekows.github.io/ParticleViewer/) · [ParticleDrawing mod](https://github.com/NekoWs/ParticleDrawing) · [Command reference](https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md)

## Features

- Edit `/pdraw` commands and multi-command `.mcfunction` snippets with syntax highlighting, contextual completion, and local diagnostics. Drop a `.mcfunction` file onto the editor or preview to load it as the current script.
- Check instance rendering hints below the editor. Select a hint to jump to the field. Counts describe the initial selection. In game, use `/pdperf on` and `/pdperf` to check actual draws, culling, and simulation lanes.
- Toggle **Wrap lines** in the editor toolbar or under **More editor tools** when space is limited. The browser remembers your choice.
- Inspect formulas as curves and edit colors with HSV, RGBA, or HEX controls.
- Open the editor’s sparkles button to browse 16 built-in examples across Quick Start, Compose 3D, Emitters & Motion, and Showcases. Select any example to preview and edit its commands immediately.
- Orbit, pan, and zoom in the 3D viewport. Play, scrub, or step through the simulation by frame or second.
- Dock and resize the editor or float the 3D scene. Browse animated particle textures and import local resource packs.
- On phones and tablets, drag with one finger to orbit and pinch with two fingers to zoom. Tap a formula or color in the editor, then tap the inspection button in its toolbar.
- Share the current command as a link or iframe. Download a PNG still, an MP4 or a timestamped PNG filmstrip from the preview toolbar, or use the CLI to export stills, videos, and filmstrips.

### Browser downloads

Open **Download playback** in the preview toolbar. The start and end times default to the full timeline. Current frame PNGs, filmstrips and videos use the current camera and grid setting. The filmstrip defaults to eight evenly spaced frames in one row. Open **Advanced filmstrip settings** to choose a frame count, a fixed interval, or a comma-separated list of timeline timestamps, and set the column count. The preview updates as you change the range or sampling settings. A filmstrip can contain up to 30 frames.

MP4 exports run at 30 fps for up to 60 seconds per clip. Browser MP4 export requires a secure context such as HTTPS or localhost and a browser that supports H.264 encoding through WebCodecs.

Choose landscape or portrait presets up to 4K, or select **Custom** to enter dimensions from 64 to 4096 pixels per edge. Choose a preset ratio or use **Lock current ratio** to preserve a custom proportion while editing either edge. MP4 requires even dimensions and a compatible device and encoder. Filmstrips use thumbnails by default. Enable **Render each frame at the selected resolution** in advanced settings for larger frames.

For MP4, enter a target bitrate from 0.5 to 50 Mbps, or leave it blank to use the automatic target shown for that resolution. The encoder varies the bitrate with scene complexity.

MP4 files are produced with [Mediabunny](https://github.com/Vanilagy/mediabunny), whose source is available under the MPL-2.0 license.

## Quick start

You need Node.js 22.18 or later, npm, and a browser with WebGL 2 or Canvas 2D support.

If WebGL 2 cannot initialize, the editor, shared previews, and exports automatically use Canvas 2D. Camera controls, playback, animated particle textures, and bloom work in this mode. Canvas 2D sorts projected draws by camera depth and represents cube and octahedron models with flat sprites. WebGL 2 provides per-pixel depth testing and depth fade. Dense scenes may render more slowly in Canvas 2D.

```sh
git clone https://github.com/NekoWs/ParticleViewer.git
cd ParticleViewer
npm ci
npm run dev
```

Open the URL printed by Vite, usually [http://localhost:5173](http://localhost:5173), and paste a command into the editor.

```mcfunction
pdraw draw helix at ~ ~1 ~ radius 1.9 height 4.3 turns 3 count 100 \
  look gradient #47dfd0 #c6f985 style soft_dot size 0.13 glow additive emission 2 \
  life 240 stagger 1 enter fade_grow 12 \
  then spin 0 1 0 2
```

Start each command with `pdraw` or `/pdraw`. A trailing `\` explicitly continues the command on the next line. You can also wrap a command across lines without the marker. **Copy command** opens a dialog with a preview of each command. Select a preview to expand the full command. Copy any command on its own or use **Copy all** to copy them together. Each copied command fits on one line, including the leading slash and the separators Minecraft chat requires.

The preview also reads `execute as @p run pdraw camera …` in data pack functions. The camera and particles can share the same origin through relative coordinates.

In `pdraw draw` and `pdraw particle draw`, a figure with no `at` uses the command origin (`at ~ ~ ~`). For example, `pdraw draw circle radius 3` centers the circle there. Each `also` figure can specify its own `at`. Use `from … to …` for line and beam endpoints.

### Particle color and transparency

Add `look color aqua emission 1.6 bloom custom` to control bloom intensity. With no shader pack in the viewer, `auto` and `custom` use the built-in bloom. `native` leaves the particle visible without an extra halo. Its in-game glow depends on the shader pack.

Both preview renderers sort translucent particles from back to front. `glow normal` and `glow none` use source-over blending, and `glow additive` adds light at its sorted depth. Opaque coverage and translucent layers also affect the light that reaches the bloom buffer. The WebGL renderer discards translucent fragments at an effective alpha of 0.001 or below. Add `?transparency=oit` to the viewer URL to enable the optional weighted WebGL path on supported hardware.

`rgb()` in a formula and a hexadecimal color in `look color` both use display RGB values. An untextured, full-bright gray of `rgb(0.1, 0.1, 0.1)` displays near 26/255 before world fog or bloom.

Formula functions retain their usual mathematical results. A non-finite position hides that particle for the current frame, and non-finite appearance components are bounded before rendering. NaN becomes zero. The preview status shows the current frame's NaN and infinity counts and the affected layers and fields.

The framebuffer regression runs the same [rendering fixture](test/fixtures/render-parity.mcfunction) in WebGL and forced Canvas 2D. The fixture also runs in ParticleDrawing's Minecraft client. Run the browser checks with `node --test test/particle-render-parity.test.ts`.

### Editor and playback controls

| Action | Control |
| --- | --- |
| Browse and accept suggestions | Up/Down to browse, Tab to accept |
| Insert a tab or indent selected lines | Tab when completion is closed |
| Outdent the current line or selected lines | Shift+Tab |
| Toggle comments | Ctrl+/ |
| Format commands | Format code in the editor toolbar or Alt+Shift+F |
| Inspect and edit a formula | Ctrl+click or Ctrl+Enter inside the formula |
| Open the color picker | Ctrl+click a named color, HEX value, or a `color(...)` call with numeric constants |
| Play or pause | Click the scene without dragging, or press Space |
| Replay from the start | Click Replay or press R |
| Stop and return to the start | Click Stop |
| Seek by one second | Left/Right |
| Step by one frame | Shift+Left/Right |

### Embed the command editor

Install a Particle Viewer checkout or package tarball in your frontend project. Import the editor entry with a bundler that supports TypeScript and CSS, such as Vite. Give the host element a height.

```ts
import { mountParticleEditor } from 'particle-viewer/src/editor.ts'

const editor = mountParticleEditor(document.querySelector<HTMLElement>('#editor')!, {
  source: 'pdraw draw circle radius 3',
  onChange: source => saveDraft(source),
})
```

The editor handles highlighting, completion, argument hints, and parsing in the browser. Read `editor.source` for the current code and `editor.diagnostics` for its parser issue and warnings. `editor.setSource(source)` loads a draft as one undo step and skips the change callback. Use `editor.selectField(from, to)` to focus a diagnostic range in the current draft. The end offset is exclusive. User edits, formatting, undo, and redo call `onChange`. Call `editor.format()` or `editor.toggleLineWrapping()` from your toolbar, and call `editor.destroy()` when removing it.

## Compose editable effects

The Armillary ring and mark presets use `pdraw particle compose`. Repeat groups expose `index`, `u`, and `count`. Put shared transforms in the enclosing group. Declare a `path circle` as a non-rendering guide, then use `along path count ... as ...` for evenly spaced decorations, `draw path at (turns) render points samples 1` for one point, or `draw path from (start) to (end) render ribbon samples N` for a directed ribbon. Turns are not wrapped before interpolation, so negative turns and crossings of the seam work in either direction. `path.u` is the current turn in a draw's offsets and look, while `sample.u` always runs from 0 to 1 along that draw. A draw can override just its own `look` fields or offsets without changing the guide or its other users.

Ribbons default to `glow additive`. Set `glow normal` for a full-bright ribbon blended back to front with other particles, or `glow none` for regular shading with world light in Minecraft. A draw inherits its enclosing `look` and can override it. `additive false` switches off additive blending while preserving the lighting. Compose selects a mode for each draw even when the block ends with `burst instanced`. Eligible additive ribbons remain instanced, while ordinary ribbons use a standard burst with joined cross-sections. A non-finite position or sample opacity at or below `0.001` breaks an ordinary ribbon until the sample recovers.

Open [the full Armillary sample](examples/armillary-full.mcfunction) in the editor. Change `repeat 6 as ring` to adjust all four ring layers together (rails, marks, stars and tails), or edit `tailTurns` alone to change only the trails. [A shorter rails and marks sample](examples/armillary-compose.mcfunction) is also available. Use the sample function file for longer commands. Run the same source in a game build that supports these commands.

Use a [grid with a `where` condition](examples/compose-grid-where.mcfunction) to keep only the points that satisfy a formula. Grid bounds and step determine its sample count, so use `render points` without `samples`. Equal bounds on an axis make a plane or line; a reachable upper bound is included, with X advancing first, then Y, then Z.

Use `draw curve polar(2, 2 * PI * sample.u^2) render points max_gap 0.05` to sample by estimated arc length in three-dimensional space. Sampling measures the local curve at time zero, before offsets, transforms, and filtering. The curve formula and its `let` bindings can read `sample.u`, the clock, and enclosing `repeat` or `along path` values such as `ring.index`, `ring.count`, and `ring.u`. Adaptive curve formulas exclude `random`, `rand`, `rand01`, and the final `sample.index`, `sample.ordinal`, and `sample.count`.

When a curve reads copy values, `render points max_gap` samples each copy independently. Each copy gets its own sample index, count, and parameter values. `i` runs across the unfiltered draw in copy order. `render ribbon max_gap` uses one parameter table that satisfies the sampled gap across all copies, so every strand has the same vertex count. Curves independent of copy values reuse a single table. The compose limit is 1,048,576 samples before filtering. Ribbons and copy-independent adaptive draws retain their 65,536-sample per-draw limit.

`polar(r, theta, y)` gives a point in the XZ plane at height `y`, which defaults to zero. `spherical(r, theta, phi)` adds elevation `phi` above that plane. Both take angles in radians.

```text
draw grid from -4 0 -4 to 4 0 4 step 0.2
  where (length(sample.pos) >= 2 && length(sample.pos) <= 4)
  render points
```

Other point draws can use `where` and still specify `samples`. The condition runs once at creation, using `sample.pos` from the initial, local shape before offsets, transforms or guide placement. It can also read sample metadata, repeat aliases and static `let` values, but not time or nondeterministic random values. Selected points retain their original `sample.index`, `sample.ordinal`, `sample.u` and `sample.count`; their coordinates and appearance can still animate. Filtered ribbons are not supported because the remaining points might no longer be adjacent.


Large compositions can use many `let` statements in an `.mcfunction` file. Each intermediate value is evaluated in declaration order. If the game reports a 64-entry formula or variable limit, update ParticleDrawing on both the server and the client.

## Split an emitter into phases

```text
pdraw particle emitter sparks at ~ ~ ~ {
  emit burst count 16
  life 30 ticks
  init { let drift = rand01(0) - 0.5; }
  state { distance = 0; }
  tick { distance = distance + 0.08; }
  frame {
    pos = vec3(drift, distance + 0.02 * sin(time.s * 8), sample.u)
    color.a = 1 - progress
  }
  look { style soft_dot; color = rgb(1, 0.75, 0.55); size 0.14; glow additive; }
}
```

`init` saves particle-specific constants once, `tick` commits state updates together from their previous values, and `frame` controls the visual output at the requested time without writing state. `time.s` and `time.ms` are measured from the start of the emitter; use `particle.ageTicks` for each particle's elapsed ticks. `rand01(channel)` takes a nonnegative integer literal and produces a stable value per particle and channel. Replace the burst with `emit stream rate N max N` for continuous spawning with a live-particle cap. The flat emitter command still works.

Bare built-in reads such as `i`, `t`, and `age` are **deprecated and will be removed at Release**; use qualified fields in new commands. In flat emitters, `sample.ordinal` is the sequence number and `sample.index` remains the seed-local index. This does not deprecate user locals with those names. Fixed constants such as `PI` and `E` cannot be redefined; new formulas can use `math.pi` and other qualified constants.

Use `glow additive`, `glow normal`, or `glow none` in a flat `draw` or `emitter` look, just as in compose. The legacy aliases `glow true`, `glow false`, and bare `glow` are deprecated and still accepted. An explicit `additive` flag overrides the blend selected by the mode.

## Share and embed a scene

Use **Share preview** in the scene toolbar to copy a link or iframe snippet. Both carry the compressed script in the `#p=` fragment, which stays in the browser. You can include the current camera and playback time and choose whether to show playback controls.

When you open a preview link directly, select **Open in editor** in the upper-right corner to edit the shared command.

| URL parameter | Behavior |
| --- | --- |
| `preview=1` | Fill the page or iframe with the 3D scene |
| `background=black` | Use a black preview background. Apply `mix-blend-mode: screen` to the iframe to layer glowing particles over an image |
| `loop=0` | Stop at the end of the preview timeline. Previews loop by default |
| `controller` | Allow the specified parent origin to control the iframe, e.g. `https://example.org` without a path or trailing slash |
| `timeline=0` | Hide playback controls in preview mode. Use `timeline=1` to show them |
| `autoplay` | Use `1` to start playing or `0` to start paused. A shared time starts paused when playback controls are visible |
| `#p=` | Compressed share data with the script and optional camera and time |
| `command` | Legacy URL-encoded command or script. The default example loads when neither form specifies a script |

Existing embeds can still use `command`.

```html
<iframe
  src="http://localhost:5173/?preview=1&amp;timeline=0&amp;command=%2Fpdraw%20draw%20circle%20radius%203%20count%2096"
  title="ParticleDrawing preview"
  width="640"
  height="360"
  allowfullscreen
></iframe>
```

Replace the local origin with your hosted URL when embedding on a remote page.

For a single self-contained `pdraw draw` or `pdraw particle draw` command, use `draw.html?preview=1` to omit the editor, timeline UI, and compose font. It uses the same drawing and rendering code and accepts the parent controls below. Use the main page for scripts with multiple commands, emitters, or compose blocks.

With `preview=1` and `controller` set, the iframe sends `{ type: 'particleviewer:ready' }` to its parent. Check the event's `origin` and `source`, then send controls with `iframe.contentWindow.postMessage(message, viewerOrigin)`. Use the exact origin on both sides, including the scheme and any non-default port.

- `{ type: 'particleviewer:load', command: '/pdraw draw circle', playing: true }` replaces the scene and starts at tick zero. Pass `false` to hold the first frame. Supply a nonempty string of up to 1,048,576 UTF-16 code units. The iframe responds with `particleviewer:loaded` or `particleviewer:error`.
- `{ type: 'particleviewer:pause' }` pauses playback. Use `particleviewer:play` to resume or `particleviewer:replay` to restart. The controls work with a hidden timeline.

The bottom of **Share preview** shows a still of the current view. Use **Copy image** or **Save share PNG** to share it. The PNG stores the script, camera and time in lossless metadata. PNG filmstrips also carry this metadata. Playback pauses while you adjust the share image size and aspect ratio. The optional visual code runs along the two long edges and fits inside the chosen dimensions. The scene renders directly into the remaining space. Choose 1920 × 1080 or larger for longer scripts. Cropping, aggressive resizing or heavy compression can make the code unreadable. Visual encoding supports scripts up to 1 MiB of UTF-8 when the compressed payload fits in the frame. If it exceeds either limit, send the original PNG to preserve the metadata.

Open or drop a share image in the editor, or paste it from the clipboard. The editor also opens and drops `.mcfunction` scripts.

## Render from the command line

The CLI uses the same scene renderer as the browser workspace. It tries Playwright Chromium, Chrome, then Edge. Use `npx playwright install chromium` to install Playwright Chromium, or pass `--channel chrome` or `--channel msedge` to select one browser explicitly. MP4 export requires FFmpeg with libx264 on your PATH.

```sh
npm run --silent render -- --command "/pdraw draw circle radius 3 count 96" --output scene.png
npm run --silent render -- --command-file demo.mcfunction --output scene.mp4 --filmstrip strip.png --seconds 4 --samples 8
npm run --silent render -- --command-file demo.mcfunction --filmstrip interval.png --seconds 3 --interval 0.5 --columns 4
npm run --silent render -- --command-file demo.mcfunction --filmstrip selected.png --times 0,1.25,2.5 --columns 2
npm run --silent render -- --help
```

Use `--stdin` for piped input and `--start` to select the first timestamp. Set video dimensions with `--width` and `--height`, the frame rate with `--fps`, and the MP4 target bitrate in Mbps with `--bitrate`. Repeat `--asset` to load local ZIP, JAR, PNG, or OBJ files. The CLI writes one JSON result with the output paths and timing metadata.

When a sampled formula produces a non-finite output, the JSON result includes `nonFinite` with counts for NaN, positive and negative infinity, and float overflow, grouped by layer and field. Rendering counts each distinct sampled timestamp once.

Choose one filmstrip sampling option. `--samples` takes a frame at the start of each of the requested number of equally sized segments. `--interval` starts at `--start` and takes a frame at each step within the range, including the end if it falls on a step. `--times` takes absolute timeline timestamps in the order given and accepts both ends of the range. The range lasts `--seconds` and is capped at the scene end. Use `--columns` to wrap the frames into rows.

## Validate from the command line

```sh
npm run --silent validate -- --command-file demo.mcfunction
npm run --silent render -- --validate-only --command "/pdraw draw circle radius 3 count 96"
```

Static validation uses the preview parser without opening a browser. It returns one JSON object. On success, `drawCount` counts standalone draw commands and draw statements in compose. `expandedPoints` includes `also` figures and compose repeats, counting only the points kept by `where`. It is `null` if a standalone draw needs a browser font or a point set that depends on a resource or scene state. `maxLifeSeconds` reports the longest declared draw lifetime, including defaults. It is `null` for an empty draw set or an unlimited lifetime, which also sets `unboundedLife`.

Static validation reports `nonFinite` for formula draws it can sample locally at their first active frame. Later frames can be checked by rendering an image or filmstrip.

On failure, the CLI exits with status 1. A command diagnostic gives the 1-based `line` and `column` plus an `excerpt` with a caret. Rendering prints command diagnostics to stderr. Use rendering to verify assets and frame-time behavior.

## Compatibility

- The browser simulates shapes, emitters, point sets, groups, templates, and group actions including `then morph` and `then expression`. Commands in a script share the same starting tick.
- For `start instanced replace group intact where "i == 0"`, the predicate must use names available to every emitter declared in `intact`, including emitters that have yet to start.
- An emitter strand uses `burst` or a `start` with `window 0 until 1` and capacity for all samples in that tick. Use `instanced` for unlit additive centerline strands.
- Use `pdraw particle emitter impulse group debris segment 0 0 0 4 0 0 radius 1 inner 0.1 speed 0.3 0.2 radial 0.08` to add velocity once to live particles near a segment in each emitter's local coordinates. Replace `group debris` with an emitter name to target a single emitter. The existing motion rules still govern later ticks.
- Use `pdraw particle pointset query_segment seeds 0 0 0 4 0 0 radius 1 into storage demo:query hits` to select the original zero-based indices within distance 1 of the closed segment in point-set coordinates. The query preserves order and duplicates. Minecraft writes a list of `{index: ...}` compounds to the storage path. The preview reports the match count and tracks writes from queries in the current script.
- Emitter declarations accept assignment blocks such as `spawn { pos.x = u * 4; color.a = 0.8 }`. Point-set definitions and morph targets accept ordered coordinates such as `points 2 0 0 0 4 0 0`.
- Ordinary draw groups support up to 1,000,000 members. Programmed groups, point sets, and recipe text sampling support up to 65,536. Each compose command supports up to 1,048,576 candidate samples across its draws and repeats, before `where`. Ordinary emitter previews allow up to 65,536 live particles and birth attempts per tick, or 8,192 with trails or subemitters, and show a warning when the effect may exceed those limits. Compose and block-form bursts use their declared sample counts. An `instanced` burst with enough `rate` and `max` for all candidates processes them on the same tick, including candidates rejected by `filter`. This applies to non-curve samples without trails or subemitters.
- The texture browser supports Minecraft 26.3 vanilla particle textures and custom resource packs. The app downloads the vanilla client on demand and caches it locally. Imported ZIP, JAR, PNG, and OBJ files are available for the current browser session.
- Use `texture particledrawing:builtin/soft_dot_hd` for a smooth, 128 × 128 version of the soft dot with the same default world size. `style soft_dot` keeps its original pixel texture.
- `depth_fade` smooths point and ribbon fragments near opaque particles in the preview, including their Bloom contribution. The preview grid is a visual guide. Minecraft additionally supplies terrain depth in-game.
- `/pdraw animation`, entity binding, world collision and probes, server persistence, and some runtime branches require the game or server. Scene lighting, occlusion, refraction, and font rendering can differ from Minecraft.

The current command and rendering checks use ParticleDrawing through commit `280b6126` on Minecraft 26.3.

## Development

The workspace uses TypeScript, Vite, Three.js, and CodeMirror.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

Deploy the generated `dist/` directory to a static host. Command parsing and scene rendering run in the browser.

| Path | Purpose |
| --- | --- |
| `src/command/` | Command parsing, diagnostics, and formula evaluation |
| `src/preview/` | Simulation, WebGL rendering, and Canvas 2D fallback |
| `src/assets/` | Texture catalogs, resource packs, and point assets |
| `src/ui/` and `src/i18n/` | Editor, playback, workspace layout, and translations |
| `tools/` | Render CLI and upstream data import scripts |

To add a language, copy `src/i18n/en.json`, preserve the keys and placeholders, and register the translation in `src/i18n/locale.ts`.

When updating the upstream mod or client, refresh the checked-in diagnostics, tooltips, and texture index as needed.

```sh
node tools/sync-game-errors.mjs /path/to/ParticleDrawing
node tools/sync-game-tooltips.mjs /path/to/ParticleDrawing
node tools/update-texture-index.mjs /path/to/26.3-client.jar
```

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).
