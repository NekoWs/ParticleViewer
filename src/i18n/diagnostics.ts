import game from './game-errors.json' with { type: 'json' }
import type { CommandIssue } from '../command/input.ts'
import { language, t, type Language } from './locale.ts'

type GameKey = keyof typeof game.en
const handlers: Record<string, (issue: CommandIssue) => [GameKey, ...unknown[]] | undefined> = {
  'issue.expected': ({ args }) => ['command.preview.expected', String(args.label).replace(/^arg\./, '').replace(/\s*\|\s*/g, '/')],
  'issue.number': () => ['command.preview.number'],
  'issue.integer': () => ['command.preview.integer'],
  'issue.range': ({ args }) => ['command.preview.range', args.min, args.max],
  'issue.unexpected': () => ['command.preview.trailing'],
  'issue.name': () => ['command.preview.invalid_name'],
  'issue.groupLife': () => ['error.command.v2.draw_life'],
  'issue.formulaColor': () => ['error.command.v2.color_range'],
  'issue.groupProgrammed': ({ args }) => ['error.command.v2.group_programmed', args.name],
  'issue.timeLimit': () => ['error.command.v2.timeline_limit'],
  'issue.variableTime': () => ['error.command.v2.live_cursor'],
  'issue.curve': ({ args }) => ['error.command.curve_format', args.label],
  'issue.color': ({ args }) => [/^#?(?:.{6}|.{8})$/.test(String(args.token)) ? 'error.command.color_digits' : 'error.command.color_format', args.token],
  'issue.morphExpression': () => ['error.group.morph_position'],
  'issue.trailProfilePair': () => ['error.command.exact_components', 'trail_profile', 2],
  'issue.trailNumber': ({ args }) => ['error.command.finite', args.label],
  'issue.trailProfileCount': ({ args }) => ['error.visual.trail_profile_count', args.min, args.max],
  'issue.trailProfileCoordinate': ({ args }) => ['error.visual.trail_profile_coordinate', args.max],
  'issue.trailProfileEdge': () => ['error.visual.trail_profile_edge'],
  'issue.trailTwist': ({ args }) => ['error.visual.trail_twist', args.max],
  'issue.trailLength': () => ['error.visual.trail_length'],
  'issue.escape': ({ args }) => ['command.preview.expected', 'escape sequence \\' + args.token],
  'issue.textureReference': ({ args }) => {
    const name = String(args.token)
    if (/^particle:.+#-\d+$/.test(name)) return ['error.texture.frame_nonnegative']
    if (/^particle:.+@.+$/.test(name)) return ['error.texture.fps']
  },
}

export function gameError(issue: CommandIssue, locale: Language = language()) {
  const handler = Object.hasOwn(handlers, issue.key) ? handlers[issue.key] : undefined
  const entry = handler?.(issue)
  if (!entry) return
  const [key, ...values] = entry
  return game[locale][key].replace(/%(\d+)\$[sdf]/g, (_, index: string) => String(values[Number(index) - 1] ?? ''))
}

export const diagnosticText = (issue: CommandIssue, locale = language()) =>
  gameError(issue, locale) ?? t(issue.key, issue.args, locale)

export function locatedDiagnosticText(issue: CommandIssue, source: string) {
  const lines = source.slice(0, issue.offset).split('\n')
  return t('editor.diagnosticLocation', {
    line: lines.length, column: lines.at(-1)!.length + 1, message: diagnosticText(issue),
  })
}
