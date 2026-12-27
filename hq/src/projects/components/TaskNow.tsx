import type { ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { durationText, type TaskStateWords } from '@agenthix/ui/tasks'
import { runLine, runName, whenText, clockText, type NowKind, type PageRun } from './taskPageState'

export interface TaskNowProps {
  kind: NowKind
  words: TaskStateWords
  latest: PageRun | null
  /** The latest run's result, as it stated it; null when it stated none. */
  result: string | null
  agentName: string | null
  /** The connected agent that has it, when none of the project's does. */
  connectedName?: string | null
  now: Date
  /** The request card, answered in place. */
  approval?: ReactNode
  /** Why a waiting task has not started, when hq knows. */
  waitText?: string | null
  readOnly?: boolean
  /** Whose the run is, when it is someone else's: "started by Mia". */
  startedBy?: string | null
  /** When it is set to run on its own: a task that never ran has something to say only for that. */
  scheduledAt?: string | Date | null
  busy?: boolean
  onDismiss: () => void
  /** Points down to the run in the Runs tab. */
  onSeeRun: () => void
  renderMarkdown: (text: string) => ReactNode
}

const BLOCK = 'rounded-xl border px-4 py-3 space-y-2'

function SeeRun({ run, onSeeRun }: { run: PageRun | null; onSeeRun: () => void }) {
  return (
    <button type="button" onClick={onSeeRun} className={`inline-flex items-center gap-1 rounded text-small text-link hover:underline ${FOCUS_RING}`}>
      See {run?.number ? `Run ${run.number}` : 'it'} in Runs
      <ArrowDown size={13} aria-hidden />
    </button>
  )
}

/**
 * Now (T0): one block for the state the task is in, pointing down to the tab that holds the detail. A failure offers
 * only Dismiss: Run again is at the top of the Details, its one place.
 */
export function TaskNow(p: TaskNowProps) {
  const { latest } = p
  switch (p.kind) {
    case 'approval':
      return <section aria-label="Now">{p.approval}</section>
    case 'question':
      return (
        <section aria-label="Now" className={`${BLOCK} border-warning/30 bg-warning/5`}>
          <p className="text-body text-text-primary">{p.agentName ?? 'The agent'} asked you something.</p>
          <p className="text-small text-text-muted">Answer in its conversation: Talk about this task.</p>
        </section>
      )
    case 'live':
      return (
        <section aria-label="Now" className={`${BLOCK} border-border bg-card`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-body font-medium text-text-primary">
              {runName(latest)} · running{latest?.startedAt ? ` · ${durationText(p.now.getTime() - Date.parse(latest.startedAt))}` : ''}
            </p>
            <span className="ml-auto"><SeeRun run={latest} onSeeRun={p.onSeeRun} /></span>
          </div>
          {latest?.startedAt && <p className="text-small text-text-muted">Started{p.startedBy ? ` by ${p.startedBy}` : ''} at {clockText(latest.startedAt)}</p>}
        </section>
      )
    case 'waiting':
      return (
        <section aria-label="Now" className={`${BLOCK} border-border bg-card`}>
          <p className="text-body text-text-primary">{p.words.text}</p>
          {p.waitText && <p className="text-small text-text-muted">{p.waitText}</p>}
        </section>
      )
    case 'failure':
      return (
        <section aria-label="Now" className={`${BLOCK} border-border bg-card`}>
          <p className="text-body text-text-primary">
            {latest ? `${runName(latest)} failed` : 'The run failed'}{p.words.fullReason ? ` · ${p.words.fullReason}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-small text-text-muted">
              {[p.agentName, latest ? whenText(latest.endedAt ?? latest.createdAt, p.now) : null].filter(Boolean).join(' · ')}
            </p>
            {latest && <SeeRun run={latest} onSeeRun={p.onSeeRun} />}
            {!p.readOnly && (
              <span className="ml-auto flex gap-2">
                <Button variant="secondary" disabled={p.busy} onClick={p.onDismiss}>Dismiss</Button>
              </span>
            )}
          </div>
        </section>
      )
    case 'result':
      return (
        <section aria-label="Now" className={`${BLOCK} border-border bg-card`}>
          <div className="flex items-center gap-3">
            <h3 className="text-micro font-medium uppercase tracking-wide text-text-muted">Result</h3>
            <span className="ml-auto"><SeeRun run={latest} onSeeRun={p.onSeeRun} /></span>
          </div>
          {p.result
            ? p.renderMarkdown(p.result)
            : <p className="text-body text-text-muted">{latest?.status === 'CANCELLED' ? 'It was stopped before it said what came of it.' : 'It finished without saying what came of it.'}</p>}
          {latest && <p className="text-small text-text-muted">{runLine(latest, p.now)}</p>}
        </section>
      )
    case 'notStarted':
      // Never run and waiting for nothing: no block.
      return p.scheduledAt ? (
        <section aria-label="Now" className={`${BLOCK} border-border bg-card`}>
          <p className="text-body text-text-primary">
            {p.agentName ? `${p.agentName} runs it at ${whenText(p.scheduledAt, p.now)}.`
              : `It is set to start at ${whenText(p.scheduledAt, p.now)}, but ${p.connectedName ? `${p.connectedName}, has it, so nothing here will run it. Choose one of the project’s agents, or clear the start time.` : 'it has no agent, so nothing will run. Choose one first.'}`}
          </p>
        </section>
      ) : null
  }
}
