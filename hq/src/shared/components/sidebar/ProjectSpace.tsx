import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FOCUS_RING_INSET, PlaceAvatar, ROW_ITEM } from '@agenthix/ui/primitives'
import { useQuery, getProjectSpaces } from 'wasp/client/operations'
import { spaceHref, spaceMarkId, spaceName, type SpaceAddressRef } from './spaceNav'

/** A space with the viewer's projects in it, as `getProjectSpaces` answers. */
export type ProjectSpaceRef = SpaceAddressRef & { id: string; name: string; projectIds: string[] }

/** The space a project is in, among those the viewer's listed projects are in; null when it is not among them. */
export function spaceOfProject(spaces: ProjectSpaceRef[], projectId: string): ProjectSpaceRef | null {
  return spaces.find((s) => s.projectIds.includes(projectId)) ?? null
}

/** The project's space, read once and shared by the breadcrumb and Find a project; null until it is known. */
function useProjectSpace(projectId: string): ProjectSpaceRef | null {
  const { data } = useQuery(getProjectSpaces)
  return data ? spaceOfProject(data as ProjectSpaceRef[], projectId) : null
}

/**
 * The breadcrumb's first part inside a project (N18): its space, opening the space's Overview. While the space is
 * being read, or could not be, the part the page gave is kept (the list of projects), so the breadcrumb never breaks.
 */
export function ProjectSpaceCrumb({ projectId, fallback }: { projectId: string; fallback: ReactNode }) {
  const space = useProjectSpace(projectId)
  if (!space) return <>{fallback}</>
  return (
    <Link to={spaceHref(space)} className="text-text-secondary hover:text-text-primary truncate">
      {spaceName(space)}
    </Link>
  )
}

/** Find a project's first row (N19): the project's space, which opens the space. Nothing until it is known. */
export function ProjectSpaceRow({ projectId, onChoose }: { projectId: string; onChoose: () => void }) {
  const space = useProjectSpace(projectId)
  if (!space) return null
  return (
    <Link
      to={spaceHref(space)}
      onClick={onChoose}
      data-testid="project-space-row"
      data-slot-place="spaces"
      className={`flex shrink-0 items-center gap-2 border-b border-border-subtle px-3 py-2 text-body ${FOCUS_RING_INSET} ${ROW_ITEM}`}
    >
      <PlaceAvatar kind="project" id={spaceMarkId(space)} name={spaceName(space)} size="sm" />
      <span className="min-w-0 flex-1 truncate">{spaceName(space)}</span>
      <span className="shrink-0 text-small text-text-muted">Open the space</span>
    </Link>
  )
}
