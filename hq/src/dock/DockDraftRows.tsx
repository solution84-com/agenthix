import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Plus, UserRound, X } from 'lucide-react'
import { BUTTON_GHOST, FOCUS_RING, PlaceAvatar } from '@agenthix/ui/primitives'
import type { ConversationAgentView } from '../shared/conversations/protocol'
import { AuthedAgentAvatar } from '../shared/components/AuthedAgentAvatar'
import { AuthedPersonAvatar } from '../people/AuthedPersonAvatar'
import type { PersonToChoose } from '../conversations/components/members/peopleToChoose'
import { DraftWithPicker } from './DraftWithPicker'
import { DockPlaceList } from './DockPlaceList'
import type { PlaceRef, StartPlace } from './startPlace'
import type { PlaceGroup, PlaceRow } from './placeList'

/** One row of the draft's head: its label at the left ("With", "Where"), what is chosen beside it. */
export function DraftRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <span className="w-14 shrink-0 text-micro font-medium uppercase tracking-wide text-text-muted">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

/** One chip of *With*: a face, a name, and its × ("Remove Kernel"). */
function WithChip({ face, name, onRemove }: { face: ReactNode; name: string; onRemove: () => void }) {
  return (
    <span data-testid="draft-with-chip" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-chip py-0.5 pl-1 pr-2 text-small text-text-primary">
      {face}
      <span className="truncate">{name}</span>
      <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className={`rounded text-text-muted hover:text-text-primary max-lg:min-h-10 ${FOCUS_RING}`}>
        <X size={12} aria-hidden />
      </button>
    </span>
  )
}

/**
 * *With* (collaboration, section 3, *Starting a conversation*): who the conversation starts with, each a chip with its
 * ×. The agent is filled in (from inside a project, its agent; otherwise the one talked to last); *Add* opens the
 * agents and the organisation's people. One agent at most: choosing another takes its place. With the agent removed
 * and a person added it is a conversation of people only (no *Where*, no model).
 */
export function DraftWith({ agents, agent, people, me, onPickAgent, onRemoveAgent, onAddPerson, onRemovePerson }: {
  agents: ConversationAgentView[] | undefined
  /** The agent in *With*; null once removed (or while there is none). */
  agent: ConversationAgentView | null
  people: PersonToChoose[]
  me: string | null
  onPickAgent: (agentId: string) => void
  onRemoveAgent: () => void
  onAddPerson: (person: PersonToChoose) => void
  onRemovePerson: (userId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const chosen = new Set([...(agent ? [agent.id] : []), ...people.map((p) => p.userId)])
  return (
    <DraftRow label="With">
      <span data-testid="draft-with" className="contents">
        {agent && <WithChip name={agent.name} onRemove={onRemoveAgent} face={<AuthedAgentAvatar name={agent.name} avatarUrl={agent.avatarUrl} size="sm" />} />}
        {people.map((p) => (
          <WithChip key={p.userId} name={p.name} onRemove={() => onRemovePerson(p.userId)} face={<AuthedPersonAvatar person={p} size="sm" />} />
        ))}
        <button
          type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-small text-text-secondary hover:text-text-primary max-lg:min-h-10 ${BUTTON_GHOST} ${FOCUS_RING}`}
        >
          <Plus size={12} aria-hidden />Add
        </button>
      </span>
      {open && (
        <DraftWithPicker
          agents={agents ?? []} chosen={chosen} me={me}
          onAgent={(id) => { setOpen(false); onPickAgent(id) }}
          onPerson={(p) => { setOpen(false); onAddPerson(p) }}
          onClose={() => setOpen(false)}
        />
      )}
    </DraftRow>
  )
}

/**
 * *Where* (shown only once an agent is in *With*): the place the conversation is homed in, your space unless it was
 * started inside a project. A press opens the list of places, with its search; choosing one closes it. A project says
 * what that means under it: "From Storefront: work goes there unless you say otherwise."
 */
export function DraftWhere({ start, groups, here, onChoose }: {
  start: StartPlace
  groups: PlaceGroup[]
  here: PlaceRow | null
  onChoose: (place: PlaceRef) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open])
  return (
    <>
      <DraftRow label="Where">
        <div ref={root} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false) } }}>
          <button
            type="button"
            data-testid="draft-where"
            aria-label={`Where: ${start.label}`}
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-small max-lg:min-h-10 ${BUTTON_GHOST} ${FOCUS_RING}`}
          >
            {start.projectId
              ? <PlaceAvatar kind="project" id={start.projectId} name={start.label} size="xs" />
              : <UserRound size={14} aria-hidden className="text-text-secondary" />}
            <span className="truncate">{start.label}</span>
            <ChevronDown size={12} aria-hidden className="shrink-0 text-text-muted" />
          </button>
          {open && here && (
            <div data-testid="draft-where-list" className="absolute left-0 top-full z-50 mt-1 flex max-h-[420px] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-popover shadow-pop">
              <DockPlaceList groups={groups} here={here} selected={start.ref} onChoose={(p) => { setOpen(false); onChoose(p) }} />
            </div>
          )}
        </div>
      </DraftRow>
      {start.projectId && (
        <p data-testid="draft-from" className="pl-[4.25rem] text-small text-text-muted">
          From {start.label}: work goes there unless you say otherwise.
        </p>
      )}
    </>
  )
}
