import type { TaskState, TaskTypeKind, TaskTypeView } from '@agenthix/core'

/** A task and a milestone chosen for one being made, in the words its form shows them with. */
export interface ChosenTask { id: string; key: string; title: string; projectId: string }
export interface ChosenMilestone { id: string; name: string; projectId: string }

/** A type by what it is, since each project has its own: a built-in one by its kind, any other by its name. */
export interface TypeWanted { kind: TaskTypeKind; name: string }

export const typeLike = (types: readonly TaskTypeView[], wanted: TypeWanted | undefined): TaskTypeView | undefined =>
  wanted && types.find(t => !t.archivedAt && (wanted.kind === 'CUSTOM' ? t.kind === 'CUSTOM' && t.name.toLowerCase() === wanted.name.toLowerCase() : t.kind === wanted.kind))

/** What a subtask starts as: an initiative's, an Epic; any other's, a Task (D10). */
export const subtaskType = (parent: { kind: string } | null | undefined): TypeWanted => (parent?.kind === 'INITIATIVE' ? { kind: 'EPIC', name: 'Epic' } : { kind: 'TASK', name: 'Task' })

export interface NewTaskValues {
  /** One of the project's types; '' until they are read, then Task. */
  typeId: string
  /** The column it starts in: the one it was added from (N2) or one chosen; '' is its type's Backlog column. */
  columnId: string
  title: string
  description: string
  /** Somebody else who will own it; '' is whoever makes it. */
  ownerId: string
  agentId: string
  /** A picker value (`<providerId>/<model>`); '' follows the default. */
  modelChoice: string
  /** undefined: the project's only code workspace, as before; the page has no field for it. */
  workspaceId: string | null | undefined
  /** `YYYY-MM-DD`, or ''. */
  due: string
  /** A `datetime-local` value, or '': when Run at… starts it. */
  startsAt: string
  priority: string
  /** The task it will be a subtask of. */
  parent: ChosenTask | null
  /** A milestone of its own; null takes its parent's, if that has one. */
  milestone: ChosenMilestone | null
  /** Operational, so with no milestone: the two are never both chosen. */
  operational: boolean
  /** All the products it is for; undefined until one is chosen: the project's one product, when it works on exactly one. */
  productIds?: string[]
  /** The current or an upcoming sprint to plan it into, or '' for none. */
  sprintId: string
  /** The project's custom fields: each field's chosen option; a field left out has none. */
  fields: Record<string, string>
  /** Images pasted or dropped on the description, attached once the task is made. */
  files: File[]
  /** The type and status it had in the project it was for before, taken up in the new one once its types are read. */
  before?: { type: TypeWanted; status: { name: string; state: TaskState } | null }
}

/** What it starts from: the address's parent, type and column (a board's), or what was typed and chosen where its form was opened. */
export interface NewTaskDefaults {
  parent?: ChosenTask
  milestone?: ChosenMilestone
  operational?: boolean
  typeId?: string
  columnId?: string
  type?: TypeWanted
  title?: string
  description?: string
  /** `YYYY-MM-DD`. */
  due?: string
}

/** The type a new task is when nothing else is asked for: Task. */
export function defaultTypeId(types: readonly TaskTypeView[], asked?: string): string {
  const open = types.filter(t => !t.archivedAt)
  return (open.find(t => t.id === asked) ?? open.find(t => t.kind === 'TASK') ?? open[0])?.id ?? ''
}

export function emptyNewTask(defaults: NewTaskDefaults = {}, types: readonly TaskTypeView[] = []): NewTaskValues {
  // A column from a board names its type.
  const owner = types.find(t => t.columns.some(c => c.id === defaults.columnId))
  const typeId = defaultTypeId(types, defaults.typeId ?? owner?.id ?? typeLike(types, defaults.type)?.id)
  const type = types.find(t => t.id === typeId)
  return {
    typeId,
    columnId: defaults.columnId && type?.columns.some(c => c.id === defaults.columnId) ? defaults.columnId : '',
    title: defaults.title ?? '', description: defaults.description ?? '', ownerId: '', agentId: '', modelChoice: '', workspaceId: undefined,
    due: defaults.due ?? '', startsAt: '', priority: 'MEDIUM', parent: defaults.parent ?? null, milestone: defaults.milestone ?? null, operational: defaults.operational ?? false, sprintId: '', fields: {}, files: [],
  }
}

/** The model is chosen for an agent's runs, so it is offered only once an agent is. */
export const showsModel = (v: NewTaskValues): boolean => v.agentId !== ''

/**
 * Choosing another agent drops a model picked for the first. Choosing another type drops a column that is not one of
 * its own.
 */
export function withChange(v: NewTaskValues, patch: Partial<NewTaskValues>, types: readonly TaskTypeView[]): NewTaskValues {
  const next = { ...v, ...patch }
  if (patch.agentId !== undefined && patch.agentId !== v.agentId) next.modelChoice = ''
  if (patch.typeId !== undefined && patch.typeId !== v.typeId) {
    const type = types.find(t => t.id === patch.typeId)
    if (!type?.columns.some(c => c.id === next.columnId)) next.columnId = ''
  }
  return next
}

/**
 * The same task for another project: what is written and planned stays; what is the first project's own (its agent and
 * what its runs work with, its sprints and its fields) goes. Its type and status are matched once the new project's are read.
 */
export function forAnotherProject(v: NewTaskValues, types: readonly TaskTypeView[]): NewTaskValues {
  const type = types.find(t => t.id === v.typeId)
  const column = type?.columns.find(c => c.id === v.columnId)
  return {
    ...v, typeId: '', columnId: '', ownerId: '', agentId: '', modelChoice: '', workspaceId: undefined, startsAt: '', sprintId: '', fields: {}, productIds: undefined,
    before: type ? { type: { kind: type.kind, name: type.name }, status: column ? { name: column.name, state: column.state } : null } : v.before,
  }
}

/** The type and status a form takes when a project's types are read: those it had in the project before, else what it starts from. */
export function onceTypesAreRead(v: NewTaskValues, defaults: NewTaskDefaults, types: readonly TaskTypeView[]): NewTaskValues {
  if (types.length === 0 || types.some(t => t.id === v.typeId)) return v
  if (!v.before) {
    const asked = emptyNewTask(defaults, types)
    return { ...v, typeId: asked.typeId, columnId: asked.columnId }
  }
  const { before, ...rest } = v
  const type = typeLike(types, before.type) ?? types.find(t => t.id === defaultTypeId(types))
  const column = before.status && (type?.columns.find(c => c.name === before.status!.name) ?? type?.columns.find(c => c.state === before.status!.state && c.defaultForState))
  return { ...rest, typeId: type?.id ?? '', columnId: column?.id ?? '' }
}

export const canCreate = (v: NewTaskValues): boolean => v.title.trim() !== '' && v.typeId !== ''

/** What the next task starts from after *Create more*: a fresh form of the same type, in the same column, under the same parent and for the same milestone, or operational as it was. */
export function freshAfterCreate(v: NewTaskValues, defaults: NewTaskDefaults, types: readonly TaskTypeView[]): NewTaskValues {
  return {
    ...emptyNewTask({ ...defaults, title: undefined, description: undefined, due: undefined, typeId: v.typeId, columnId: v.columnId || undefined, parent: v.parent ?? undefined }, types),
    milestone: v.milestone, operational: v.operational,
  }
}
