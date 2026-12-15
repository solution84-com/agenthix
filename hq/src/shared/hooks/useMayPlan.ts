import { roleWorks, type ProjectRole } from '@agenthix/core'
import { useQuery, getProjects } from 'wasp/client/operations'

type Listed = { id: string; isMember: boolean; myRole: ProjectRole | null; personalOwnerId: string | null; closedAt?: string | Date | null }

/** Whether a role adds and changes a project's tasks (adr-0231): a Planner's, a Member's or an Admin's. */
export const rolePlans = (role: ProjectRole | null): boolean => role === 'PLANNER' || roleWorks(role)

/**
 * Whether the signed-in person adds and changes this project's tasks: a Planner, a Member or an Admin of it, or its owner,
 * while it is not closed. False until that is known, for a control that is offered rather than greyed. The server refuses
 * regardless.
 */
export function useMayPlan(projectId: string): boolean {
  const { data } = useQuery(getProjects)
  const project = (Array.isArray(data) ? (data as Listed[]) : []).find(p => p.id === projectId)
  return !!project && !project.closedAt && (rolePlans(project.myRole) || (project.personalOwnerId !== null && project.isMember))
}
