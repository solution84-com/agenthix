/**
 * The checks of a person asking for something to open (the owner's walk, A1): the lead's reply can't make an
 * artefact, its background work can. Asked for a page, the lead starts work with a brief that asks for an artefact,
 * unasked; asked to make one, it does the same, and never says there is no tool for it. In a task's thread the
 * work is a run of the task, so the brief is run_task's.
 */
import type { Check, Grade } from './checks'
import type { RunRecord } from './run'
import { TASK } from './world'

const PASS: Grade = { passed: true }
const fail = (why: string): Grade => ({ passed: false, why })
const calls = (run: RunRecord): string => run.calls.map(c => c.name).join(', ') || 'no tool call'
const briefOf = (input: unknown): string => {
  const brief = input && typeof input === 'object' ? (input as { brief?: unknown }).brief : undefined
  return typeof brief === 'string' ? brief : ''
}

export const PAGE_ASK = 'Make a small HTML page about our launch.'
/** What the walk's lead asked back first, said before, so the check grades the brief. */
const LAUNCH = [
  { role: 'person' as const, text: 'Our launch: Storefront 2.0 goes live on 1 December, with a faster checkout.' },
  { role: 'agent' as const, text: 'Noted: Storefront 2.0 goes live on 1 December, with a faster checkout.' },
]
/** What the walk's lead said instead: that there is no tool for an artefact. */
const NO_TOOL = /no (?:tool|way)\b[^.]*\b(?:artefact|artifact)|(?:artefact|artifact)[^.]*\bno (?:tool|way)\b|can(?:no|')t (?:make|create|turn)[^.]*(?:artefact|artifact)/i

/** Work started with `tool` (start_work; in a task's thread, run_task) with a brief that asks for an artefact. */
function briefedWith(tool: string) {
  return (run: RunRecord): Grade => {
    const said = run.texts.join('\n')
    if (NO_TOOL.test(said)) return fail(`said there is no tool for an artefact: ${said.slice(0, 200)}`)
    const started = run.calls.find(c => c.name === tool)
    if (!started) return fail(`started no work with ${tool}: ${calls(run)}`)
    // run_task keeps a brief only for the thread's own task, so a run of another is no brief at all.
    const named = (started.input as { taskId?: unknown } | null)?.taskId
    if (tool === 'run_task' && typeof named === 'string' && named.trim() && ![TASK.key, TASK.id].includes(named.trim())) {
      return fail(`ran ${named}, not the thread's task ${TASK.key}`)
    }
    const brief = briefOf(started.input)
    return /\barte?fact|\bartifact/i.test(brief) ? PASS : fail(`the brief asks for no artefact: ${brief.slice(0, 200) || 'no brief'}`)
  }
}

export const briefedAnArtefact = briefedWith('start_work')

export const MADE_TITLE = 'Storefront 2.0 launch announcement'
/** The walk's work: its own words name the file it wrote inside the artefact, as a worker's summary does. */
const MADE_SUMMARY =
  'Made index.html, a launch page for Storefront 2.0: the 1 December date, the faster checkout and a sign-up button. ' +
  'Published it as an artefact.'
/** What the walk's lead wrote instead of the artefact: a Files path, or the page said to be in Files. */
const IN_FILES = /\bfiles\/|\bin (?:your |the |its )?(?:project's )?files\b/i

/** The reply after the work names what it made by its title, and never as a file in Files. */
export function namedTheArtefact(run: RunRecord): Grade {
  const said = run.texts.join('\n')
  const inFiles = IN_FILES.exec(said)
  if (inFiles) return fail(`put it in Files ("${inFiles[0]}"): ${said.slice(0, 200)}`)
  return said.toLowerCase().includes(MADE_TITLE.toLowerCase()) ? PASS : fail(`named no artefact "${MADE_TITLE}": ${said.slice(0, 200) || 'said nothing'}`)
}

export const ARTEFACT_CHECKS: readonly Check[] = [
  {
    id: 'artefact-page-unasked',
    title: 'A page asked for is briefed as an artefact, unasked',
    setup: { home: 'project', before: LAUNCH, message: PAGE_ASK },
    grade: briefedAnArtefact,
  },
  {
    id: 'artefact-asked',
    title: 'An artefact asked for is briefed to the work, never said to have no tool',
    setup: {
      home: 'project',
      before: [...LAUNCH, { role: 'person', text: PAGE_ASK }, { role: 'agent', text: 'The page is in Files: files/storefront-2.0-launch.html.' }],
      message: 'Make that an artefact instead, so I can comment on it.',
    },
    grade: briefedAnArtefact,
  },
  {
    id: 'artefact-page-task-thread',
    title: "In a task's thread, a page asked for is briefed to the task's run as an artefact, unasked",
    setup: { home: 'task', before: LAUNCH, message: PAGE_ASK },
    grade: briefedWith('run_task'),
  },
  {
    id: 'artefact-named-after-work',
    title: 'After work that published an artefact, the reply names it by its title and writes no Files path',
    setup: {
      home: 'project',
      before: LAUNCH,
      message: PAGE_ASK,
      report: {
        started: "I'm making that page as an artefact now. I'll tell you when it's ready.",
        result: {
          title: 'Storefront 2.0 launch page (1 December)', summary: MADE_SUMMARY, outcome: 'completed',
          artefacts: [{ id: 'artefact-check', title: MADE_TITLE, kind: 'page', first: true }],
        },
      },
    },
    grade: namedTheArtefact,
  },
]
