import { useState } from 'react'
import { useParams } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { UserPlus } from 'lucide-react'
import { useQuery, useAction, getSpacePeople, addSpaceMember, setSpaceMemberRole, removeSpaceMember } from 'wasp/client/operations'
import { Button, ConfirmDialog, Modal } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AuthedPersonAvatar } from '../../people/AuthedPersonAvatar'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { SpacePeople, SpacePerson } from '../spacePeople'
import type { SpaceViewOf } from '../spaceView'
import { SpaceFrame } from '../components/SpaceFrame'
import { PersonChooser } from '../components/PersonChooser'
import { lastAdminReason, lastAdminRefusal, namesAnd, peoplePageNote } from '../components/spaceWords'

type Act = { title: string; run: () => Promise<unknown> }

function PersonRow({ person, space, manage, isYou, lastAdmin, onAct, onRemove }: {
  person: SpacePerson
  space: SpaceViewOf
  manage: boolean
  /** The viewer's own row: Remove reads Leave. */
  isYou: boolean
  lastAdmin: boolean
  onAct: (act: Act) => void
  onRemove: (person: SpacePerson) => void
}) {
  const setRole = useAction(setSpaceMemberRole)
  // The tooltip gives the reason; "Nothing was changed" is said only once something was pressed.
  const refusal = lastAdmin ? { title: 'Not changed', reason: lastAdminReason(space.name), detail: lastAdminRefusal(space.name) } : undefined
  const admin = person.role === 'ADMIN'
  return (
    <li data-testid="space-person" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <AuthedPersonAvatar person={person} size="sm" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-body font-medium text-text-primary">{person.name}</b>
        <span className="block text-small text-text-muted">{admin ? 'Admin' : 'Member'}</span>
      </span>
      {manage && (
        // Full-size buttons: 44 px to tap on a phone (DESIGN-SYSTEM.md, Sizes), on a line of their own when the row is narrow.
        <span data-testid="space-person-actions" className="flex shrink-0 gap-2 max-sm:w-full max-sm:pl-9">
          <Button
            variant="secondary" refusal={admin ? refusal : undefined}
            onClick={() => onAct({
              title: admin ? `${person.name} is still an admin` : `${person.name} was not made an admin`,
              run: () => setRole({ spaceId: space.id, userId: person.userId, role: admin ? 'MEMBER' : 'ADMIN' }),
            })}
          >{admin ? 'Make member' : 'Make admin'}</Button>
          <Button variant="secondary" refusal={refusal} onClick={() => onRemove(person)}>{isYou ? 'Leave' : 'Remove'}</Button>
        </span>
      )}
    </li>
  )
}

/** A team space's People (N16, S8, S12): its members, admins first; its admins add, promote, demote and remove. */
export function SpacePeopleBody({ view }: { view: SpaceViewOf }) {
  const query = useQuery(getSpacePeople, { key: view.key })
  const read = useBackgroundRead(query, { what: `${view.name}'s people` })
  const add = useAction(addSpaceMember)
  const remove = useAction(removeSpaceMember)
  const { data: me } = useAuth()
  const attention = useAttention()
  const [adding, setAdding] = useState(false)
  // Who Add someone has added since it opened, and who it is adding now: neither is offered again meanwhile.
  const [added, setAdded] = useState<Array<{ userId: string; name: string }>>([])
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [removing, setRemoving] = useState<SpacePerson | null>(null)
  const data = query.data as SpacePeople | undefined
  const people = data?.people ?? []
  const manage = !!data?.youAreAdmin
  const admins = people.filter(p => p.role === 'ADMIN').length
  const leaving = !!removing && removing.userId === me?.id

  const act = async ({ title, run }: Act): Promise<boolean> => {
    try {
      await run()
    } catch (err) {
      attention.show({ title, text: pressFailureWords(err), retry: () => void act({ title, run }) })
      return false
    }
    void query.refetch()
    return true
  }

  const addPerson = async (p: { userId: string; name: string }) => {
    setPending(s => new Set(s).add(p.userId))
    const ok = await act({ title: `${p.name} was not added`, run: () => add({ spaceId: view.id, userId: p.userId }) })
    setPending(s => { const next = new Set(s); next.delete(p.userId); return next })
    if (ok) setAdded(a => [...a, { userId: p.userId, name: p.name }])
  }
  const openAdding = () => { setAdded([]); setAdding(true) }

  return (
    <>
      <p className="text-small text-text-muted">{peoplePageNote(view.name)}</p>
      {manage && (
        <div><Button leadingIcon={<UserPlus size={14} aria-hidden />} onClick={openAdding}>Add someone</Button></div>
      )}
      {read.failedWithoutData
        ? read.nudge
        : query.isLoading
          ? <p className="text-small text-text-muted">Loading…</p>
          : (
            <ul aria-label="People" className="divide-y divide-border-subtle">
              {people.map(p => (
                <PersonRow
                  key={p.userId} person={p} space={view} manage={manage} isYou={p.userId === me?.id}
                  lastAdmin={p.role === 'ADMIN' && admins <= 1}
                  onAct={a => void act(a)} onRemove={setRemoving}
                />
              ))}
            </ul>
          )}
      {/* It stays open for the next person; Done closes it. Who was added is said here, as the list is behind it. */}
      <Modal
        open={adding} onClose={() => setAdding(false)} title={`Add someone to ${view.name}`} bounded
        footer={<div className="flex justify-end"><Button onClick={() => setAdding(false)}>Done</Button></div>}
      >
        <p className="mb-3 text-small text-text-muted">They join as a member. {peoplePageNote(view.name)}</p>
        {added.length > 0 && (
          <p role="status" className="mb-3 text-small text-text-primary">
            {namesAnd(added.map(a => a.name))} {added.length === 1 ? 'is' : 'are'} now in {view.name}.
          </p>
        )}
        <PersonChooser
          leftOut={new Set([...people.map(p => p.userId), ...added.map(a => a.userId), ...pending])}
          onPick={p => void addPerson(p)}
        />
      </Modal>
      <ConfirmDialog
        open={removing !== null}
        title={!removing ? '' : leaving ? `Leave ${view.name}?` : `Remove ${removing.name} from ${view.name}?`}
        description={leaving
          ? `You stay in every project you are in. You stop seeing ${view.name}'s projects that are open only to the space, and its People and Settings.`
          : `They stay in every project they are in. They stop seeing ${view.name}'s projects that are open only to the space.`}
        confirmLabel={leaving ? 'Leave' : 'Remove'} destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const person = removing!
          setRemoving(null)
          const title = person.userId === me?.id ? `You did not leave ${view.name}` : `${person.name} was not removed`
          void act({ title, run: () => remove({ spaceId: view.id, userId: person.userId }) })
        }}
      />
      {attention.dialog}
    </>
  )
}

export function SpacePeoplePage() {
  const { spaceKey = '' } = useParams()
  return (
    <SpaceFrame spaceKey={spaceKey} section="people">
      {view => <SpacePeopleBody view={view} />}
    </SpaceFrame>
  )
}
