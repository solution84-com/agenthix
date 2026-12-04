import type { ProjectCardAction } from '@agenthix/ui/projects'
import { useParams } from 'react-router'
import { EmptyState } from '@agenthix/ui/primitives'
import { ProjectFactCard, useTakeOver, type ProjectFact } from '../../projects/screen/TakeOver'
import { ClosedFold } from '../../projects/screen/ClosedFold'
import { CARD_COLUMNS } from '../../projects/screen/PinnedProjects'
import type { SpaceViewOf } from '../spaceView'
import { SpaceFrame } from '../components/SpaceFrame'
import { SpaceProjects } from '../components/SpaceProjects'
import { SpaceNewProject, mayCreateProjectIn } from '../components/SpaceNewProject'
import { useSpaceProjectMove } from '../components/SpaceProjectMove'
import { noProjectsWords } from '../components/spaceWords'

// The facts' cards: the project cards' grid, with room between them on a phone too (each holds its own buttons).
const FACT_GRID = `grid grid-cols-1 gap-3 md:gap-4 ${CARD_COLUMNS}`

/**
 * For an org admin, the space's projects they can't see, each only as the fact that it exists (S9a, S9b, N21a), with
 * Take over administration. Nothing is drawn when hq sent none.
 */
function ProjectFacts({ facts, move }: { facts: ProjectFact[]; move?: (project: ProjectFact) => ProjectCardAction }) {
  const { ask, dialogs } = useTakeOver()
  if (facts.length === 0) return null
  const open = facts.filter(f => !f.closedAt)
  const closed = facts.filter(f => f.closedAt)
  const grid = (list: ProjectFact[]) => (
    <div className={FACT_GRID}>
      {list.map(f => <ProjectFactCard key={f.id} fact={f} onTakeOver={() => ask(f)} move={move?.(f)} />)}
    </div>
  )
  return (
    <section aria-labelledby="space-facts-heading" className="space-y-2">
      <h2 id="space-facts-heading" className="text-body font-medium text-text-primary">Projects you are not in · {facts.length}</h2>
      <p className="text-small text-text-muted">You see that these exist, not their work. Taking one over makes you its admin, and its members are told.</p>
      {open.length > 0 && grid(open)}
      {/* Closed ones folded, as the space's own are (N13); take-over and Move stay, as S18 allows on a closed project. */}
      {closed.length > 0 && <ClosedFold count={closed.length}>{grid(closed)}</ClosedFold>}
      {dialogs}
    </section>
  )
}

/**
 * A space's Projects (N13, N15): the projects hq lists for this viewer, closed ones folded, and an org admin's facts;
 * for an org admin, Move on each, those they are not in included (S20).
 */
export function SpaceProjectsBody({ view }: { view: SpaceViewOf }) {
  const facts = (view.facts ?? []) as ProjectFact[]
  const move = useSpaceProjectMove(view)
  const emptyWords = view.kind === 'PERSON' ? 'No projects here yet.' : noProjectsWords({ isAdmin: mayCreateProjectIn(view), admins: view.admins })
  return (
    <>
      <SpaceProjects
        projects={view.projects}
        layout="cards"
        empty={facts.length > 0 ? null : <EmptyState variant="inline" title={emptyWords} />}
        action={move.action}
      />
      <ProjectFacts facts={facts} move={move.action} />
      {move.dialog}
    </>
  )
}

function ProjectsFrame({ spaceKey }: { spaceKey: string | null }) {
  return (
    <SpaceFrame spaceKey={spaceKey} section="projects" action={view => <SpaceNewProject view={view} />}>
      {view => <SpaceProjectsBody view={view} />}
    </SpaceFrame>
  )
}

export function SpaceProjectsPage() {
  const { spaceKey = '' } = useParams()
  return <ProjectsFrame spaceKey={spaceKey} />
}

/** Your space's Projects, at `/space/projects`: Personal and the person's other personal projects. */
export function YourSpaceProjectsPage() {
  return <ProjectsFrame spaceKey={null} />
}
