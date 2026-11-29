import { useState } from 'react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { Link } from 'react-router'
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { contextShare, type ContextUse } from '@agenthix/core'
import type { OperationActivityView } from '../../shared/conversations/protocol'
import { stateWord, type LiveLines } from '../hooks/activityState'
import { barHeading, workBar } from '../hooks/workBarState'
import type { ConversationRunCard } from '../../workflows/conversationRuns'
import { isRunActive, WorkflowRunRow } from './WorkflowRunRow'

/** How much of the background session's context its work has filled, as the runtime last reported it. */
export function contextLine(use: ContextUse | null | undefined): string | null {
  return use ? `Context ${contextShare(use).percent}% full` : null
}

export type WorkBarActions = {
  /** Whether the viewer may speak here: only they can stop work, and only what each row says they may stop. */
  canAct: boolean
  busy: boolean
  onStop: (operationId: string) => void
}

function Title({ row }: { row: OperationActivityView }) {
  const title = <span className="font-medium text-text-primary">{row.title}</span>
  return row.runHref ? <Link to={row.runHref} className={`rounded hover:underline ${FOCUS_RING}`}>{title}</Link> : title
}

/** Whom a row's work is for, when someone else: "for Mia". Null for the viewer's own, and where nobody names people. */
export function forWords(row: Pick<OperationActivityView, 'forPersonId'>, myId: string | null | undefined, nameOf: ((id: string) => string) | undefined): string | null {
  if (!row.forPersonId || row.forPersonId === myId || !nameOf) return null
  return `for ${nameOf(row.forPersonId)}`
}

/**
 * Stop on a row: where the viewer may speak, and by the rule Stop itself is checked by (`mayStop`, since 1.9); a row
 * from an older hq without it falls back to whether they may speak.
 */
export const showsStop = (row: Pick<OperationActivityView, 'canStop' | 'mayStop'>, actions: Pick<WorkBarActions, 'canAct'>): boolean =>
  actions.canAct && (row.mayStop ?? row.canStop)

/** Work under way: its title (opening its run), where, whom it is for, how it goes, its live lines, and Stop. */
function WorkRow({ row, live, actions, forWho }: { row: OperationActivityView; live: LiveLines[string] | undefined; actions: WorkBarActions; forWho: string | null }) {
  const lines = live?.lines ?? row.lines
  const ended = live?.endedHelpers ?? row.endedHelpers
  const context = contextLine(row.contextUse)
  return (
    <li className="px-3 py-2" data-testid="work-bar-row">
      <div className="flex items-center gap-2">
        <Loader2 size={12} aria-hidden className="shrink-0 text-text-muted motion-safe:animate-spin" />
        <p className="min-w-0 flex-1 truncate text-small text-text-muted">
          <Title row={row} />
          {row.boundaryName && <span> · {row.boundaryName}</span>}
          {forWho && <span data-testid="work-bar-for"> · {forWho}</span>}
          <span> · {stateWord(row.state)}</span>
        </p>
        {showsStop(row, actions) && (
          <button
            type="button"
            disabled={actions.busy}
            onClick={() => actions.onStop(row.operationId)}
            className="shrink-0 text-small font-medium text-text-secondary not-disabled:hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10"
          >
            Stop
          </button>
        )}
      </div>
      {lines.length > 0 && (
        <ul className="mt-1 space-y-0.5 pl-5 text-micro text-text-secondary">
          {lines.map((line, i) => <li key={`${i}-${line}`} className="truncate">{line}</li>)}
        </ul>
      )}
      {(context || ended > 0) && (
        <p className="mt-0.5 pl-5 text-micro text-text-muted" data-testid="work-bar-detail">
          {[context, ended > 0 && (ended === 1 ? '1 part done' : `${ended} parts done`)].filter(Boolean).join(' · ')}
        </p>
      )}
    </li>
  )
}

/**
 * The work bar (walkthrough finding 34): the last thing in the thread, above the message box but not pinned to
 * it — every piece of the conversation's work still live. One line collapsed, "4 working"; opened, a list that
 * scrolls. Absent when nothing is live. A request for the person's okay is not here: it is its card in the thread,
 * and the waiting strip above the box keeps it in view.
 */
export function WorkBar({ rows, liveLines, actions, workflowRuns = [], myId, nameOf }: {
  rows: OperationActivityView[]
  liveLines: LiveLines
  actions: WorkBarActions
  myId?: string | null
  /** Names a person by id (the conversation's parts' naming: its members, its speakers and its `named` people). */
  nameOf?: (personId: string) => string
  /** The workflow runs this conversation started: those under way are work; a finished one has its card in the thread. */
  workflowRuns?: ConversationRunCard[]
}) {
  const bar = workBar(rows)
  const [open, setOpen] = useState(false)
  const runs = workflowRuns.filter(isRunActive)
  if (bar.others.length + runs.length === 0) return null
  return (
    <section
      aria-label="Work under way"
      data-testid="work-bar"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-small max-lg:min-h-10"
      >
        <Loader2 size={12} aria-hidden className="shrink-0 text-text-muted motion-safe:animate-spin" />
        <span className="min-w-0 flex-1 truncate font-medium text-text-primary" data-testid="work-bar-heading">
          {barHeading({ working: bar.others.length + runs.length, needYou: 0 })}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-text-muted">
          {open ? 'Hide' : 'Show'}
          {open ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}
        </span>
      </button>
      {open && (
        <ul className="max-h-80 divide-y divide-border-subtle overflow-y-auto border-t border-border-subtle" data-testid="work-bar-list">
          {bar.others.map((r) => <WorkRow key={r.operationId} row={r} live={liveLines[r.operationId]} actions={actions} forWho={forWords(r, myId, nameOf)} />)}
          {runs.map((c) => <WorkflowRunRow key={c.runId} card={c} />)}
        </ul>
      )}
    </section>
  )
}
