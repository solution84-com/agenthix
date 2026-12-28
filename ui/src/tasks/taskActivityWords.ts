import { durationText } from './taskGroups'

/** One row of a task's activity as HQ answers it: what happened, who did it by name ("You" for the reader), when. */
export interface TaskActivityRowLike {
  id: string
  kind: string
  by: 'person' | 'agent' | 'hq'
  name: string | null
  runId: string | null
  detail: unknown
  createdAt: string | Date
}

/** Names the activity's ids carry: its rows keep ids, and a name is read when it is shown. */
export interface ActivityNames {
  /** A type column's name, by its id. */
  column?: (columnId: string) => string | null | undefined
  agent?: (agentId: string) => string | null | undefined
  /** A custom field's name, by its id (an edit to a field's value is recorded as `field:<id>`). */
  field?: (fieldId: string) => string | null | undefined
}

export type ActivityIcon = 'created' | 'edited' | 'moved' | 'assigned' | 'started' | 'finished' | 'failed' | 'stopped' | 'steered' | 'approved' | 'denied' | 'comment' | 'archived' | 'asked' | 'answered'

export interface ActivityLine {
  id: string
  icon: ActivityIcon
  text: string
  at: string | Date
  /** The tab the line opens: a run's line opens Runs at it, a comment's line opens Comments. */
  opens?: { tab: 'runs'; runId: string } | { tab: 'comments'; commentId: string }
  /** The question the line is about, which opens under it with its answer. */
  questionId?: string
}

type Detail = {
  fields?: string[]; fromColumnId?: string | null; toColumnId?: string | null; fromAgentId?: string | null; toAgentId?: string | null
  /** A person it was taken from or given to, as the reader is told their name. */
  fromName?: string; toName?: string
  number?: number | null; startedBy?: string; reason?: string | null; commentId?: string; parentId?: string | null
  /** A steer's: the run it joined and the agent of that run (its row names no run of its own: one row per steer). */
  runId?: string; agentId?: string | null
  /** A question's: whose answer it needs ("You" for the reader), and what came of it. */
  questionId?: string; title?: string; forName?: string; state?: string; answer?: string | null
}

const FIELD: Record<string, string> = {
  title: 'the title', description: 'the description', priority: 'the priority', labels: 'the labels',
  modelChoice: 'the model', workspaceId: 'the workspace', planStart: 'the plan', planFinish: 'the plan',
  sprintId: 'its sprint', parentId: 'its parent', subtasks: 'its subtasks', blockedBy: 'what it waits on', milestoneId: 'its milestone', operational: 'whether it is operational', productIds: 'its products',
}

/** What an edited field is called in a line: a known column of the task, or a custom field by name, else plainly "a field". */
function fieldWords(field: string, names: ActivityNames): string {
  if (FIELD[field]) return FIELD[field]
  if (field.startsWith('field:')) {
    const name = names.field?.(field.slice('field:'.length))
    return name ? `the ${name}` : 'a field'
  }
  return field
}

const STARTER: Record<string, string> = { schedule: 'on schedule', pulse: 'by automation' }

function list(words: string[]): string {
  if (words.length <= 1) return words[0] ?? 'it'
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

const firstLine = (text: string) => text.trim().split('\n')[0].trim()

/** What came of a question, with the question: its answer alone says nothing later. */
function settledWords(who: string, d: Detail): string {
  const said = d.answer ? `: ${firstLine(d.answer)}` : ''
  switch (d.state) {
    case 'DISMISSED': return `${who} dismissed “${d.title}”`
    case 'NOT_THEIRS': return `“${d.title}” went back to the agent: it isn’t for ${who === 'You' ? 'you' : who} to answer`
    case 'WITHDRAWN': return `${who} withdrew “${d.title}”${d.reason ? `: ${firstLine(d.reason)}` : ''}`
    case 'CLOSED': return `${who} answered “${d.title}” in chat${said}`
    default: return `${who} answered “${d.title}”${said}`
  }
}

/**
 * A task's activity as lines (T0, the Activity tab), in the order given (HQ answers newest first): one line per thing
 * that happened, in words, with the run's or comment's tab it opens.
 */
export function activityLines(rows: TaskActivityRowLike[], names: ActivityNames = {}): ActivityLine[] {
  const started = new Map<string, { at: Date; number: number | null }>()
  for (const r of rows) {
    if (r.kind === 'RUN_STARTED' && r.runId) started.set(r.runId, { at: new Date(r.createdAt), number: (r.detail as Detail)?.number ?? null })
  }
  const col = (id: string | null | undefined) => (id ? names.column?.(id) ?? null : null)
  const agent = (id: string | null | undefined) => (id ? names.agent?.(id) ?? 'an agent' : 'an agent')

  return rows.map(r => {
    const d = (r.detail ?? {}) as Detail
    const who = r.name ?? 'HQ'
    const whoAfter = who === 'You' ? 'you' : who
    const number = d.number ?? (r.runId ? started.get(r.runId)?.number : null) ?? null
    const run = number ? `Run ${number}` : 'A run'
    const runAfter = number ? `Run ${number}` : 'a run'
    const opensRun = r.runId ? { opens: { tab: 'runs' as const, runId: r.runId } } : {}
    const reason = d.reason ? ` · ${firstLine(d.reason)}` : ''
    const line = (icon: ActivityIcon, text: string, extra: Partial<ActivityLine> = {}): ActivityLine => ({ id: r.id, icon, text, at: r.createdAt, ...extra })
    switch (r.kind) {
      case 'CREATED': return line('created', `${who} created it`)
      case 'EDITED': return line('edited', `${who} changed ${list([...new Set((d.fields ?? []).map(f => fieldWords(f, names)))])}`)
      case 'MOVED': {
        const from = col(d.fromColumnId)
        const to = col(d.toColumnId)
        if (from && to) return line('moved', `${who} moved it from ${from} to ${to}`)
        if (to) return line('moved', `${who} moved it to ${to}`)
        return line('moved', `${who} moved it`)
      }
      case 'ASSIGNED':
        if (!d.toAgentId && !d.toName) return line('assigned', `${who} unassigned ${d.fromName && d.fromName === r.name ? (d.fromName === 'You' ? 'yourself' : 'themselves') : d.fromName === 'You' ? 'you' : d.fromName ?? agent(d.fromAgentId)}`)
        // Whoever takes a task themselves says so once.
        if (d.toName && d.toName === r.name) return line('assigned', d.fromName || d.fromAgentId ? `${who} took it from ${d.fromName === 'You' ? 'you' : d.fromName ?? agent(d.fromAgentId)}` : `${who} took it`)
        return line('assigned', `${d.toName ?? agent(d.toAgentId)} ${d.toName === 'You' ? 'were' : 'was'} assigned${r.name ? ` by ${whoAfter}` : ''}`)
      case 'OWNER_CHANGED': {
        const from = d.fromName ? ` instead of ${d.fromName === 'You' ? 'you' : d.fromName}` : ''
        if (d.toName === r.name) return line('assigned', `${who} made ${who === 'You' ? 'yourself' : 'themselves'} its owner${from}`)
        return line('assigned', `${who} made ${d.toName === 'You' ? 'you' : d.toName ?? 'someone'} its owner${from}`)
      }
      case 'RUN_STARTED': {
        const by = r.name ? ` by ${whoAfter}` : d.startedBy && STARTER[d.startedBy] ? ` ${STARTER[d.startedBy]}` : ''
        return line('started', `${run} started${by}`, opensRun)
      }
      case 'RUN_FINISHED': {
        const from = r.runId ? started.get(r.runId) : undefined
        const took = from ? ` · ${durationText(new Date(r.createdAt).getTime() - from.at.getTime())}` : ''
        return line('finished', `${run} finished${took}`, opensRun)
      }
      case 'RUN_FAILED': return line('failed', `${run} failed${reason}`, opensRun)
      case 'RUN_STOPPED': return line('stopped', r.name ? `${who} stopped ${runAfter}${reason}` : `${run} stopped${reason}`, opensRun)
      case 'RUN_STEERED': return line('steered', `${who} steered ${agent(d.agentId)}`, d.runId ? { opens: { tab: 'runs', runId: d.runId } } : {})
      case 'APPROVED': return line('approved', `${who} approved what ${runAfter} asked for`, opensRun)
      case 'DENIED': return line('denied', `${who} denied what ${runAfter} asked for`, opensRun)
      case 'COMMENTED': {
        const opens = d.commentId ? { opens: { tab: 'comments' as const, commentId: d.commentId } } : {}
        return line('comment', d.parentId ? `${who} replied to a comment` : `${who} commented`, opens)
      }
      case 'ARCHIVED': return line('archived', `${who} archived it`)
      case 'UNARCHIVED': return line('archived', `${who} took it out of the archive`)
      case 'QUESTION_ASKED': return line('asked', `${who} asked ${d.forName === 'You' ? 'you' : d.forName}: ${d.title}`, { questionId: d.questionId })
      case 'QUESTION_SETTLED': return line('answered', settledWords(who, d), { questionId: d.questionId })
      default: return line('edited', `${who} changed it`)
    }
  })
}
