import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery, getProjects, getProjectCards } from 'wasp/client/operations'
import type { ProjectCardAction } from '@agenthix/ui/projects'
import { ROW_ITEM, FOCUS_RING_INSET } from '@agenthix/ui/primitives'
import type { SpaceProjectCard } from '../spaceView'
import type { ProjectCardLine } from '../../projects/projectCardQueries'
import { ClosedFold } from '../../projects/screen/ClosedFold'
import { CARD_GRID } from '../../projects/screen/PinnedProjects'
import { projectCardFacts, useProjectCard } from '../../projects/screen/useProjectCard'

const projectHref = (p: SpaceProjectCard) => `/projects/${encodeURIComponent(p.key)}`

/** A press beside a project's card (Move, for an org admin: S20), drawn inside the card. */
export type ProjectAction = (project: SpaceProjectCard) => ProjectCardAction

type Listed = { id: string; description: string | null; personalOwnerId: string | null; personalSpace?: boolean }

/** What the Projects screen's read adds to a card: its description, and whether it is personal or Personal itself. */
const ownFields = (row: Listed | undefined) =>
  row ? { description: row.description, personalOwnerId: row.personalOwnerId, personalSpace: row.personalSpace } : { description: undefined }

/**
 * The cards, drawn as the Projects screen draws them: the description and the state line come from the same reads
 * as that screen's; a project they do not hold is drawn without them, never as *No description*.
 */
function Cards({ projects, action }: { projects: SpaceProjectCard[]; action?: ProjectAction }) {
  const { data: listed } = useQuery(getProjects)
  const { data: lines } = useQuery(getProjectCards)
  const listedById = new Map(((listed ?? []) as Listed[]).map(p => [p.id, p]))
  const lineOf = new Map(((lines?.cards ?? []) as ProjectCardLine[]).map(c => [c.projectId, c]))
  const { card, dialog } = useProjectCard(lineOf)
  return (
    <>
      <div className={CARD_GRID}>
        {projects.map(p => card(
          { ...p, ...ownFields(listedById.get(p.id)) },
          { action: action?.(p), testId: 'space-project' },
        ))}
      </div>
      {dialog}
    </>
  )
}

function Row({ project }: { project: SpaceProjectCard }) {
  return (
    <li>
      <Link
        to={projectHref(project)} data-testid="space-project" data-name={project.name}
        className={`flex flex-col rounded-lg px-2 py-2 sm:flex-row sm:items-baseline sm:gap-x-3 ${ROW_ITEM} ${FOCUS_RING_INSET}`}
      >
        <span className="min-w-0 truncate text-body font-medium text-text-primary">{project.name}</span>
        <span className="min-w-0 truncate text-small text-text-muted">{projectCardFacts(project).join(' · ')}</span>
      </Link>
    </li>
  )
}

function Group({ projects, layout, action }: { projects: SpaceProjectCard[]; layout: 'cards' | 'list'; action?: ProjectAction }) {
  return layout === 'cards'
    ? <Cards projects={projects} action={action} />
    : <ul className="divide-y divide-border-subtle">{projects.map(p => <Row key={p.id} project={p} />)}</ul>
}

/**
 * A space's projects the viewer may see (N10, N13), as hq listed them: open ones first, closed ones folded under
 * Closed. Each opens the project. `empty` is said when there is none at all; `action`, on cards, is drawn in each.
 */
export function SpaceProjects({ projects, layout, empty, action }: {
  projects: SpaceProjectCard[]
  layout: 'cards' | 'list'
  empty: ReactNode
  action?: ProjectAction
}) {
  const open = projects.filter(p => !p.closedAt)
  const closed = projects.filter(p => p.closedAt)
  if (projects.length === 0) return <>{empty}</>
  return (
    <div className="space-y-4">
      {open.length > 0 ? <Group projects={open} layout={layout} action={action} /> : <p className="text-small text-text-muted">No open projects.</p>}
      {closed.length > 0 && (
        <ClosedFold count={closed.length}><Group projects={closed} layout={layout} action={action} /></ClosedFold>
      )}
    </div>
  )
}
