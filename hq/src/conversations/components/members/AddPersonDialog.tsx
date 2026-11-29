import { useMemo, useState } from 'react'
import { addConversationMember, getAddPersonFacts, useQuery } from 'wasp/client/operations'
import { ArrowRightLeft } from 'lucide-react'
import { Button, FOCUS_RING_INSET, Modal, ROW_ITEM, SearchField } from '@agenthix/ui/primitives'
import { ShowAttention, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { AuthedPersonAvatar } from '../../../people/AuthedPersonAvatar'
import { actionErrorText } from '../../hooks/threadState'
import { addWords } from './membersWords'
import { usePeopleToChoose, type PersonToChoose } from './peopleToChoose'

type Person = PersonToChoose

/**
 * The people who may be added: everyone in the organisation still in it (`getOrgPeopleToChoose`, open to any
 * member), but the viewer and those already in the conversation. The search typed in the picker is kept here, so a
 * list hq cut at 200 is searched by hq too.
 */
export function usePeopleToAdd(enabled: boolean, me: string | null, inIt: ReadonlySet<string>) {
  const [search, setSearch] = useState('')
  const { query, people, more } = usePeopleToChoose(enabled, me, inIt, search)
  return { query, people, more, search, setSearch }
}

function Picker({ people, search, onSearch, more, onPick }: { people: Person[]; search: string; onSearch: (s: string) => void; more: boolean; onPick: (p: Person) => void }) {
  const empty = search.trim() === '' ? 'Everyone in the organisation is in it already.' : 'Nobody by that name.'
  return (
    <div className="space-y-2">
      <SearchField label="Find someone" value={search} onChange={onSearch} placeholder="Find someone" />
      {more && search.trim() === '' && <p className="px-2 text-micro text-text-muted">Not everyone is listed: search to find more.</p>}
      {people.length === 0 && <p className="px-2 py-3 text-small text-text-muted">{empty}</p>}
      <ul aria-label="People" className="max-h-[50vh] space-y-0.5 overflow-y-auto max-sm:max-h-none">
        {people.map(p => (
          <li key={p.userId}>
            <button type="button" onClick={() => onPick(p)} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left max-sm:py-2.5 ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
              <AuthedPersonAvatar person={p} size="sm" />
              <span className="truncate text-small font-medium text-text-primary">{p.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Adding someone (the unit's collaboration spec, section 8): pick a person, then what they will not see before
 * confirming; to a conversation only you read whose answers used your memory, the memory warning; to a conversation
 * homed in a person's space, an admin is offered moving it to a project. Refused because they left the organisation
 * meanwhile: said in the dialog, which then offers no Add. A full-height sheet on a phone.
 */
export function AddPersonDialog({ conversationId, title, people: toAdd, agentName, onMoveHome, onClose }: {
  conversationId: string
  title: string
  people: ReturnType<typeof usePeopleToAdd>
  /** The agent the memory warning names. */
  agentName: string | null
  /** Present for an admin: the offer's *Move to a project…* opens Change home. */
  onMoveHome?: () => void
  onClose: () => void
}) {
  const [person, setPerson] = useState<Person | null>(null)
  const facts = useQuery(getAddPersonFacts, { conversationId, personId: person?.userId ?? '' }, { enabled: person !== null })
  const factsRead = useBackgroundRead(facts, { what: 'What they would see' })
  const peopleRead = toAdd.query
  const peopleNudge = useBackgroundRead(peopleRead, { what: "The organisation's people" })
  const [busy, setBusy] = useState(false)
  const [refusedNow, setRefusedNow] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const named = `“${title || 'New conversation'}”`
  const words = person && facts.data ? addWords(facts.data, person.name, agentName) : null
  const refused = refusedNow ?? words?.refused ?? null

  const add = async () => {
    if (!person) return
    setBusy(true)
    setProblem(null)
    try {
      await addConversationMember({ conversationId, personId: person.userId })
      onClose()
    } catch (err) {
      // A final refusal (they left the organisation meanwhile) is said in the dialog, which then offers no Add.
      if (isFinal(err)) setRefusedNow(actionErrorText(err))
      else setProblem(actionErrorText(err, 'Could not add them'))
      setBusy(false)
    }
  }

  if (!person) {
    return (
      <Modal open onClose={onClose} title={`Add people to ${named}`} closeLabel="Close" maxWidth="max-w-md" fullScreenBelow="sm">
        <div data-testid="add-person-pick">
          {peopleNudge.failedWithoutData ? peopleNudge.nudge
            : !peopleRead.data ? <p className="text-small text-text-muted">Loading…</p>
            : <Picker people={toAdd.people} search={toAdd.search} onSearch={toAdd.setSearch} more={toAdd.more} onPick={setPerson} />}
        </div>
      </Modal>
    )
  }
  return (
    <Modal open onClose={onClose} title={`Add ${person.name} to ${named}?`} closeLabel="Close" maxWidth="max-w-md" fullScreenBelow="sm">
      {/* On a phone, a full-height sheet: the words at the top, the two buttons at its foot, within reach. */}
      <div className="space-y-4 max-sm:flex max-sm:min-h-full max-sm:flex-col" data-testid="add-person-confirm">
        {factsRead.failedWithoutData && factsRead.nudge}
        {!facts.data && !factsRead.failedWithoutData && <p className="text-small text-text-muted">Loading…</p>}
        {refused && <p className="text-body text-text-primary" role="status" data-testid="add-refused">{refused}</p>}
        {!refused && words && (
          <>
            {words.warnings.map(w => <p key={w} className="text-body text-text-primary">{w}</p>)}
            {words.counted && <p className="text-micro text-text-muted">{words.counted}</p>}
            {words.offerHomeChange && (
              <div className="space-y-1">
                <p className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-small text-text-primary">
                  <ArrowRightLeft size={14} aria-hidden className="mt-0.5 shrink-0 text-text-muted" />
                  {words.offerHomeChange}
                </p>
                {onMoveHome && <Button type="button" variant="ghost" size="sm" onClick={onMoveHome}>Move to a project…</Button>}
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2 max-sm:mt-auto max-sm:pt-4 max-sm:[&>*]:flex-1 max-sm:[&>*]:justify-center">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>{refused ? 'Close' : 'Cancel'}</Button>
          {!refused && <Button type="button" disabled={busy || !words} onClick={() => void add()}>{`Add ${person.name}`}</Button>}
        </div>
      </div>
      <ShowAttention kind="alert" text={problem} title={`${person.name} was not added`} onClose={() => setProblem(null)} />
    </Modal>
  )
}
