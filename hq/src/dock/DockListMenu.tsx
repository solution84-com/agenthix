import { useEffect, useRef, useState } from 'react'
import { Archive, Check, CheckCheck, ListChecks, MoreHorizontal, Users } from 'lucide-react'
import { FOCUS_RING, MenuHeading, OPENS_MENU } from '@agenthix/ui/primitives'
import { MenuGroups, MenuRow } from '../conversations/components/MenuRows'
import { FindField } from '../shared/components/slot/ListPanel'
import type { InboxConversation } from '../shared/conversations/inbox'
import { useConversationInbox } from './useConversationInbox'
import { DOCK_BUTTON } from './dockStyles'
import { agentChoices, inListPlace, listPlaceName, withAnyAgent, type AgentChoice, type ListPlace } from './listPlace'

/** Past this many agents, the agents' list has Find an agent. */
const FIND_AGENTS_FROM = 8

/**
 * The list's ⋯ (polish round 1, g2-agents-2 q2 and g2-menus m1), in the shape the conversation's ⋯ has: what you can
 * look at (Agents, with the current choice; Archived conversations, with how many) and what you can change (Select
 * conversations; Mark all as read, with how many are unread). A dot on ⋯ while agents are chosen. In Archived it holds
 * Select alone.
 */
export function DockListMenu({ place, agentIds, names, conversations, inArchived, onAgents, onArchived, onSelect, onMarkAllRead }: {
  place: ListPlace
  agentIds: readonly string[]
  /** The chosen agents' names, as the quiet line says them. */
  names: string[]
  /** Every open conversation, for the agents to offer and the unread to count. */
  conversations: readonly InboxConversation[]
  inArchived: boolean
  onAgents: (ids: string[]) => void
  onArchived: () => void
  onSelect: () => void
  onMarkAllRead: () => void
}) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState<'main' | 'agents'>('main')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Ahead of the list's own Esc (leaving Archived or Select): only the menu closes.
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open])
  useEffect(() => { if (!open) setPage('main') }, [open])
  const pick = (action: () => void) => () => { setOpen(false); action() }
  const shown = conversations.filter((c) => inListPlace(c, place) && withAnyAgent(c, agentIds))
  const unread = shown.filter((c) => c.unread > 0).length
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={agentIds.length ? 'Conversations menu, agents chosen' : 'Conversations menu'}
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`relative ${DOCK_BUTTON} ${OPENS_MENU}`}
      >
        <MoreHorizontal size={16} aria-hidden />
        {agentIds.length > 0 && <span aria-hidden data-testid="agents-dot" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-surface-0" />}
      </button>
      {open && (
        <div role="menu" aria-label="Conversations menu" className="absolute right-0 top-full z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1 shadow-pop">
          {page === 'agents'
            ? <AgentsPage place={place} chosen={agentIds} conversations={conversations} onBack={() => setPage('main')} onChange={onAgents} />
            : inArchived
              ? <MenuRow icon={<ListChecks size={14} />} label="Select conversations" onClick={pick(onSelect)} />
              : (
                <MenuGroups groups={[
                  [
                    <MenuRow key="a" icon={<Users size={14} />} label="Agents" end={<>{names.length ? names.join(', ') : 'All'} ▸</>} endWords={names.length ? names.join(', ') : 'All'} onClick={() => setPage('agents')} />,
                    <ArchivedRow key="x" place={place} agentIds={agentIds} onOpen={pick(onArchived)} />,
                  ],
                  [
                    <MenuRow key="s" icon={<ListChecks size={14} />} label="Select conversations" onClick={pick(onSelect)} />,
                    <MenuRow key="r" icon={<CheckCheck size={14} />} label="Mark all as read" end={unread} disabled={unread === 0} onClick={pick(onMarkAllRead)} />,
                  ],
                ]} />
              )}
        </div>
      )}
    </div>
  )
}

/** Archived conversations, with how many there are where the list looks; read only while the menu is open. */
function ArchivedRow({ place, agentIds, onOpen }: { place: ListPlace; agentIds: readonly string[]; onOpen: () => void }) {
  const { inbox, loaded } = useConversationInbox(true)
  const count = inbox.conversations.filter((c) => inListPlace(c, place) && withAnyAgent(c, agentIds)).length
  return <MenuRow icon={<Archive size={14} />} label="Archived conversations" end={loaded ? count : undefined} onClick={onOpen} />
}

/** The agents, ticked several at once: a conversation shows when any ticked agent is in it (g2-agents-2 q2). */
function AgentsPage({ place, chosen, conversations, onBack, onChange }: {
  place: ListPlace
  chosen: readonly string[]
  conversations: readonly InboxConversation[]
  onBack: () => void
  onChange: (ids: string[]) => void
}) {
  const [find, setFind] = useState('')
  const { inPlace, rest } = agentChoices(conversations, place)
  const q = find.trim().toLowerCase()
  const matches = (a: AgentChoice) => !q || a.name.toLowerCase().includes(q)
  const tick = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])
  const row = (a: AgentChoice, count: boolean) => (
    <button
      key={a.id}
      type="button"
      role="menuitemcheckbox"
      aria-checked={chosen.includes(a.id)}
      onClick={() => tick(a.id)}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-small text-text-secondary hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING}`}
    >
      <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${chosen.includes(a.id) ? 'border-accent bg-accent text-on-accent' : 'border-field-border bg-field'}`}>
        {chosen.includes(a.id) && <Check size={12} strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate">{a.name}</span>
      {count && <span className="shrink-0 text-micro text-text-muted">{a.here}</span>}
    </button>
  )
  const here = inPlace.filter(matches)
  const others = rest.filter(matches)
  return (
    <div data-testid="agents-page">
      <MenuHeading label="Agents" onBack={onBack} backLabel="Back to the menu" />
      {inPlace.length + rest.length > FIND_AGENTS_FROM && <div className="px-1"><FindField label="Find an agent" value={find} onChange={setFind} /></div>}
      <button type="button" onClick={() => onChange([])} aria-pressed={chosen.length === 0} className={`flex w-full items-center rounded-lg px-3 py-1.5 text-left text-small ${chosen.length === 0 ? 'font-medium text-text-primary' : 'text-text-secondary'} hover:bg-surface-hover ${FOCUS_RING}`}>
        {chosen.length ? 'Clear: all agents' : 'All agents'}
      </button>
      <div className="max-h-72 overflow-y-auto">
        {here.length > 0 && <Heading words={place.kind === 'all' ? 'In your conversations' : `In ${listPlaceName(place)}`} />}
        {here.map((a) => row(a, true))}
        {others.length > 0 && <Heading words="Other agents" />}
        {others.map((a) => row(a, false))}
        {here.length + others.length === 0 && <p className="px-3 py-2 text-small text-text-muted">{q ? 'No agent matches.' : 'No agent is in your conversations yet.'}</p>}
      </div>
    </div>
  )
}

const Heading = ({ words }: { words: string }) => <h3 className="px-3 pb-0.5 pt-2 text-micro font-medium uppercase tracking-wide text-text-muted">{words}</h3>
