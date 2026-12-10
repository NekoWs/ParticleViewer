import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { CommandIssue } from '../src/command/input.ts'
import { parseCommand } from '../src/command/parse.ts'
import { DEFAULT_FILMSTRIP_SAMPLES, filmstripTimes, MAX_FILMSTRIP_SAMPLES, parseFilmstripTimes, type FilmstripSampling } from '../src/preview/filmstrip.ts'
import { commandDiagnostic, formatDiagnostic } from './command-diagnostic.ts'
import type {} from './render-page.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const help = `Render a ParticleDrawing command using the same scene renderer as Particle Viewer.

  npm run --silent render -- --command "/pdraw draw circle radius 3" --output render.png
  npm run --silent render -- --command-file demo.mcfunction --output render.mp4 --filmstrip strip.png --times 0,0.5,1
  npm run --silent validate -- --command-file demo.mcfunction

Input (choose one)
  --command TEXT | --command-file PATH | --stdin
  --validate-only    Check commands and report draw statistics as JSON without opening a browser.
  --asset PATH        Local ZIP, JAR, PNG or OBJ. Repeat to load more.

Output (choose one or both)
  --output PATH       PNG still at --start, or H.264 MP4 (requires ffmpeg on PATH).
  --filmstrip PATH    PNG contact sheet with timestamps and film perforations.
  --start SECONDS     Start at this timestamp (default 0).
  --seconds SECONDS   Clip/filmstrip span, capped at scene end (default 5).
  --fps NUMBER        MP4 frame rate (default 24).
  --bitrate NUMBER    MP4 target bitrate in Mbps, from 0.5 to 50 (optional).
  --samples NUMBER    Evenly spaced thumbnails, excluding the end (default ${DEFAULT_FILMSTRIP_SAMPLES}).
  --interval SECONDS  Take a thumbnail at each step from --start, including an aligned end.
  --times LIST        Comma-separated timeline seconds within the range, in the given order.
  --columns NUMBER    Filmstrip columns, up to the number of thumbnails (default: one row).
  --width / --height  Render dimensions (default 640 x 360).
  --grid              Include the scene grid.
  --channel NAME      Playwright channel, e.g. chrome or msedge.

Choose one of --samples, --interval or --times. Filmstrips support up to ${MAX_FILMSTRIP_SAMPLES} thumbnails.
Rendering tries Playwright Chromium, Chrome, then Edge unless --channel is set.
Install Playwright Chromium with npx playwright install chromium.
Successful runs and validation errors write one JSON object on stdout. Existing files are preserved.`

function parseOptions() {
  const { values } = parseArgs({ options: {
    help: { type: 'boolean', short: 'h' }, command: { type: 'string' },
    'command-file': { type: 'string' }, stdin: { type: 'boolean' }, asset: { type: 'string', multiple: true },
    'validate-only': { type: 'boolean' },
    output: { type: 'string' }, filmstrip: { type: 'string' }, start: { type: 'string' },
    seconds: { type: 'string' }, fps: { type: 'string' }, bitrate: { type: 'string' }, samples: { type: 'string' },
    interval: { type: 'string' }, times: { type: 'string' }, columns: { type: 'string' },
    width: { type: 'string' }, height: { type: 'string' },
    grid: { type: 'boolean' }, channel: { type: 'string' },
  } })
  if (values.help) return
  if ([values.command !== undefined, Boolean(values['command-file']), Boolean(values.stdin)].filter(Boolean).length !== 1) {
    throw new Error('Choose exactly one of --command, --command-file or --stdin.')
  }
  if (values['validate-only']) {
    const renderOption = Object.keys(values).find(key => !['command', 'command-file', 'stdin', 'validate-only'].includes(key))
    if (renderOption) throw new Error(`--${renderOption} is only available when rendering.`)
    return { mode: 'validate' as const, values }
  }
  const output = values.output && resolve(values.output), filmstrip = values.filmstrip && resolve(values.filmstrip)
  if (!output && !filmstrip) throw new Error('Choose --output, --filmstrip, or both.')
  const ext = extname(output ?? '').toLowerCase()
  if (output && !['.png', '.mp4'].includes(ext) || filmstrip && extname(filmstrip).toLowerCase() !== '.png') {
    throw new Error('Use a .png or .mp4 output and a .png filmstrip.')
  }
  if (output && filmstrip && output === filmstrip) throw new Error('Choose distinct output paths.')
  if (values.bitrate !== undefined && ext !== '.mp4') throw new Error('--bitrate requires an MP4 output.')
  const width = numeric('width', values.width, 640, 64, ext === '.mp4' ? 2560 : 1920)
  const height = numeric('height', values.height, 360, 64, ext === '.mp4' ? 2560 : 1080)
  if (ext === '.mp4' && (width % 2 || height % 2)) throw new Error('MP4 dimensions must be even.')
  if ([values.samples, values.interval, values.times].filter(value => value !== undefined).length > 1) {
    throw new Error('Choose one of --samples, --interval or --times.')
  }
  let sampling: FilmstripSampling
  if (values.interval !== undefined) {
    const interval = Number(values.interval)
    if (!Number.isFinite(interval) || interval <= 0) throw new Error('Invalid --interval. Expected a positive number of seconds.')
    sampling = { mode: 'interval', interval }
  } else if (values.times !== undefined) {
    sampling = { mode: 'times', times: parseFilmstripTimes(values.times) }
  } else {
    sampling = { mode: 'count', count: numeric('samples', values.samples, DEFAULT_FILMSTRIP_SAMPLES, 1, MAX_FILMSTRIP_SAMPLES) }
  }
  const columns = values.columns === undefined ? undefined : numeric('columns', values.columns, 1, 1, MAX_FILMSTRIP_SAMPLES)
  return {
    mode: 'render' as const, values, output, filmstrip, ext, width, height, sampling, columns,
    start: numeric('start', values.start, 0, 0, Infinity, false),
    seconds: numeric('seconds', values.seconds, 5, .05, 60, false),
    fps: numeric('fps', values.fps, 24, 1, 60),
    bitrateMbps: values.bitrate === undefined ? undefined : numeric('bitrate', values.bitrate, 4, .5, 50, false),
  }
}

function numeric(name: string, raw: string | undefined, fallback: number, min: number, max: number, integer = true) {
  if (raw === undefined) return fallback
  const value = raw.trim() ? Number(raw) : NaN
  if (!Number.isFinite(value) || value < min || value > max || integer && !Number.isInteger(value)) {
    throw new Error('Invalid --' + name + '. Expected ' + (integer ? 'an integer' : 'a number') + ' between ' + min + ' and ' + max + '.')
  }
  return value
}

async function openBrowser(channel?: string) {
  const { chromium } = await import('playwright')
  const failures: string[] = []
  for (const name of channel ? [channel] : ['chromium', 'chrome', 'msedge']) {
    try { return await chromium.launch({ channel: name, args: ['--enable-unsafe-swiftshader'] }) }
    catch (error) { failures.push(`${name}: ${errorMessage(error).split('\n')[0]}`) }
  }
  throw new Error(['Unable to launch a browser. Install Playwright Chromium with npx playwright install chromium, or select a local browser with --channel.', ...failures].join('\n'))
}

async function renderVideo(path: string, fps: number, frames: AsyncIterable<Buffer>, bitrateMbps?: number) {
  const bitrate = bitrateMbps === undefined ? [] : ['-b:v', String(Math.round(bitrateMbps * 1_000_000))]
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin',
    '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'png', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', ...bitrate, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path],
  { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
  let errors = ''
  let launchError: NodeJS.ErrnoException | undefined
  child.stderr.on('data', chunk => { errors = (errors + String(chunk)).slice(-8000) })
  const closed = once(child, 'close').then(([code]) => Number(code ?? 1), error => { launchError = error; return 1 })
  try {
    await pipeline(Readable.from(frames), child.stdin)
  } catch (error) {
    child.kill()
    await closed
    if (launchError?.code === 'ENOENT') throw new Error('MP4 output requires FFmpeg on PATH.')
    if (errors.trim()) throw new Error('FFmpeg: ' + errors.trim())
    throw error
  }
  if (await closed) {
    if (launchError?.code === 'ENOENT') throw new Error('MP4 output requires FFmpeg on PATH.')
    throw new Error(errors.trim() ? 'FFmpeg: ' + errors.trim() : 'FFmpeg failed. Install a build with libx264 support.')
  }
}

async function checkOutput(path: string) {
  try { await stat(path) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
  throw new Error('Output already exists: ' + path)
}

async function readStdin() {
  const chunks: Buffer[] = []
  for await (const part of process.stdin) chunks.push(Buffer.from(part))
  return Buffer.concat(chunks).toString('utf8')
}

async function main() {
  const options = parseOptions()
  if (!options) { console.log(help); return }
  const { values } = options
  if (options.mode === 'render') {
    for (const target of [options.output, options.filmstrip]) if (target) await checkOutput(target)
  }
  const source = (values.command ?? (values['command-file'] ? await readFile(values['command-file'], 'utf8') : await readStdin())).replace(/^\uFEFF/, '')
  try {
    const parsed = parseCommand(source)
    if (parsed.issue) throw parsed.issue
    if (!parsed.command) throw new CommandIssue('issue.empty', 0, {}, 'incomplete')
    if (options.mode === 'validate') {
      const { drawStats } = await import('./validate.ts')
      console.log(JSON.stringify({ ok: true, ...drawStats(parsed.command), warnings: parsed.warnings }))
      return
    }
  } catch (error) {
    if (error instanceof CommandIssue) {
      if (options.mode === 'render') throw new Error(formatDiagnostic(error, source))
      console.log(JSON.stringify({ ok: false, error: commandDiagnostic(error, source) }))
      process.exitCode = 1
      return
    }
    throw error
  }

  const { width, height, output, filmstrip, start } = options
  const { createServer } = await import('vite')
  const server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } })
  let browser: Awaited<ReturnType<typeof openBrowser>> | undefined
  let temporary: string | undefined
  try {
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('Unable to start the local render page.')
    browser = await openBrowser(values.channel)
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    await page.goto('http://127.0.0.1:' + address.port + '/tools/render-scene.html')
    await page.waitForFunction(() => Boolean(window.particleRender))
    if (values.asset?.length) await page.locator('#render-assets').setInputFiles(values.asset)
    const { seconds: duration } = await page.evaluate(({ command, grid }) => window.particleRender.prepare(command, grid),
      { command: source, grid: Boolean(values.grid) })
    if (start > duration || start === duration && (options.ext === '.mp4' || filmstrip)) throw new Error('--start is outside the render interval.')
    const seconds = Math.min(options.seconds, duration - start)
    const times = filmstrip ? filmstripTimes(start, Math.min(start + options.seconds, duration), options.sampling) : undefined
    const columns = options.columns ?? times?.length ?? 1
    if (times && columns > times.length) throw new Error(`Invalid --columns. The filmstrip contains ${times.length} thumbnails.`)
    temporary = await mkdtemp(join(tmpdir(), 'particle-viewer-render-'))
    const artifacts: { path: string; file: string; format: string; times?: number[]; frames?: number; fps?: number; bitrateMbps?: number }[] = []
    const data = (uri: string) => Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
    const image = async (at: number) => data(await page.evaluate(time => window.particleRender.image(time), at))

    if (output && options.ext === '.png') {
      const file = join(temporary, 'scene.png')
      await writeFile(file, await image(start))
      artifacts.push({ path: output, file, format: 'png', times: [start] })
    }
    if (filmstrip && times) {
      const file = join(temporary, 'filmstrip.png')
      const strip = await page.evaluate(({ times, columns }) => window.particleRender.filmstrip(times, columns),
        { times, columns })
      await writeFile(file, data(strip))
      artifacts.push({ path: filmstrip, file, format: 'filmstrip', times })
    }
    if (output && options.ext === '.mp4') {
      const frames = Math.max(1, Math.ceil(seconds * options.fps - 1e-9))
      const file = join(temporary, 'scene.mp4')
      const sequence = async function* () {
        for (let i = 0; i < frames; i++) yield await image(start + i / options.fps)
      }
      await renderVideo(file, options.fps, sequence(), options.bitrateMbps)
      artifacts.unshift({ path: output, file, format: 'mp4', frames, fps: options.fps, bitrateMbps: options.bitrateMbps })
    }
    for (const { file, path } of artifacts) {
      await mkdir(dirname(path), { recursive: true })
      await copyFile(file, path, constants.COPYFILE_EXCL)
    }
    console.log(JSON.stringify({
      width, height, start, duration,
      artifacts: artifacts.map(({ file: _, ...metadata }) => metadata),
      nonFinite: await page.evaluate(() => window.particleRender.nonFinite()),
    }))
  } finally {
    await browser?.close().catch(() => {})
    await server.close().catch(() => {})
    if (temporary) await rm(temporary, { recursive: true, force: true })
  }
}

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)

main().catch(error => {
  const message = errorMessage(error)
  if (process.argv.includes('--validate-only', 2)) console.log(JSON.stringify({ ok: false, error: { message } }))
  else console.error(message)
  process.exitCode = 1
})
