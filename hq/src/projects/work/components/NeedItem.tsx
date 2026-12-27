import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { dismissTaskRun, runTask, setTaskOnBehalfOf, updateTask, useAction } from 'wasp/client/operations'
import { Button, FOCUS_RING_INSET, StatePill } from '@agenthix/ui/primitives'
import type { AgentFaceData } from '@agenthix/ui/people'
import { keepFocus } from '../../../shared/keepFocus'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../shared/failureWords'
import { AnswerRequest } from '../../place/overview/AnswerRequest'
import { AssignAgentButton } from '../../place/overview/AssignAgentButton'
import { AssignAgentIn } from '../../place/overview/AssignAgentIn'
import type { NeedRow } from '../needs'
import { needWords } from './needWords'

/** A row of Questions or Issues that isn't a question's card: its title, a pill and the reason, and at the right only something to press. */
export function AskRow({ href, title, pill, why, children }: { href: string | null; title: string; pill?: ReactNode; why: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-t border-border-subtle px-4 py-3 max-sm:flex-wrap">
      <span className="min-w-0 flex-1 max-sm:basis-full">
        {href ? <Link to={href} className={`block rounded text-body font-medium text-text-primary wrap-anywhere hover:underline ${FOCUS_RING_INSET}`}>{title}</Link> : <span className="block text-body font-medium text-text-primary wrap-anywhere">{title}</span>}
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-small text-text-muted">
          {pill}<span className="min-w-0 break-words">{why}</span>
        </span>
      </span>
      {children && <span className="flex min-w-0 max-w-full shrink-0 flex-wrap gap-2">{children}</span>}
    </li>
  )
}

export function RowButton({ label, title, busy, onClick }: { label: string; title: string; busy?: boolean; onClick: () => void }) {
  return <Button size="sm" variant="secondary" className="min-w-0 max-w-full max-sm:min-h-11 sm:max-w-60" disabled={busy} aria-label={`${label}: ${title}`} onClick={onClick}><span className="truncate">{label}</span></Button>
}

/**
 * A task whose run needs someone, with what settles it: fix it, run it again, or dismiss it. It has a button only where
 * the reader may press it. `agents`: the project's, to assign one here; without them they are read for the row's own project.
 */
export function NeedItem({ row, now, opensAt, mayAct, agents, project = false, onChanged }: {
  row: NeedRow
  now: Date
  opensAt: (row: NeedRow, waiting: boolean) => string
  mayAct: boolean
  agents?: AgentFaceData[]
  /** Says which project it is in: Home. */
  project?: boolean
  onChanged: () => void
}) {
  const navigate = useNavigate()
  const run = useAction(runTask), update = useAction(updateTask), keep = useAction(setTaskOnBehalfOf), dismiss = useAction(dismissTaskRun)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const [answering, setAnswering] = useState(false)
  const { id, title } = row.task
  const words = needWords(row, now)

  const press = async (failed: string, work: () => Promise<unknown>) => {
    keepFocus()
    setBusy(true)
    try {
      await work()
      onChanged()
    } catch (err) {
      attention.show({ title: failed, text: pressFailureAnd(err, 'HQ did not do it.'), ...tryAgain(err, () => void press(failed, work)) })
    } finally {
      setBusy(false)
    }
  }
  const button = (label: string, onClick: () => void) => <RowButton label={label} title={title} busy={busy} onClick={onClick} />
  const open = () => navigate(opensAt(row, true))
  const again = (label = 'Run again') => button(label, () => void press(`${title} wasn’t run`, () => run({ taskId: id })))

  const assign = (agentId: string) => void press('No agent was assigned', () => update({ taskId: id, assignedAgentId: agentId, agentSeen: 'none' }))

  const action = (): ReactNode => {
    switch (row.kind) {
      // A question of a run's own is answered in its conversation.
      case 'asks': return row.ask === 'approval' ? button('Answer', () => setAnswering(true)) : button('Open', open)
      case 'lostAccess': {
        const { userId, name } = row.person
        return row.worksHere ? button(`Keep it for ${name}`, () => void press('Who it is for was not changed', () => keep({ taskId: id, userId }))) : button('Choose someone', open)
      }
      // It goes on where it runs: for its own person, in its session when it said where that is.
      case 'reported': return row.link && row.mine
        ? button('Open its session', () => window.open(row.link!, '_blank', 'noopener,noreferrer'))
        : button('Open', open)
      case 'failed': return again()
      case 'limit': return button('Review', open)
      case 'noAgent': return agents
        ? <AssignAgentButton title={title} agents={agents} busy={busy} onAssign={assign} />
        : <AssignAgentIn projectId={row.project.id} title={title} busy={busy} onAssign={assign} />
      case 'notStarted': return again('Run now')
      // Review is where the changed words are read: nothing here shows them, so nothing here says they were.
      case 'held': return <>{button('Review', open)}{again('Run')}</>
    }
  }

  return (
    <>
      <AskRow
        href={opensAt(row, false)} title={title} pill={<StatePill tone={words.tone}>{words.pill}</StatePill>}
        why={project ? `${words.why} · ${row.project.name}` : words.why}
      >
        {mayAct && <>{action()}{row.mayDismiss && button('Dismiss', () => void press(`${title} was not dismissed`, () => dismiss({ taskId: id })))}</>}
      </AskRow>
      {answering && row.kind === 'asks' && <AnswerRequest task={row.task} agentName={row.agent?.name ?? null} onClose={() => setAnswering(false)} onAnswered={onChanged} />}
      {attention.dialog}
    </>
  )
}
