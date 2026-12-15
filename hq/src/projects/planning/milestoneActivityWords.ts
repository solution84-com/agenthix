/** A milestone's Activity in words (roadmap.md RD10): pure, over HQ's rows. */
import type { ActivityLine } from '@agenthix/ui/tasks'
import type { MilestoneActivityRow } from './milestoneActivityRead'
import { dayWords } from './roadmapWords'

const joined = (words: string[]) => (words.length < 2 ? words[0] ?? 'it' : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

function edited({ fields = [], name, date }: MilestoneActivityRow['detail']): string {
  if (fields.length === 1 && name) return `renamed it from “${name.from}” to “${name.to}”`
  if (fields.length === 1 && date) {
    if (!date.to) return `took off its date, ${dayWords(date.from)}`
    return date.from ? `moved its date from ${dayWords(date.from)} to ${dayWords(date.to)}` : `set its date to ${dayWords(date.to)}`
  }
  return `changed ${joined(fields.map(f => `its ${f}`))}`
}

/** What was put on it or taken off: the task where the reader sees it, else how many. */
function what(r: MilestoneActivityRow): string {
  if (r.task) return `${r.task.key} ${r.task.title}`
  return r.tasks > 1 ? `${r.tasks} tasks you can't see` : "a task you can't see"
}

const ICON = { CREATED: 'created', EDITED: 'edited', RELEASED: 'finished', REOPENED: 'moved', TASK_ADDED: 'created', TASK_TAKEN_OFF: 'edited' } as const

export function milestoneActivityLines(rows: readonly MilestoneActivityRow[]): ActivityLine[] {
  return rows.map((r) => {
    // An agent is not named where its task is out of sight.
    const who = r.name ?? (r.by === 'hq' ? 'HQ' : 'An agent')
    const did = {
      CREATED: () => 'created it', EDITED: () => edited(r.detail), RELEASED: () => 'released it', REOPENED: () => 'reopened it',
      TASK_ADDED: () => `added ${what(r)}`, TASK_TAKEN_OFF: () => `removed ${what(r)}`,
    }[r.kind]()
    return { id: r.id, icon: ICON[r.kind], text: `${who} ${did}`, at: r.createdAt }
  })
}
