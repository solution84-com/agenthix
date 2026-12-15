import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { runTask, setTaskOnBehalfOf, updateTask, useAction } from 'wasp/client/operations'
import { Button, FOCUS_RING, FOCUS_RING_INSET, StatePill } from '@agenthix/ui/primitives'
import type { AgentFaceData } from '@agenthix/ui/people'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../shared/failureWords'
import type { AttentionRow } from '../../planning/overviewRead'
import { AnswerRequest } from './AnswerRequest'
import { AssignAgentButton } from './AssignAgentButton'
import { attentionWords, taskHref, type RowWords } from './overviewWords'

export const LIST = 'divide-y divide-border-subtle rounded-xl border border-border bg-card'

/** A line of text that opens something: 44 px to tap on a phone, looking the same. */
export const TAP_LINE = "max-sm:relative max-sm:after:absolute max-sm:after:-inset-x-2 max-sm:after:-inset-y-3 max-sm:after:content-['']"

/** One shape for every row: its title, then a pill and the reason; at the right, only something to press. */
export function OverviewRow({ href, title, words, children }: { href: string; title: string; words: RowWords; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 max-sm:flex-wrap">
      <span className="min-w-0 flex-1 max-sm:basis-full">
        <Link to={href} title={title} className={`block truncate rounded text-body text-text-primary hover:underline max-sm:overflow-visible max-sm:whitespace-normal max-sm:wrap-anywhere ${TAP_LINE} ${FOCUS_RING_INSET}`}>{title}</Link>
        <span className="mt-0.5 flex min-w-0 items-start gap-1.5 text-small text-text-muted">
          <span className="shrink-0"><StatePill tone={words.tone}>{words.pill}</StatePill></span>
          <span className="min-w-0 break-words">{words.why}</span>
        </span>
      </span>
      {children}
    </li>
  )
}

/**
 * Needs attention (roadmap.md RD14): all that wait for a person, then enough of what is late or at risk. A row has a
 * button only where the reader may press it: someone who only reads the work, in a closed project or the demo, has none.
 */
export function AttentionList({ rows, more, home, projectKey, agents, mayAct, now, onChanged }: {
  rows: AttentionRow[]
  more: number
  /** The place's own address. */
  home: string
  projectKey: string
  agents: AgentFaceData[]
  mayAct: boolean
  now: Date
  onChanged: () => void
}) {
  const navigate = useNavigate()
  const run = useAction(runTask)
  const update = useAction(updateTask)
  const keep = useAction(setTaskOnBehalfOf)
  const attention = useAttention()
  const [busy, setBusy] = useState<string | null>(null)
  const [answering, setAnswering] = useState<Extract<AttentionRow, { kind: 'waiting' }> | null>(null)

  const press = async (taskId: string, failed: string, work: () => Promise<unknown>) => {
    setBusy(taskId)
    try {
      await work()
      onChanged()
    } catch (err) {
      attention.show({ title: failed, text: pressFailureAnd(err, 'HQ did not do it.'), ...tryAgain(err, () => void press(taskId, failed, work)) })
    } finally {
      setBusy(null)
    }
  }
  const start = (row: AttentionRow) => press(row.task.id, `${row.task.title} wasn’t run`, () => run({ taskId: row.task.id }))

  const action = (row: AttentionRow): ReactNode => {
    const { id, title, key } = row.task
    const button = (label: string, onClick: () => void) => (
      <Button size="sm" variant="secondary" className="min-w-0 max-w-full shrink-0 sm:max-w-60 max-sm:min-h-11" disabled={busy === id} aria-label={`${label}: ${title}`} onClick={onClick}><span className="truncate">{label}</span></Button>
    )
    const open = () => navigate(taskHref(home, projectKey, key, true))
    switch (row.kind) {
      case 'waiting':
        if (row.ask === 'approval') return button('Answer', () => setAnswering(row))
        // A question is answered in its conversation; a limit is settled on the task's page.
        return button(row.ask === 'answer' ? 'Answer' : 'Review', open)
      case 'lostAccess': {
        const { userId, name } = row.person
        return row.worksHere ? button(`Keep it for ${name}`, () => void press(id, 'Who it is for was not changed', () => keep({ taskId: id, userId }))) : button('Choose someone', open)
      }
      case 'failed': return button('Run again', () => void start(row))
      case 'noAgent':
        return <AssignAgentButton title={title} agents={agents} busy={busy === id} onAssign={agentId => void press(id, 'No agent was assigned', () => update({ taskId: id, assignedAgentId: agentId }))} />
      // Review is where the changed words are read: nothing here shows them, so nothing here says they were.
      case 'held': return <span className="flex shrink-0 gap-2">{button('Review', open)}{button('Run', () => void start(row))}</span>
      default: return null
    }
  }

  if (rows.length === 0) return <p className="rounded-xl border border-border bg-card px-4 py-3 text-body text-text-muted">Nothing needs you</p>
  return (
    <>
      <ul className={LIST} aria-label="Needs attention">
        {rows.map(row => (
          <OverviewRow key={row.task.id} href={taskHref(home, projectKey, row.task.key)} title={row.task.title} words={attentionWords(row, now)}>
            {mayAct && action(row)}
          </OverviewRow>
        ))}
        {more > 0 && <li className="px-4 py-2.5 text-small"><Link to={`${home}?tool=tasks`} className={`rounded text-link hover:underline ${TAP_LINE} ${FOCUS_RING}`}>{more} more in Tasks →</Link></li>}
      </ul>
      {answering && <AnswerRequest task={answering.task} agentName={answering.agent?.name ?? null} onClose={() => setAnswering(null)} onAnswered={onChanged} />}
      {attention.dialog}
    </>
  )
}
