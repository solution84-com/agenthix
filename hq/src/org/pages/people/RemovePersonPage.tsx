import { useState, type ReactNode } from 'react'
import { ADMIN_CRUMB } from '../../../admin/adminCrumbs'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery, useAction, getOrgPerson, getRemovalHandovers, removePerson } from 'wasp/client/operations'
import { Button, BUTTON_SECONDARY, FOCUS_RING } from '@agenthix/ui/primitives'
import { firstName } from '@agenthix/ui/people'
import { AppLayout } from '../../../shared/layouts/AppLayout'
import { OrgPeopleGate } from './OrgPeopleGate'
import { RemoveDestinationRow } from './RemoveDestinationRow'
import { removalDestinations, type OpenTasksChoice } from './peopleFormat'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../shared/failureWords'
import { namesAnd } from '../../../spaces/components/spaceWords'
import { RecordNotFoundPage } from '../../../notFound/RecordNotFoundPage'
import { saysNotFound } from '../../../notFound/notFoundWords'

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mb-1 text-micro font-medium uppercase tracking-wide text-text-muted">{children}</h2>
}

function Lines({ items }: { items: ReactNode[] }) {
  return <div className="space-y-1.5 text-body text-text-secondary">{items.map((i, n) => <p key={n}>{i}</p>)}</div>
}

function RemovePerson({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const query = useQuery(getOrgPerson, { userId })
  const { data: view } = query
  const read = useBackgroundRead(query, { what: 'This person' })
  const remove = useAction(removePerson)
  const [chosen, setChosen] = useState<Record<string, OpenTasksChoice | undefined>>({})
  const handoverQuery = useQuery(getRemovalHandovers, { userId })
  const handoverRead = useBackgroundRead(handoverQuery, { what: 'The projects and spaces they run' })
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const crumbs = (last: string) => [ADMIN_CRUMB, { label: 'People', href: '/admin/people' }, { label: last }]

  if (!view && saysNotFound(query.error)) return <RecordNotFoundPage kind="person" trail={crumbs('').slice(0, 2)} />
  if (!view) {
    return <AppLayout breadcrumbs={crumbs('Remove')}><div className="px-6 py-16 text-center text-text-muted">{read.failedWithoutData ? read.nudge : 'Loading…'}</div></AppLayout>
  }
  const { person } = view
  const withTasks = view.projects.filter(p => p.openTaskCount > 0)
  const destinations = removalDestinations(view.projects, chosen)
  const lastAdminOf = handoverQuery.data?.lastAdminOf ?? []
  const lastAdminOfSpaces = handoverQuery.data?.lastAdminOfSpaces ?? []
  const refusal = !handoverQuery.data
    ? { reason: 'The projects and spaces they run were not read.', detail: `HQ has not said which projects and spaces ${person.name} is the last admin of yet. Nothing was changed.` }
    : !destinations
      ? { reason: 'Choose for every project first.', detail: `Choose where ${person.name}'s open work goes in every project first. Nothing was changed.` }
      : undefined

  if (person.state !== 'active' || view.isMe) {
    return (
      <AppLayout breadcrumbs={crumbs(person.name)}>
        <div className="px-6 py-16 text-center text-text-muted">
          {view.isMe ? 'You cannot remove your own account.' : `${person.name} has already left.`}{' '}
          <Link to={`/admin/people/${userId}`} className={`rounded text-link hover:underline ${FOCUS_RING}`}>Back</Link>
        </div>
      </AppLayout>
    )
  }

  async function submit() {
    if (!destinations) return
    setBusy(true)
    try {
      await remove({ userId, openTasks: destinations })
      navigate(`/admin/people/${userId}`)
    } catch (e) {
      setBusy(false)
      // A refusal (already left, not allowed) is final: asking again cannot change it.
      attention.show({
        title: `${person.name} was not removed`,
        text: pressFailureWords(e),
        ...(isFinal(e) ? {} : { retry: () => void submit() }),
      })
    }
  }

  const first = firstName(person.name)
  const doneOnBehalf = view.projects.reduce((n, p) => n + p.openTaskCount, 0)
  return (
    <AppLayout
      breadcrumbs={crumbs(`Remove ${person.name}`)}
      title={`Remove ${person.name} from the organisation`}
      subtitle={`${first} can be brought back. Nothing is deleted.`}
    >
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-x-10 gap-y-8 px-4 py-6 lg:grid-cols-2 lg:px-8">
        <div className="space-y-6">
          <section aria-label="What happens at once">
            <Heading>At once</Heading>
            <Lines items={[
              'Sign-in ends, on every device and connection',
              `${first} leaves ${view.projects.length + view.privateProjectCount} ${view.projects.length + view.privateProjectCount === 1 ? 'project' : 'projects'}; ${first}'s own model logins stop being used`,
            ]} />
          </section>
          {(handoverRead.failedWithoutData || lastAdminOf.length > 0) && (
            <section aria-label="Next admins">
              {/* Unread, it states no count: "could not ask" is never drawn as "none". */}
              <Heading>{handoverRead.failedWithoutData ? 'Next admin' : `Next admin · ${first} is the last admin of ${lastAdminOf.length === 1 ? 'a project' : `${lastAdminOf.length} projects`}`}</Heading>
              {handoverRead.failedWithoutData ? handoverRead.nudge : (
                <>
                  <p className="py-1 text-body text-text-secondary">You become the admin of {lastAdminOf.length === 1 ? 'it' : 'each one'}, and its members are told. Once inside, you can make one of them its admin.</p>
                  <ul className="divide-y divide-border-subtle">
                    {lastAdminOf.map(p => (
                      <li key={p.id} className="truncate py-3 text-body font-medium text-text-primary">{p.name}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          {lastAdminOfSpaces.length > 0 && (
            // A space is not taken over: it shows "No admin" to org admins until one is appointed (spaces spec S8).
            <section aria-label="Spaces left with no admin">
              <Heading>Spaces</Heading>
              <p className="py-1 text-body text-text-secondary">
                {first} is the only admin of {namesAnd(lastAdminOfSpaces.map(s => s.name))}; {lastAdminOfSpaces.length === 1 ? 'it' : 'each'} will have no admin, so appoint one in its Settings.
              </p>
            </section>
          )}
          <section aria-label="Their open tasks">
            <Heading>Open tasks{doneOnBehalf > 0 && ` · ${doneOnBehalf} done on ${first}'s behalf`}</Heading>
            {withTasks.length === 0 ? (
              <p className="py-1 text-body text-text-secondary">No project you can see has tasks done on their behalf.</p>
            ) : (
              <>
                <p className="py-1 text-body text-text-secondary">Choose, for each project, who the open tasks are done on behalf of now. Tasks left waiting do not run until someone takes them on.</p>
                <ul className="divide-y divide-border-subtle">
                  {withTasks.map(p => (
                    <RemoveDestinationRow key={p.id} project={p} personId={userId} personName={person.name} choice={chosen[p.id]} onChoose={c => setChosen(s => ({ ...s, [p.id]: c }))} />
                  ))}
                </ul>
              </>
            )}
            {view.privateProjectCount > 0 && (
              <p className="mt-2 text-small text-text-muted">In {view.privateProjectCount} private {view.privateProjectCount === 1 ? 'project' : 'projects'} you are not in, their open tasks wait.</p>
            )}
          </section>
          <section aria-label="What is kept">
            <Heading>Kept</Heading>
            <Lines items={[
              `${first}'s name on tasks, comments, messages and runs, shown as ${person.name} · left`,
              `${first}'s private conversations and personal files stay private: no one, admins included, can open them`,
            ]} />
          </section>
          {attention.dialog}
          <div className="flex items-center gap-3">
            <Button variant="danger" disabled={!refusal && busy} onClick={() => void submit()} refusal={refusal}>
              {busy ? 'Removing…' : `Remove ${person.name}`}
            </Button>
            <Link to={`/admin/people/${userId}`} className={`rounded-lg px-3 py-1.5 text-body ${BUTTON_SECONDARY}`}>Cancel</Link>
          </div>
        </div>
        <section aria-label="Afterwards" className="space-y-3">
          <Heading>Afterwards, on {first}'s page</Heading>
          <Lines items={[
            <><b className="font-medium text-text-primary">Reactivate</b>: the same account comes back with all its history; projects are added again by hand</>,
            <><b className="font-medium text-text-primary">Erase</b>: for a data-protection request, or when the organisation no longer needs it. Deleted: private conversations, personal project and files, memory, connections, model logins, name and picture. Stays with the projects: tasks, comments and task runs, the name replaced by <b className="font-medium text-text-primary">Former member</b>. It cannot be undone and asks for the person's name to be typed.</>,
          ]} />
          <p className="text-small text-text-muted">People who left are under "Left" at the foot of Manage organisation › People and invitations. They are not counted and not offered in pickers.</p>
        </section>
      </div>
    </AppLayout>
  )
}

export function RemovePersonPage() {
  const { userId } = useParams<{ userId: string }>()
  return <OrgPeopleGate><RemovePerson userId={userId!} /></OrgPeopleGate>
}
