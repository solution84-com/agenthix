/**
 * An agent outside Agenthix records and looks up a project's events through a connection with Change tasks (Home and Questions spec,
 * E1 to E4). It says who made a decision, and the event always says too that the connection recorded it.
 */
import { prisma } from 'wasp/server'
import { mayWorkInProject } from '../projects/membership'
import { asControlPlane } from '../server/controlplane/asControlPlane'
import { requireProjectEntitlement } from '../server/controlplane/authorize'
import { callerActor } from '../server/controlplane/runOnBehalfOf'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { ACTIVE_PERSON } from '../server/identity/people'
import { parseEvent } from './eventArgs'
import { eventsOf, viewsOf, writeEvent, type EventView } from './store'

type RecordArgs = { projectId: string; kind: string; title: string; reason?: string; decidedBy?: string; link?: string; replaces?: string }

const NOTHING = 'Nothing was recorded.'

function connectionPerson(ctx: CallerContext, tool: string): string {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
  return ctx.connection.userId
}

/** Null: the connection's own decision; undefined, on a correction: as the decision it corrects says. Someone who isn't there and one who doesn't work in the project are answered alike. */
async function deciderOf({ decidedBy: words, projectId, replaces }: RecordArgs, me: string): Promise<string | null | undefined> {
  const given = words?.trim().replace(/^@/, '') ?? ''
  if (!given && replaces) return undefined
  if (!given) throw new ControlPlaneError('invalid', `Say who made the decision (decidedBy): person, me, or a handle. ${NOTHING}`)
  if (given === 'me') return null
  if (given === 'person') return me
  const found = await prisma.user.findFirst({
    where: { ...ACTIVE_PERSON, OR: [{ id: given }, { auth: { identities: { some: { providerUserId: given.toLowerCase() } } } }] }, select: { id: true },
  })
  if (!found || !(await mayWorkInProject(projectId, found.id))) throw new ControlPlaneError('not_found', `decidedBy names nobody who works in this project. ${NOTHING}`)
  return found.id
}

const forTool = (e: EventView) => ({
  id: e.id, kind: e.kind.toLowerCase(), at: e.at, by: e.by,
  ...(e.kind === 'DECISION' ? { decidedBy: e.decidedBy ?? e.by } : {}),
  ...(e.title ? { title: e.title } : {}), ...(e.reason ? { reason: e.reason } : {}), ...(e.link ? { link: e.link } : {}),
  ...(e.people.length > 0 ? { people: e.people } : {}), ...(e.agents.length > 0 ? { agents: e.agents } : {}),
  ...(e.from ? { from: e.from } : {}), ...(e.to ? { to: e.to } : {}),
  ...(e.replaces ? { replaces: e.replaces } : {}), ...(e.replacedBy ? { replacedBy: e.replacedBy.id } : {}),
  ...(e.blanked ? { textRemoved: true } : {}),
})

async function recordEventOp(ctx: CallerContext, args: RecordArgs) {
  const me = connectionPerson(ctx, 'record_event')
  await requireProjectEntitlement(ctx, args.projectId, 'record_event', 'work')
  const event = parseEvent({ ...args, kind: args.kind?.toUpperCase() })
  if ('refusal' in event) throw new ControlPlaneError('invalid', `${event.refusal}. ${NOTHING}`)
  const decidedById = event.kind === 'DECISION' ? await deciderOf(args, me) : null
  const row = await asControlPlane(() => writeEvent(args.projectId, event, callerActor(ctx), { decidedById, replacesId: args.replaces ?? null }))
  return forTool((await viewsOf([row], null))[0]!)
}

async function listEventsOp(ctx: CallerContext, args: { projectId: string; decisionsOnly?: boolean; search?: string; limit?: number }) {
  connectionPerson(ctx, 'list_events')
  await requireProjectEntitlement(ctx, args.projectId, 'list_events', 'read')
  const { rows, more } = await eventsOf(args.projectId, { decisions: args.decisionsOnly, search: args.search, take: args.limit ?? 50 })
  return { events: (await viewsOf(rows, null)).map(forTool), more }
}

export const EVENT_TOOL_OPERATIONS = { record_event: recordEventOp, list_events: listEventsOp }
