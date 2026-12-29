/**
 * A project as a client reads it from hq: its own fields, the list of projects the person may see, and one
 * project opened with its boards, tasks, agents, site and lead. Dates are `Date`, as superjson carries them.
 */
import type { ScheduledChangeKind } from '../host/scheduledChange.js'
import type { BoardFields } from './boards.js'
import type { AgentRef, TaskFields } from './tasks.js'

/**
 * Who sees a project's tasks without being added to it: everyone in the organisation (`OPEN`), its space's members
 * (`SPACE`, since client protocol 1.10), or nobody (`PRIVATE`). None of them gives its work. A client that meets a value it does not know reads it as private
 * (`readProjectAccessLevel`, spaces.ts).
 */
export type ProjectAccessLevel = 'OPEN' | 'PRIVATE' | 'SPACE'
/**
 * A person's role in a project, each adding to the one before: a Viewer sees its tasks and comments on them, a Planner
 * adds and changes them, a Member does the work, an Admin runs it.
 */
export type ProjectRole = 'ADMIN' | 'MEMBER' | 'VIEWER' | 'PLANNER'

/**
 * The roles that do a project's work: read its files, conversations and runs, and start them. Tested for by name, never
 * as "not a Viewer", so a role added later opens nothing until someone adds it here.
 */
export const WORKING_ROLES = ['ADMIN', 'MEMBER'] as const satisfies readonly ProjectRole[]

export function roleWorks(role: ProjectRole | null | undefined): boolean {
  return role != null && (WORKING_ROLES as readonly ProjectRole[]).includes(role)
}

/**
 * Whether the reader of a listed project does its work. Their own personal project has them in it with no role, and
 * they do. It says nothing of a closed project, which nobody works in.
 */
export function worksInProject(project: { isMember: boolean; myRole?: ProjectRole | null }): boolean {
  return project.isMember && (project.myRole == null || roleWorks(project.myRole))
}

/** A project's own fields, as hq stores them. */
export type ProjectFields = {
  id: string
  name: string
  slug: string | null
  key: string
  description: string | null
  executionSiteId: string | null
  /**
   * The first of the products it works on.
   * @deprecated since 2.1; stops working in 4.0. Use `productIds` instead.
   */
  productId: string | null
  /** The products it works on, by id, in its admins' order (since 2.1). */
  productIds?: string[]
  programId: string | null
  defaultAgentId: string | null
  accessLevel: ProjectAccessLevel
  /** The project's own run limits; null: the organisation's. */
  runTimeLimitMinutes: number | null
  runTurnLimit: number | null
  /** Archive its finished tasks after this many days; 0: never; null: the organisation's default. */
  archiveFinishedAfterDays: number | null
  /** Set only on a person's personal project: that person. */
  personalOwnerId: string | null
  /** Whether this is the person's space (Your space), as against one of their other personal projects. */
  personalSpace: boolean
  leadUserId: string | null
  /** The space it is in (since 1.10). Every project is in one; a personal project in its person's own. */
  spaceId?: string
  /** Its optional dates (since 1.10): none is ongoing, and a finish needs no start. */
  startsOn?: Date | null
  finishesOn?: Date | null
  /** When it was closed (since 1.10): read-only for everyone until it is reopened; null while it is open. */
  closedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

/** The product or program a project is filed under. */
export type ProjectGroupRef = { id: string; name: string; slug: string }

/** A project in the list (`getProjects`). An open project is listed to everyone; `isMember` says if the reader is in it. */
export type ProjectListItem = ProjectFields & {
  boards: Array<{ id: string }>
  tasks: Array<{
    id: string
    runState: TaskFields['runState']
    state: TaskFields['state']
    executionState: TaskFields['executionState']
  }>
  /** The first of `products`. */
  product: ProjectGroupRef | null
  /** The products it works on, in its admins' order (since 2.1). */
  products?: ProjectGroupRef[]
  program: ProjectGroupRef | null
  isMember: boolean
  /** The reader's role in it; null when they are not a member. */
  myRole: ProjectRole | null
}

/** A task in an opened project: its agent. */
export type ProjectTask = TaskFields & { assignedAgent: AgentRef | null }

/** An agent on the project: `direct` is false when it is there only through teams. */
export type ProjectAgentLink = {
  projectId: string
  agentId: string
  direct: boolean
  createdAt: Date
  agent: AgentRef & { avatarUrl: string | null }
}

/** The project's site as a member is given it: its name as shown, and a warning when it is nearly out of room. */
export type ProjectSiteShown = {
  id: string
  label: string
  warning: string | null
  /** Set while the machine that keeps the project's files doesn't answer; `machine` is for fleet admins alone (since 2.4). */
  filesAway?: { since: string; machine?: string }
  /** Set while its files move to another machine, or are about to (since 2.4). */
  lock?: ProjectLockShown
  /** Set while its site is changed and runs there wait (since 2.4). `since`: ISO. */
  change?: SiteChangeShown
}

/** `since`: nobody can use its files from then on. `until`: agents at work have until then. `from` and `to` are machines, for fleet admins alone. */
export type ProjectLockShown = ({ since: string } | { until: string }) & { from?: string; to?: string }
export type SiteChangeShown = { kind: ScheduledChangeKind; since: string }

/** A person, as they are named wherever they appear. */
export type PersonSummaryView = {
  userId: string
  name: string
  /** The login name, without the @; null once erased. */
  handle: string | null
  avatarUrl: string | null
  /** Their cover; null for an erased person. */
  coverUrl?: string | null
  state: 'active' | 'left' | 'erased'
}

/** A project's lead: a label in its facts, granting nothing. */
export type ProjectLeadView = { userId: string; username: string; person: PersonSummaryView }

/** One project opened (`getProject`, `getProjectByKey`). */
export type ProjectDetail = ProjectFields & {
  boards: BoardFields[]
  tasks: ProjectTask[]
  agents: ProjectAgentLink[]
  /** The first of `products`. */
  product: ProjectGroupRef | null
  /** The products it works on, in its admins' order (since 2.1). */
  products?: ProjectGroupRef[]
  program: ProjectGroupRef | null
  executionSite: ProjectSiteShown | null
  /** Null when none is chosen, or the one chosen has left the project. */
  lead: ProjectLeadView | null
}

// ── Arguments ──

export type ProjectIdArgs = { projectId: string }
export type ProjectKeyArgs = { key: string }
