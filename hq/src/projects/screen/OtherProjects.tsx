import { useQuery, getOrgAdminProjectFacts } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { CARD_GRID } from './PinnedProjects'
import { ProjectFactCard, useTakeOver, type ProjectFact } from './TakeOver'
import { ClosedFold } from './ClosedFold'

/**
 * For an org admin, the projects they are not in and cannot otherwise see, each as its facts with Take over
 * administration (spaces spec S9b, screens N21a). Projects already on the page, the open ones they may join, are
 * left out; closed ones are folded under Closed. Nothing is drawn while there are none.
 */
export function OtherProjects({ shownIds }: { shownIds: ReadonlySet<string> }) {
  const query = useQuery(getOrgAdminProjectFacts)
  const read = useBackgroundRead(query, { what: 'The projects you are not in' })
  const { ask, dialogs } = useTakeOver()
  const facts = ((query.data ?? []) as ProjectFact[]).filter(f => !shownIds.has(f.id))
  const open = facts.filter(f => !f.closedAt)
  const closed = facts.filter(f => f.closedAt)
  if (read.failedWithoutData) return <section aria-label="Other projects in the organisation">{read.nudge}</section>
  if (facts.length === 0) return null
  return (
    <section aria-labelledby="other-projects-heading">
      <h2 id="other-projects-heading" className="text-body font-medium text-text-primary">Other projects in the organisation · {facts.length}</h2>
      <p className="mb-2 text-small text-text-muted">You see that these exist, not their work. Taking one over makes you its admin, and its members are told.</p>
      {read.nudge}
      {open.length > 0 && <div className={CARD_GRID}>{open.map(f => <ProjectFactCard key={f.id} fact={f} onTakeOver={() => ask(f)} />)}</div>}
      {closed.length > 0 && (
        <ClosedFold count={closed.length}>
          <div className={CARD_GRID}>{closed.map(f => <ProjectFactCard key={f.id} fact={f} onTakeOver={() => ask(f)} />)}</div>
        </ClosedFold>
      )}
      {dialogs}
    </section>
  )
}
