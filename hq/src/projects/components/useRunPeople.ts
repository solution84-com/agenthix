import { useQuery, getProjectMembers } from 'wasp/client/operations'
import { useAuth } from 'wasp/client/auth'
import { personNamed } from '../../conversations/components/runActWords'

export type RunPeople = {
  /** Who started the run, when a person did and it was not the viewer: "Started by Mia". */
  startedBy: string | null
  /** Who is told of its requests, when not the viewer: the run's person, else the task's (as hq notifies them). */
  notified: string | null
}

/**
 * Whose a task's run is, by name, when it is someone else's (collaboration, someone else's run). Named from the
 * project's members, a read that checks the viewer's access; null while it is read, and for the viewer.
 */
export function useRunPeople(task: { projectId: string; onBehalfOfUserId?: string | null; runOnBehalfOfUserId?: string | null } | null | undefined): RunPeople {
  const { data: me } = useAuth()
  const starterId = task?.runOnBehalfOfUserId ?? null
  const notifiedId = task ? task.runOnBehalfOfUserId ?? task.onBehalfOfUserId ?? null : null
  const others = [starterId, notifiedId].some(id => !!id && !!me && id !== me.id)
  const { data: members } = useQuery(getProjectMembers, others ? { projectId: task!.projectId } : undefined, { enabled: others })
  const names = members ? new Map(members.map(m => [m.userId, m.person.name])) : null
  const name = (id: string | null) => (id && me && id !== me.id ? personNamed(id, me.id, names) : null)
  return { startedBy: name(starterId), notified: name(notifiedId) }
}
