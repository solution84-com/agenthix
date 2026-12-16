/**
 * A project, and a board's own fields, as the client protocol declares them (`@agenthix/core/client`): built
 * field by field from hq's rows, so a column added to the database reaches no client until it is declared there.
 */
import type { Board, Project, ProjectAgent, Task } from 'wasp/entities'
import type { Prisma } from '@prisma/client'
import type {
  AgentRef, BoardFields, ProjectAgentLink, ProjectDetail, ProjectFields, ProjectGroupRef, ProjectLeadView,
  ProjectListItem, ProjectRole, ProjectSiteShown, ProjectTask,
} from '@agenthix/core'
import { parseBoardFilter } from '@agenthix/core'
import { agentRef, taskFields, type TaskWithKind } from './taskWire'
import type { ShownPointers } from './planning/shownPointers'
import { statedClientVersion } from '../server/clientScope'
import { showsOnlyWork } from './boardCardService'

/**
 * Beside a project in an answer to hq's own pages: whether the reader reads its work. False for a Viewer, a Planner and
 * someone it is only open to, whose pages then ask for none of it. It is not part of the client protocol, so an app that
 * states its version is not sent it.
 */
export type ReadsItsWork = { seesWork?: boolean }

export function readsItsWork(seesWork: boolean): ReadsItsWork {
  return statedClientVersion() === null ? { seesWork } : {}
}

/** The products a project works on, in its admins' order: read with every project the client protocol answers. */
export const PROJECT_PRODUCTS = {
  products: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { product: { select: { id: true, name: true, slug: true } } } },
} as const satisfies Prisma.ProjectInclude
export type WithProducts = { products: Array<{ product: ProjectGroupRef }> }

/** `seesWork`: whether the reader may read its work. To anyone else, nothing of where and how its agents work (access.md A7). */
export function projectFields(p: Project & WithProducts, seesWork: boolean): ProjectFields {
  return {
    id: p.id, name: p.name, slug: p.slug, key: p.key, description: p.description,
    // `productId`, deprecated, is the first of its products: the column is written and never read.
    executionSiteId: seesWork ? p.executionSiteId : null, productId: p.products[0]?.product.id ?? null,
    productIds: p.products.map(pp => pp.product.id), programId: p.programId,
    defaultAgentId: seesWork ? p.defaultAgentId : null, accessLevel: p.accessLevel,
    runTimeLimitMinutes: seesWork ? p.runTimeLimitMinutes : null, runTurnLimit: seesWork ? p.runTurnLimit : null,
    archiveFinishedAfterDays: seesWork ? p.archiveFinishedAfterDays : null,
    personalOwnerId: p.personalOwnerId, personalSpace: p.personalSpace, leadUserId: p.leadUserId, createdAt: p.createdAt, updatedAt: p.updatedAt,
    // Declared since client protocol 1.10, optional, so a client before it reads past them.
    startsOn: p.startsOn, finishesOn: p.finishesOn, closedAt: p.closedAt,
  }
}

/** A saved board: what it is a view of (boardReads.ts). */
export function boardFields(b: Board): BoardFields {
  return {
    id: b.id, name: b.name, projectId: b.projectId, kind: 'WORKFLOW',
    archivedAt: null, createdAt: b.createdAt, updatedAt: b.updatedAt,
    view: { kind: b.view, typeId: b.typeId, fieldId: b.fieldId, filter: parseBoardFilter(b.filter) },
  }
}

const groupRef = (g: ProjectGroupRef | null): ProjectGroupRef | null => (g ? { id: g.id, name: g.name, slug: g.slug } : null)

type ListedProject = Project & WithProducts & {
  boards: Array<Pick<Board, 'id' | 'view'>>
  tasks: Array<Pick<Task, 'id' | 'state' | 'runState' | 'executionState'>>
  program: ProjectGroupRef | null
}

export function projectListItem(p: ListedProject, isMember: boolean, myRole: ProjectRole | null, seesWork: boolean): ProjectListItem {
  return {
    ...projectFields(p, seesWork),
    boards: p.boards.filter(b => seesWork || !showsOnlyWork({ kind: b.view })).map(b => ({ id: b.id })),
    tasks: p.tasks.map(t => ({
      id: t.id, state: t.state, runState: seesWork ? t.runState : null, executionState: seesWork ? t.executionState : null,
    })),
    product: groupRef(p.products[0]?.product ?? null),
    products: p.products.map(pp => groupRef(pp.product)!),
    program: groupRef(p.program),
    isMember,
    myRole,
  }
}

type OpenedProject = Project & WithProducts & {
  boards: Board[]
  tasks: Array<TaskWithKind & { assignedAgent: AgentRef | null }>
  agents: Array<ProjectAgent & { agent: AgentRef & { avatarUrl: string | null } }>
  program: ProjectGroupRef | null
}

function projectAgentLink(l: OpenedProject['agents'][number]): ProjectAgentLink {
  const { agent } = l
  return {
    projectId: l.projectId, agentId: l.agentId, direct: l.direct, createdAt: l.createdAt,
    agent: { id: agent.id, name: agent.name, handle: agent.handle, avatarUrl: agent.avatarUrl },
  }
}

function leadView(lead: ProjectLeadView | null): ProjectLeadView | null {
  if (!lead) return null
  const { person } = lead
  return {
    userId: lead.userId,
    username: lead.username,
    person: { userId: person.userId, name: person.name, handle: person.handle, avatarUrl: person.avatarUrl, state: person.state },
  }
}

/**
 * `tasks` as the caller has them already, with a person's reason in place of a held task's stored one, and their
 * `parents` as its reader is shown them. To someone who
 * doesn't see its work (`seesWork`), its tasks are the plan's, and its site and any execution board are left out.
 */
export function projectDetail(
  p: OpenedProject,
  shown: { tasks: OpenedProject['tasks']; pointers: ShownPointers; executionSite: ProjectSiteShown | null; lead: ProjectLeadView | null },
  seesWork: boolean,
): ProjectDetail {
  return {
    ...projectFields(p, seesWork),
    boards: p.boards.filter(b => seesWork || !showsOnlyWork({ kind: b.view })).map(boardFields),
    tasks: shown.tasks.map((t): ProjectTask => ({ ...taskFields(t, seesWork, shown.pointers), assignedAgent: agentRef(t.assignedAgent) })),
    agents: p.agents.map(projectAgentLink),
    product: groupRef(p.products[0]?.product ?? null),
    products: p.products.map(pp => groupRef(pp.product)!),
    program: groupRef(p.program),
    executionSite: seesWork && shown.executionSite
      ? { id: shown.executionSite.id, label: shown.executionSite.label, warning: shown.executionSite.warning }
      : null,
    lead: leadView(shown.lead),
  }
}
