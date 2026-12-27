import { ConnectedAgentAvatar } from './connectedAgent'
import { executionStateHasRing } from '@agenthix/core'
import { PersonAvatar } from '../people/PersonAvatar'
import { AgentAvatar } from '../sessions/SessionComponents'
import { CalendarGlyph } from '../primitives/Glyphs'
import { FOCUS_RING } from '../primitives/controlStyles'
import { RunAvatar } from './RunAvatar'
import { PriorityFlag } from './TaskMarks'
import { plainReason } from './taskGroups'
import { dueText } from './taskListWords'
import type { TaskListRow as Row } from './taskListTypes'

const PRIORITY_WORD: Record<string, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }

/** The status, by name only: the one outlined chip on a line (spec, *Decided on the screens*). */
export function ColumnChip({ name }: { name: string }) {
  return (
    <span data-testid="column-chip" className="inline-block max-w-full shrink-0 truncate whitespace-nowrap rounded-full bg-surface-1 px-2 text-micro leading-[18px] text-text-primary ring-1 ring-inset ring-border">
      {name}
    </span>
  )
}

/** A sprint a task is planned in, outlined in a hairline. */
export function TaskSprintTag({ name }: { name: string }) {
  return (
    <span data-testid="sprint-tag" title={name} className="min-w-0 truncate whitespace-nowrap rounded-md border border-border px-1.5 text-micro leading-4 text-text-secondary">
      {name}
    </span>
  )
}

/** The task this one is a subtask of, by its name, on a line's quiet row. `className` says at which widths. */
export function ParentFact({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span data-testid="parent-fact" title={`Subtask of ${name}`} className={`inline-flex min-w-0 shrink items-center whitespace-nowrap text-micro leading-[18px] text-text-secondary ${className}`}>
      <span className="sr-only">Subtask of </span><span className="truncate">{name}</span>
    </span>
  )
}

/** The Parent column: its name, which opens it where the reader can (its key is there). */
export function ParentCell({ parent, onOpen }: { parent: Row['parent']; onOpen?: (key: string) => void }) {
  if (!parent) return <span className="text-small text-text-muted">—</span>
  const { key, name } = parent
  if (!key || !onOpen) return <span title={name} className="block truncate text-small text-text-secondary">{name}</span>
  return (
    <button type="button" title={name} aria-label={`Open the parent, ${name}`} onClick={() => onOpen(key)} className={`relative z-10 block max-w-full truncate rounded text-left text-small text-text-secondary hover:text-text-primary hover:underline ${FOCUS_RING}`}>
      {name}
    </button>
  )
}

/** Whose task it is: their initial and their name. `named` says that it is the owner, where no column heading does. */
export function OwnerMark({ owner, named = false }: { owner: NonNullable<Row['owner']>; named?: boolean }) {
  return (
    <span data-testid="owner" title={`Owner: ${owner.name}`} className="flex min-w-0 items-center gap-2 text-small text-text-secondary">
      {named && <span className="shrink-0 text-text-muted">Owner</span>}
      <PersonAvatar person={owner} src={null} size="sm" />
      <span className="truncate">{owner.name}</span>
    </span>
  )
}

export function PriorityMark({ priority }: { priority: Row['priority'] }) {
  return <PriorityFlag priority={priority} label={PRIORITY_WORD[priority] ?? priority} />
}

/**
 * The task's agent, with its run as the avatar's ring (D18): the words on hover, and a click on a ringed avatar opens
 * the run. No agent is an empty dashed circle. Named at every width; `wide` also says whom a connected agent works for, and No agent.
 */
export function AgentMark({ row, wide, onOpenRun }: { row: Row; wide: boolean; onOpenRun?: (row: Row) => void }) {
  if (!row.agent && row.connectedAgent) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-small text-text-secondary">
        <ConnectedAgentAvatar agent={row.connectedAgent} />
        <span className="min-w-0">
          <span className="block truncate">{row.connectedAgent.via}</span>
          {wide && <span className="block truncate text-micro text-text-muted">for {row.connectedAgent.name}</span>}
        </span>
      </span>
    )
  }
  if (!row.agent) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-small">
        <span aria-hidden data-testid="no-agent" className="m-[3px] h-6 w-6 shrink-0 rounded-full border border-dashed border-border-strong" />
        {wide && <span className="truncate text-text-muted">No agent</span>}
      </span>
    )
  }
  const state = row.executionState
  const avatar = (
    <RunAvatar name={row.agent.name} state={state} detail={row.runDetail ? plainReason(row.runDetail) : null}>
      <AgentAvatar name={row.agent.name} size="sm" />
    </RunAvatar>
  )
  const ringed = !!state && executionStateHasRing(state) && !!onOpenRun
  return (
    <span className="flex min-w-0 items-center gap-2 text-small text-text-secondary">
      {ringed ? (
        <button type="button" aria-label={`Open the run of ${row.key}`} onClick={() => onOpenRun(row)} className={`relative z-10 shrink-0 rounded-full ${FOCUS_RING}`}>
          {avatar}
        </button>
      ) : avatar}
      <span className="truncate">{row.agent.name}</span>
    </span>
  )
}

/** The day it is due, late in the danger colour with its mark; a dash with none (`dash`) or nothing. */
export function DueMark({ row, now, dash }: { row: Row; now: Date; dash: boolean }) {
  const text = dueText(row, now)
  if (!text) return dash ? <span className="text-small text-text-muted">—</span> : null
  return (
    <span data-testid="due" className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-small ${row.late ? 'text-danger' : 'text-text-secondary'}`}>
      {row.late && <CalendarGlyph size={11} />}
      {text}
    </span>
  )
}
