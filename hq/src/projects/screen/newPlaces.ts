import { worksInProject, type ProjectRole } from '@agenthix/core'
import type { WorkspacesAcrossPlaces } from '../../storage/workspacesAcrossPlaces'
import type { NewPlace } from './NewIntoPlace'
import { CHAT_PLACE } from './acrossListUrl'

/** The fields of a `getProjects` row the *New board* and *New routine* place pickers read. */
export interface PlaceProject {
  id: string
  key: string
  name: string
  executionSiteId: string | null
  personalSpace?: boolean
  isMember: boolean
  myRole: ProjectRole | null
}

export interface PlaceSite { id: string; label: string; status: string; isDefault: boolean }

const places = (projects: PlaceProject[]): NewPlace[] =>
  projects.map(p => p.personalSpace
    ? { id: p.id, value: CHAT_PLACE, name: 'Chat', key: null, siteLabel: null }
    : { id: p.id, value: p.key, name: p.name, key: p.key, siteLabel: null })

/** Where a routine may be added: the projects the person works in, their own Chat among them. */
export const routinePlaces = (projects: PlaceProject[]): NewPlace[] => places(projects.filter(p => worksInProject(p)))

/** Where a board may be added: a board is the plan's, so those they only plan in too (a Viewer adds nothing). */
export const boardPlaces = (projects: PlaceProject[]): NewPlace[] => places(projects.filter(p => worksInProject(p) || p.myRole === 'PLANNER'))

/** Where a workspace may be added, each with the site it would be on. */
export function workspacePlaces(across: WorkspacesAcrossPlaces | undefined, projects: PlaceProject[], sites: PlaceSite[]): NewPlace[] {
  const labelOf = (id: string | null | undefined) => sites.find(s => s.id === id)?.label ?? null
  // Where a person's own storage goes the first time it is used.
  const defaultLabel = sites.find(s => s.isDefault && s.status !== 'REVOKED')?.label ?? null
  return (across?.places ?? []).filter(p => p.mayAdd).map(p => ({
    id: p.ownerId,
    value: p.key ?? CHAT_PLACE,
    name: p.name,
    key: p.key,
    siteLabel: p.key ? labelOf(projects.find(pr => pr.id === p.ownerId)?.executionSiteId) : p.siteLabel ?? defaultLabel,
  }))
}
