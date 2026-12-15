import { useCallback } from 'react'
import { roleWorks, type ProjectRole } from '@agenthix/core'
import { useQuery, getProjects } from 'wasp/client/operations'
import { useDemo } from '../../demo/useDemo'
import { DEMO_CONTROL_REFUSAL } from '../../demo/demoWords'
import { CLOSED_CANNOT_WORK } from './useMayWork'

/** Beside what someone who only sees the tasks may not change (tasks.md T3). */
export const CANNOT_PLAN = 'Planners and members change it'
/** Beside what is the work's, to someone who plans. */
export const CANNOT_CHOOSE_AGENT = 'Members choose the agent'
export const CANNOT_CHANGE_WORK = 'Members change it'
export const CANNOT_CHOOSE_PERSON = 'Admins choose who it is for'

type ProjectStanding = { id: string; isMember: boolean; myRole: ProjectRole | null; closedAt?: string | Date | null }

/** Why the signed-in person may not do each thing to a task of a project, in the words shown beside it; undefined where they may. */
export interface TaskRights {
  /** Whether the projects have been read: until then every control stays as it is for someone who may, and nothing is added to the page. */
  known: boolean
  /** Adding and changing its tasks: title, plan, dates, fields, order. */
  whyNotPlan?: string
  whyNotAgent?: string
  /** Model, start time, workspace, running it. */
  whyNotWork?: string
  whyNotPerson?: string
  whyNotComment?: string
  /** Removes anyone's comment. */
  admin: boolean
}

const MAY_ALL: TaskRights = { known: false, admin: false }

/** Their own personal project has them in it with no role, and is all theirs. */
export function taskRights(project: Omit<ProjectStanding, 'id'> | undefined, demo = false): TaskRights {
  if (!project) return MAY_ALL
  if (project.closedAt) {
    const why = CLOSED_CANNOT_WORK
    return { known: true, whyNotPlan: why, whyNotAgent: why, whyNotWork: why, whyNotPerson: why, whyNotComment: why, admin: false }
  }
  const { isMember, myRole } = project
  const own = isMember && myRole == null
  const works = own || roleWorks(myRole)
  const plans = works || myRole === 'PLANNER'
  const admin = own || myRole === 'ADMIN'
  return {
    known: true, admin,
    whyNotPlan: plans ? undefined : CANNOT_PLAN,
    whyNotAgent: works ? undefined : plans ? CANNOT_CHOOSE_AGENT : CANNOT_PLAN,
    whyNotWork: works ? undefined : CANNOT_CHANGE_WORK,
    whyNotPerson: admin ? undefined : CANNOT_CHOOSE_PERSON,
    // A demo's visitor reads its sample and writes nothing there (access.md A6b).
    whyNotComment: demo && !plans ? DEMO_CONTROL_REFUSAL : undefined,
  }
}

/** The rights in any project, by its id. The server refuses regardless: this keeps the controls from offering what would be refused. */
export function useTaskRightsWhere(): (projectId: string | null | undefined) => TaskRights {
  const { data } = useQuery(getProjects)
  const demo = useDemo().on
  return useCallback((projectId) => {
    const projects: ProjectStanding[] | undefined = Array.isArray(data) ? data : undefined
    return taskRights(projectId ? projects?.find(p => p.id === projectId) : undefined, demo)
  }, [data, demo])
}

export function useTaskRights(projectId: string | null | undefined): TaskRights {
  return useTaskRightsWhere()(projectId)
}
