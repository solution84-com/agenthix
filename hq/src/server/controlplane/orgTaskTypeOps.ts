/**
 * The organisation's task types through a person's connection only (projects/orgTaskTypes.ts): defined once, with
 * their statuses, and offered in every project. Listing them needs the connection's Read; making, changing and
 * archiving them its Manage and an organisation admin, on a connection not limited to some projects. An agent's run and
 * a conversation's turn have none of these tools. An organisation type holds no project's data: what is answered is its
 * name, icon and statuses.
 */
import { stateColumns, type TaskState, type TaskTypeView, type TypeColumnDefinition } from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from './types'
import { roleAtLeast } from '../identity/rolePolicy'
import { actingPerson } from './runPerson'
import { asControlPlane } from './asControlPlane'
import { createOrgTaskType, listOrgTaskTypes, setOrgTaskTypeArchived, updateOrgTaskType } from '../../projects/orgTaskTypes'

export type OrgTypeStatus = { name: string; state: TaskState; default?: boolean }

function connectionOnly(ctx: CallerContext, tool: string): void {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
}

/**
 * An organisation admin's connection, not limited to some projects: a change to the organisation's types reaches every
 * project. The connection's Manage permission is checked before, with every tool's group (connectionGroups.ts).
 */
async function requireOrgAdmin(ctx: CallerContext, tool: string): Promise<void> {
  connectionOnly(ctx, tool)
  if (ctx.kind === 'connection' && ctx.connection.projectIds !== null) {
    throw new ControlPlaneError('forbidden', `${tool} acts on every project, beyond the projects this connection is limited to`)
  }
  const { role } = await actingPerson(ctx, tool)
  if (!roleAtLeast(role, 'ADMIN')) throw new ControlPlaneError('forbidden', `${tool} needs an organisation admin; this connection's person is not one`)
}

function typeOut(t: TaskTypeView) {
  return {
    typeId: t.id, name: t.name, icon: t.icon, kind: t.kind, organisation: true, archived: t.archivedAt !== null,
    columns: t.columns.map(c => ({ columnId: c.id, name: c.name, state: c.state, ...(c.defaultForState ? { defaultForState: true } : {}) })),
  }
}

/**
 * The statuses as given, in their order: each state's default is the one marked, else its first. Their colour is the
 * one each state's built-in status has, so they read as the project's do.
 */
export function statusesOf(given: readonly OrgTypeStatus[] | undefined): TypeColumnDefinition[] | undefined {
  if (given === undefined) return undefined
  const colourOf = new Map(stateColumns().map(c => [c.state, c.colour]))
  const marked = new Set(given.filter(s => s.default).map(s => s.state))
  const seen = new Set<TaskState>()
  return given.map(s => {
    const first = !seen.has(s.state)
    seen.add(s.state)
    return { name: s.name, state: s.state, colour: colourOf.get(s.state) ?? 'neutral', defaultForState: marked.has(s.state) ? s.default === true : first }
  })
}

export async function listOrgTaskTypesOp(ctx: CallerContext, args: { includeArchived?: boolean }) {
  connectionOnly(ctx, 'list_org_task_types')
  await actingPerson(ctx, 'list_org_task_types')
  return { types: (await listOrgTaskTypes(args.includeArchived === true)).map(typeOut) }
}

export async function createOrgTaskTypeOp(ctx: CallerContext, args: { name: string; icon?: string; statuses?: OrgTypeStatus[] }) {
  await requireOrgAdmin(ctx, 'create_org_task_type')
  return typeOut(await asControlPlane(() => createOrgTaskType({ name: args.name, icon: args.icon, columns: statusesOf(args.statuses) })))
}

export async function updateOrgTaskTypeOp(ctx: CallerContext, args: { typeId: string; name?: string; icon?: string }) {
  await requireOrgAdmin(ctx, 'update_org_task_type')
  if (args.name === undefined && args.icon === undefined) throw new ControlPlaneError('invalid', 'Name what to change: name or icon. Nothing was changed.')
  return typeOut(await asControlPlane(() => updateOrgTaskType(args)))
}

export async function archiveOrgTaskTypeOp(ctx: CallerContext, args: { typeId: string; archived?: boolean }) {
  await requireOrgAdmin(ctx, 'archive_org_task_type')
  return typeOut(await asControlPlane(() => setOrgTaskTypeArchived(args.typeId, args.archived !== false)))
}
