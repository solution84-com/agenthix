import { FOCUS_RING_INSET, ROW_ITEM, FOCUS_RING } from '@agenthix/ui/primitives'
import { Link } from 'react-router'
import { worksInProject } from '@agenthix/core'
import { useQuery, getPins, getProjectCards, getProjects } from 'wasp/client/operations'
import { PlaceAvatar } from '@agenthix/ui/primitives'
import { ReadFailedLine } from '../../shared/siteRead'

/**
 * What a pinned project's line says: what needs the person and what runs, or that it is quiet; to someone who has its
 * tasks and not its work, how many are open, and no word of what an agent is doing.
 */
export function projectLine(card: { needsYouCount: number; runningCount: number; openCount?: number } | undefined, works = true): string {
  if (!card) return ''
  if (!works) return card.openCount ? `${card.openCount} open` : 'No open tasks'
  const parts = [
    card.needsYouCount > 0 ? `${card.needsYouCount} ${card.needsYouCount === 1 ? 'needs' : 'need'} you` : null,
    card.runningCount > 0 ? `${card.runningCount} running` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'All quiet'
}

/** The projects the person pinned, with what is going on in each; the whole list is on Projects. */
export function HomePinned() {
  const { data: pins, error: pinsError, refetch: refetchPins } = useQuery(getPins)
  const { data: cards } = useQuery(getProjectCards)
  const { data: listed } = useQuery(getProjects)
  const tasksOnly = new Set((listed ?? []).filter((p) => !worksInProject(p)).map((p) => p.id))
  const projects = (pins ?? []).filter((p) => p.kind === 'PROJECT')
  return (
    <section aria-label="Pinned projects" className="rounded-xl border border-border bg-card px-3 py-2">
      <div className="flex items-baseline justify-between pb-1">
        <h2 className="text-small font-medium text-text-primary">Pinned projects</h2>
        <Link to="/projects" className={`rounded text-small font-medium text-link hover:underline ${FOCUS_RING}`}>All projects</Link>
      </div>
      {projects.length === 0 ? (
        !pins && pinsError ? <div className="py-2"><ReadFailedLine error={pinsError} what="Your pinned projects" retry={() => { void refetchPins() }} /></div>
          : <p className="py-2 text-small text-text-muted">{pins ? 'Pin a project to see what is going on in it here.' : 'Loading…'}</p>
      ) : (
        <ul>
          {projects.map((p) => (
            <li key={p.id} className="border-t border-border-subtle first:border-t-0">
              <Link to={p.href} className={`flex items-center gap-2 py-2 ${FOCUS_RING_INSET} ${ROW_ITEM}`}>
                <PlaceAvatar kind="project" id={p.itemId} name={p.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-small font-medium text-text-primary">{p.name}</span>
                  <span className="block truncate text-micro text-text-muted">{listed && projectLine(cards?.cards.find((c) => c.projectId === p.itemId), !tasksOnly.has(p.itemId))}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
