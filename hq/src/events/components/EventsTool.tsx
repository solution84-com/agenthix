import { useEffect, useRef, useState } from 'react'
import { getProjectEvents, removeEventText, useQuery } from 'wasp/client/operations'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { Button, ConfirmDialog, SearchField, SegmentedControl } from '@agenthix/ui/primitives'
import { useSettled } from '../../projects/planning/components/pickers/usePicking'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import { byDay, dayHeading } from '../eventWords'
import type { EventView } from '../store'
import { EventForm } from './EventForm'
import { eventAnchor, EventRow } from './EventRow'

const REFRESH_MS = 60_000
const PAGE = 50

type Which = 'all' | 'decisions'

/** What happened in the project and who decided it, newest first (Home and Questions spec, Events). For whoever works in it. */
export function EventsTool({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [which, setWhich] = useState<Which>('all')
  const [typed, setTyped] = useState('')
  const [take, setTake] = useState(PAGE)
  const search = useSettled(typed.trim())
  const query = useQuery(getProjectEvents, { projectId, decisions: which === 'decisions', search, take }, { refetchInterval: REFRESH_MS, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'Events', pollMs: REFRESH_MS })
  const [form, setForm] = useState<{ corrects?: EventView } | null>(null)
  const [removing, setRemoving] = useState<EventView | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<{ words: string; retry?: () => void } | null>(null)
  const [said, setSaid] = useState('')
  /** The event the keyboard goes to once it is drawn: one just added, or the first of those Show more brought. */
  const [goTo, setGoTo] = useState<{ id: string } | { after: string } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const events = query.data?.events ?? []
  const finding = which === 'decisions' || search !== ''
  const narrow = (part: { which?: Which; typed?: string }) => {
    if (part.which !== undefined) setWhich(part.which)
    if (part.typed !== undefined) setTyped(part.typed)
    setTake(PAGE)
    setSaid('')
  }

  useEffect(() => {
    if (!goTo) return
    const at = 'id' in goTo ? events.findIndex(e => e.id === goTo.id) : events.findIndex(e => e.id === goTo.after) + 1
    const row = at >= 0 && events[at] ? document.getElementById(eventAnchor(events[at].id)) : null
    if (!row) return
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'center' })
    setGoTo(null)
  }, [events, goTo])

  function added(event: EventView) {
    setForm(null)
    // What was just added shows, whatever was being looked for.
    if (typed) setTyped('')
    if (which === 'decisions' && event.kind !== 'DECISION') setWhich('all')
    setSaid(event.replaces ? 'The correction was added.' : 'The event was added.')
    setGoTo({ id: event.id })
    void query.refetch()
  }
  async function removeText(event: EventView) {
    if (busy) return
    setBusy(true)
    setFailed(null)
    try {
      await removeEventText({ eventId: event.id })
      await query.refetch()
      setSaid('The text was removed.')
      setGoTo({ id: event.id })
    } catch (err) {
      setFailed({ words: pressFailureAnd(err), ...tryAgain(err, () => void removeText(event)) })
    } finally {
      setRemoving(null)
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-surface-1" data-testid="project-events">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border-subtle px-4 py-3">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="text-h2 font-medium text-text-primary outline-none">Events</h2>
          <p className="text-small text-text-muted">What happened in this project, and who decided it</p>
        </div>
        {query.data?.mayAdd && <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" onClick={() => { setSaid(''); setForm({}) }}>Add an event</Button>}
      </header>
      <div className="space-y-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl label="Which events" options={[{ value: 'all', label: 'All' }, { value: 'decisions', label: 'Decisions' }]} value={which} onChange={w => narrow({ which: w })} />
          <SearchField label="Search events" value={typed} onChange={t => narrow({ typed: t })} className="min-w-0 flex-1 sm:max-w-xs" />
        </div>
        <p role="status" className="text-small text-text-secondary empty:hidden">{said}</p>
        {read.nudge}
        {!query.data && !read.failedWithoutData && <p role="status" className="text-small text-text-muted">Loading…</p>}
        {query.data && events.length === 0 && <NoEvents finding={finding} decisions={which === 'decisions'} search={search} />}
        {byDay(events).map(({ day, events: those }) => (
          <section key={day} aria-labelledby={`events-${day}`} className="space-y-2">
            <h3 id={`events-${day}`} className="text-body font-medium text-text-primary">{dayHeading(those[0]!.at)}</h3>
            <ul className="rounded-xl border border-border bg-card">
              {those.map(e => (
                <EventRow key={e.id} e={e} mayAdd={query.data!.mayAdd} mayRemoveText={query.data!.mayRemoveText} shown={id => events.some(x => x.id === id)}
                  onGoTo={id => setGoTo({ id })} onCorrect={() => { setSaid(''); setForm({ corrects: e }) }} onRemoveText={() => { setSaid(''); setRemoving(e) }} />
              ))}
            </ul>
          </section>
        ))}
        {query.data?.more && (
          <Button type="button" variant="secondary" className="max-sm:min-h-11" aria-busy={query.isFetching && events.length < take - PAGE + 1}
            onClick={() => { setGoTo({ after: events.at(-1)!.id }); setTake(events.length + PAGE) }}>Show more</Button>
        )}
      </div>
      {form && <EventForm key={form.corrects?.id ?? 'new'} projectId={projectId} projectName={projectName} corrects={form.corrects} onClose={() => setForm(null)} onAdded={added} />}
      <ConfirmDialog open={removing !== null} title="Remove the text of this event?" confirmLabel="Remove the text" destructive busy={busy}
        description={<>“{removing?.title}” is removed for everyone, with its reason and its link, and can’t be brought back. The event stays, and says you removed its text.</>}
        onConfirm={() => { if (removing) void removeText(removing) }} onCancel={() => setRemoving(null)} />
      <ShowAttention kind="alert" title="The text was not removed" text={failed?.words} retry={failed?.retry} onClose={() => setFailed(null)} />
    </div>
  )
}

function NoEvents({ finding, decisions, search }: { finding: boolean; decisions: boolean; search: string }) {
  if (finding) {
    return <p className="text-body text-text-secondary">{search ? `No ${decisions ? 'decisions' : 'events'} match “${search}”.` : 'No decisions yet.'}</p>
  }
  return (
    <p className="max-w-[60ch] text-body text-text-secondary">
      Nothing yet. Milestones, sprints, and who joins or leaves show here by themselves. You and your agents add decisions, releases, incidents and changes of plan.
    </p>
  )
}
