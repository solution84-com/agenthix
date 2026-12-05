import { useState } from 'react'
import { useAuth } from 'wasp/client/auth'
import { FOCUS_RING_INSET, ROW_ITEM, SearchField } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AuthedPersonAvatar } from '../../people/AuthedPersonAvatar'
import { usePeopleToChoose, type PersonToChoose } from '../../conversations/components/members/peopleToChoose'

/**
 * Anyone in the organisation, to choose for a space (N9's admins, N16's Add, N17's appoint): the organisation's people
 * every member may read, without those `leftOut`. The viewer is offered too: an org admin may make themselves a
 * space's admin, and a space admin is never offered (they are in it already). A pick clears the search, so the list
 * shows who else may be chosen rather than "Nobody by that name." for the one just picked.
 */
export function PersonChooser({ leftOut, onPick, label = 'Find someone' }: {
  leftOut: ReadonlySet<string>
  onPick: (person: PersonToChoose) => void
  label?: string
}) {
  const { data: me } = useAuth()
  const [search, setSearch] = useState('')
  const { query, people, more } = usePeopleToChoose(true, null, leftOut, search)
  const read = useBackgroundRead(query, { what: "The organisation's people" })
  const empty = search.trim() === '' ? 'Everyone in the organisation is here already.' : 'Nobody by that name.'
  return (
    <div className="space-y-2">
      <SearchField label={label} value={search} onChange={setSearch} placeholder={label} />
      {more && search.trim() === '' && <p className="px-2 text-micro text-text-muted">Not everyone is listed: search to find more.</p>}
      {read.failedWithoutData
        ? read.nudge
        : query.isLoading
          ? <p className="px-2 py-3 text-small text-text-muted">Loading…</p>
          : people.length === 0 && <p className="px-2 py-3 text-small text-text-muted">{empty}</p>}
      <ul aria-label="People" className="max-h-[40vh] space-y-0.5 overflow-y-auto">
        {people.map(p => (
          <li key={p.userId}>
            <button type="button" onClick={() => { setSearch(''); onPick(p) }} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
              <AuthedPersonAvatar person={p} size="sm" />
              <span className="truncate text-small font-medium text-text-primary">{p.name}{p.userId === me?.id ? ' (you)' : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
