import { worksInProject, type ProjectRole } from '@agenthix/core'
import { useQuery, getProjects } from 'wasp/client/operations'

/** Shown beside a control a project Viewer cannot use, and as the line at the top of what they read (adr-0102). */
export const VIEWER_CANNOT_WORK = "You're a Viewer here: you can read this project but not change it. Ask one of its admins to make you a Member."

/** Shown beside a control in a closed project (spaces spec S18): nobody changes it, its admins included, until it is reopened. */
export const CLOSED_CANNOT_WORK = 'This project is closed: everything in it is kept and read-only. Its admins can reopen it.'

type ProjectStanding = {
  id: string
  key: string
  isMember: boolean
  myRole: ProjectRole | null
  closedAt?: string | Date | null
}

/**
 * Why the signed-in person cannot work in each project, or undefined when they can: a Member or Admin of it, or its
 * owner when it is their own Chat, works in it unless it is closed (spaces spec S18), which caps everyone at reading.
 * A Viewer reads and changes nothing (adr-0102). The server refuses regardless, so this only keeps the controls from
 * offering what would be refused. Until the projects have loaded, and for a project not known yet, the controls stay
 * enabled rather than flashing disabled.
 */
export function useWhyNotWorkWhere(by: 'id' | 'key' = 'id'): (project: string | null | undefined) => string | undefined {
  const { data } = useQuery(getProjects)
  const projects: ProjectStanding[] | undefined = Array.isArray(data) ? data : undefined
  return (ref) => {
    const project = ref ? projects?.find(p => p[by] === ref) : undefined
    if (!project) return undefined
    if (project.closedAt) return CLOSED_CANNOT_WORK
    return worksInProject(project) ? undefined : VIEWER_CANNOT_WORK
  }
}

export function useMayWorkWhere(by: 'id' | 'key' = 'id'): (project: string | null | undefined) => boolean {
  const whyNot = useWhyNotWorkWhere(by)
  return (ref) => whyNot(ref) === undefined
}

export function useMayWork(projectId: string | null | undefined): boolean {
  return useMayWorkWhere()(projectId)
}

/** The reason a control in this project is refused, or undefined when the person may work in it. */
export function useWhyNotWork(projectId: string | null | undefined): string | undefined {
  return useWhyNotWorkWhere()(projectId)
}
