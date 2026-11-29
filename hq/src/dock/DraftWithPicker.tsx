import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { ConversationAgentView } from '../shared/conversations/protocol'
import { AuthedAgentAvatar } from '../shared/components/AuthedAgentAvatar'
import { AuthedPersonAvatar } from '../people/AuthedPersonAvatar'
import { agentWhereWords, filterAgents } from '../conversations/components/agentPickerLogic'
import { usePeopleToChoose, type PersonToChoose } from '../conversations/components/members/peopleToChoose'

/**
 * *With*'s Add (collaboration, *Screens*: New conversation, *Choosing an agent*): the agents that may be talked to
 * here, each naming its projects, and the organisation's people (`getOrgPeopleToChoose`), with one search over both.
 * It opens within the draft's own width, so a narrow chat panel holds it. Choosing closes it. The people read failing
 * is said in place of them (handlers 15 then 7); the agents stay offered.
 */
export function DraftWithPicker({ agents, chosen, me, onAgent, onPerson, onClose }: {
  agents: ConversationAgentView[]
  /** Already in *With*: never offered again. */
  chosen: ReadonlySet<string>
  me: string | null
  onAgent: (agentId: string) => void
  onPerson: (person: PersonToChoose) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const people = usePeopleToChoose(true, me, chosen, search)
  const peopleRead = useBackgroundRead(people.query, { what: "The organisation's people" })
  const shownAgents = filterAgents(agents, search).filter((a) => !chosen.has(a.id))
  useEffect(() => { field.current?.focus() }, [])
  useEffect(() => {
    const outside = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) onClose() }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [onClose])
  const row = `flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-small max-lg:min-h-10 ${ROW_ITEM} ${FOCUS_RING_INSET}`
  return (
    <div
      ref={root}
      data-testid="draft-with-picker"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
      className="absolute inset-x-3 top-full z-50 mt-1 flex max-h-[420px] max-w-[320px] flex-col overflow-hidden rounded-xl border border-border bg-popover shadow-pop"
    >
      <div className="flex items-center gap-2 border-b border-border-subtle px-3 py-2">
        <Search size={14} aria-hidden className="shrink-0 text-text-muted" />
        <input
          ref={field} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search agents and people" aria-label="Search agents and people"
          className="min-w-0 flex-1 bg-transparent text-body text-text-primary placeholder:text-text-muted focus:outline-none"
        />
      </div>
      <ul aria-label="Agents and people" className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {shownAgents.map((a) => (
          <li key={`a:${a.id}`}>
            <button type="button" className={row} onClick={() => onAgent(a.id)}>
              <AuthedAgentAvatar name={a.name} avatarUrl={a.avatarUrl} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-text-primary">{a.name}</span>
                <span className="block truncate text-micro text-text-muted">{agentWhereWords(a) ?? 'Agent'}</span>
              </span>
            </button>
          </li>
        ))}
        {people.people.map((p) => (
          <li key={`p:${p.userId}`}>
            <button type="button" className={row} onClick={() => onPerson(p)}>
              <AuthedPersonAvatar person={p} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-text-primary">{p.name}</span>
                <span className="block truncate text-micro text-text-muted">Person</span>
              </span>
            </button>
          </li>
        ))}
        {peopleRead.nudge && <li className="px-2 py-1">{peopleRead.nudge}</li>}
        {people.more && search.trim() === '' && <li className="px-2 py-1 text-micro text-text-muted">Not everyone is listed: search to find more.</li>}
        {shownAgents.length === 0 && people.people.length === 0 && people.query.data && (
          <li className="px-2 py-3 text-small text-text-muted">{search.trim() ? `Nobody matches “${search.trim()}”.` : 'Everyone is in it already.'}</li>
        )}
      </ul>
    </div>
  )
}
