/**
 * The organisation's task types: a TaskType with no project, defined once with its statuses and offered in every
 * project beside the project's own (Task, Epic, Initiative and its custom types). A change applies everywhere; there are
 * no copies. Only CUSTOM; archived, never deleted. A name is unique across the organisation's types and every project's,
 * ignoring case, so a project never offers two types of one name. Made and changed through a person's connection only
 * (server/controlplane/orgTaskTypeOps.ts); the screens change only a project's own types (taskTypeOperations.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { stateColumns, type TaskTypeView, type TypeColumnDefinition } from '@agenthix/core'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { checkedColumns, checkedIcon, checkedTypeName, setTaskTypeArchived, taskTypeView, VIEW_SELECT } from './taskTypeService'

/** At most this many of the organisation's own types, archived ones included. */
export const ORG_TASK_TYPES_MAX = 100

export const ORG_TYPE_NOT_FOUND = "No organisation task type has that id: list_org_task_types lists them"

/** Whether a project offers the type: its own, or the organisation's. */
export function offeredIn(type: { projectId: string | null }, projectId: string): boolean {
  return type.projectId === null || type.projectId === projectId
}

/** The types a project offers, as a filter: its own and the organisation's. */
export function offeredTypesWhere(projectId: string): Prisma.TaskTypeWhereInput {
  return { OR: [{ projectId }, { projectId: null }] }
}

/** Refuses a name any project's type or the organisation's has, ignoring case. A clash names no project. */
export async function refuseNameTakenAnywhere(name: string, exceptTypeId?: string): Promise<void> {
  const taken = await prisma.taskType.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptTypeId ? { id: { not: exceptTypeId } } : {}) },
    select: { projectId: true },
  })
  if (!taken) return
  throw new HttpError(409, taken.projectId === null
    ? `The organisation already has a task type named "${name}". Choose another name. Nothing was changed.`
    : `A project already has a task type of its own named "${name}", so the organisation can't have one of that name. Choose another name. Nothing was changed.`)
}

export async function listOrgTaskTypes(includeArchived = false): Promise<TaskTypeView[]> {
  const rows = await prisma.taskType.findMany({
    where: { projectId: null, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: VIEW_SELECT,
  })
  return rows.map(taskTypeView)
}

async function orgTypeOf(typeId: string) {
  const type = await prisma.taskType.findUnique({ where: { id: typeId }, select: { id: true, projectId: true, name: true } })
  // A project's own type reads as none here: it is changed in its project.
  if (!type || type.projectId !== null) throw new HttpError(404, ORG_TYPE_NOT_FOUND)
  return type
}

function nameTaken(err: unknown, name: string): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw new HttpError(409, `The organisation already has a task type named "${name}". Choose another name. Nothing was changed.`)
  }
  throw err
}

/** A new organisation type, with the statuses given in their order, or one per task state. Last in the list. */
export async function createOrgTaskType(params: { name: unknown; icon?: unknown; columns?: TypeColumnDefinition[] }): Promise<TaskTypeView> {
  const name = checkedTypeName(params.name)
  const icon = params.icon === undefined ? 'task' : checkedIcon(params.icon)
  const columns = checkedColumns(params.columns ?? stateColumns())
  await refuseNameTakenAnywhere(name)
  const count = await prisma.taskType.count({ where: { projectId: null } })
  if (count >= ORG_TASK_TYPES_MAX) throw new HttpError(400, `The organisation has at most ${ORG_TASK_TYPES_MAX} task types. Nothing was changed.`)
  const last = await prisma.taskType.aggregate({ where: { projectId: null }, _max: { order: true } })
  const created = await prisma.taskType.create({
    data: {
      projectId: null, name, icon, kind: 'CUSTOM', order: (last._max.order ?? -1) + 1,
      columns: { create: columns.map((c, order) => ({ name: c.name, colour: c.colour, state: c.state, defaultForState: c.defaultForState, order })) },
    },
    select: VIEW_SELECT,
  }).catch(err => nameTaken(err, name))
  triggerSnapshotPush()
  return taskTypeView(created)
}

/** Renames an organisation type, or changes its icon: every project sees the change. */
export async function updateOrgTaskType(params: { typeId: string; name?: unknown; icon?: unknown }): Promise<TaskTypeView> {
  const type = await orgTypeOf(params.typeId)
  const name = params.name === undefined ? undefined : checkedTypeName(params.name)
  const icon = params.icon === undefined ? undefined : checkedIcon(params.icon)
  if (name !== undefined) await refuseNameTakenAnywhere(name, type.id)
  const updated = await prisma.taskType.update({
    where: { id: type.id },
    data: { ...(name !== undefined ? { name } : {}), ...(icon !== undefined ? { icon } : {}) },
    select: VIEW_SELECT,
  }).catch(err => nameTaken(err, name ?? type.name))
  triggerSnapshotPush()
  return taskTypeView(updated)
}

/**
 * Archives an organisation type with no open task in any project, or brings it back: archived, it is offered for no
 * new task, and the tasks it has keep it.
 */
export async function setOrgTaskTypeArchived(typeId: string, archived: boolean): Promise<TaskTypeView> {
  await orgTypeOf(typeId)
  return setTaskTypeArchived(typeId, archived)
}
