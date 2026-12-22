import type { ProjectRole } from '@agenthix/core'
import { useQuery, getProjects, getMyPersonalProject } from 'wasp/client/operations'
import { ReadFailedLine } from '../../shared/siteRead'
import { taskRights } from '../../shared/hooks/useTaskRights'
import { sameSide } from '../newTask/privateTasks'
import { MENU_ITEM, MenuHeading, PlaceAvatar, PopSheet } from '@agenthix/ui/primitives'

type Listed = { id: string; key: string; name: string; isMember: boolean; myRole: ProjectRole | null; personalOwnerId: string | null; personalSpace?: boolean; closedAt?: string | Date | null }

export type NewTaskPlace = { key: string; name: string; id: string; /** The person's alone. */ own?: boolean }

/**
 * The places a person may make a task in, as read: the open projects they plan in, then their own space; and, for a read
 * that failed with nothing held, what could not be read and its Try again, so a failure is never drawn as a shorter
 * list or Loading… for ever (handler 7).
 */
export function useNewTaskPlacesRead(): {
  places: NewTaskPlace[]
  failed: { what: string; error: unknown; retry: () => void } | null
} {
  const projects = useQuery(getProjects)
  const space = useQuery(getMyPersonalProject)
  const listed = (Array.isArray(projects.data) ? projects.data : []) as Listed[]
  const working = listed
    .filter(p => !p.personalOwnerId && !taskRights(p).whyNotPlan)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(p => ({ id: p.id, key: p.key, name: p.name }))
  const projectsFailed = !!projects.error && projects.data === undefined
  // Until the projects have answered (through their quiet retries), Your space alone would read as the whole list.
  const projectsRead = projects.data !== undefined
  const places = !projectsRead ? [] : space.data ? [...working, { id: space.data.id, key: space.data.key, name: 'Your space', own: true }] : working
  const spaceFailed = !!space.error && space.data === undefined
  if (!projectsFailed && !spaceFailed) return { places, failed: null }
  const what = projectsFailed && spaceFailed ? 'The places for a new task' : projectsFailed ? 'Your projects' : 'Your space'
  const retry = () => {
    if (projectsFailed) void projects.refetch()
    if (spaceFailed) void space.refetch()
  }
  return { places, failed: { what, error: projectsFailed ? projects.error : space.error, retry } }
}

/** The places a person may make a task in: the open projects they plan in, then their own space. */
export function useNewTaskPlaces(): NewTaskPlace[] {
  return useNewTaskPlacesRead().places
}

/** Those a task for a milestone, or under a task, of this project may be made in (`privateTasks.ts`): the projects they plan in that others read, or, where that is the person's own, their own. */
export function usePlacesFor(forProjectId: string | undefined): NewTaskPlace[] {
  const { data } = useQuery(getProjects)
  const all = ((Array.isArray(data) ? data : []) as Listed[]).map(p => ({ ...p, own: !!p.personalOwnerId }))
  return all
    .filter(p => !taskRights(p).whyNotPlan && forProjectId !== undefined && sameSide(p, { own: all.find(x => x.id === forProjectId)?.own }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(p => ({ id: p.id, key: p.key, name: p.personalSpace ? 'Your space' : p.name, own: p.own }))
}

/**
 * New task on Your tasks asks where first (Y1): a task belongs to one project, so the menu lists the projects the
 * person plans in and their own space; choosing one opens New task there. A read that failed says so, with Try again.
 */
export function NewTaskInMenu({ onChoose, onClose }: { onChoose: (projectKey: string) => void; onClose: () => void }) {
  const { places, failed } = useNewTaskPlacesRead()
  return (
    <PopSheet label="New task in" onClose={onClose}>
      <MenuHeading label="New task in…" />
      {failed && <div className="px-3 py-2"><ReadFailedLine error={failed.error} what={failed.what} retry={failed.retry} /></div>}
      {!failed && places.length === 0 && <p className="px-3 py-2 text-small text-text-muted">Loading…</p>}
      {places.map(p => (
        <button key={p.id} type="button" role="menuitem" className={`${MENU_ITEM} items-center`} onClick={() => onChoose(p.key)}>
          <PlaceAvatar kind="project" id={p.id} name={p.name} size="sm" />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
        </button>
      ))}
    </PopSheet>
  )
}
