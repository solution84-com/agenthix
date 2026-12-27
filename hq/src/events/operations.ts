/** A project's Events as people read them, add to them and correct them (Home and Questions spec, Events). */
import { HttpError, prisma } from 'wasp/server'
import { administersProject, mayWorkInProject, NOTHING_CHANGED, projectStanding, requireProjectAdmin } from '../projects/membership'
import { CLOSED_REFUSAL } from '../projects/closedProject'
import { entitledPeople, type PersonRef } from '../projects/onBehalfOfOperations'
import { personActor } from '../projects/taskActivity'
import { parseEvent, SEARCH_MAX } from './eventArgs'
import { blankEvent, eventsOf, viewsOf, writeEvent, type EventView } from './store'

type Ctx = { user?: { id: string } | null }

const PAGE = 50
const MOST = 1_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const EVENTS_NOT_FOUND = 'Project not found'

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

async function reads(projectId: unknown, me: string): Promise<{ projectId: string; works: boolean }> {
  if (typeof projectId !== 'string' || !projectId) throw new HttpError(400, 'Name the project')
  const standing = await projectStanding(projectId, me)
  if (standing === 'none') throw new HttpError(404, EVENTS_NOT_FOUND)
  return { projectId, works: standing === 'works' }
}

async function writes(id: unknown, me: string): Promise<string> {
  const { projectId, works } = await reads(id, me)
  if (!works) throw new HttpError(403, `${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  return projectId
}

export type ProjectEvents = { events: EventView[]; more: boolean; mayAdd: boolean; mayRemoveText: boolean }

export const getProjectEvents = async (
  args: { projectId: string; decisions?: boolean; search?: string; take?: number }, context: Ctx,
): Promise<ProjectEvents> => {
  const me = userOf(context)
  const { projectId, works } = await reads(args?.projectId, me)
  const search = typeof args.search === 'string' ? args.search.slice(0, SEARCH_MAX) : undefined
  const take = Number.isInteger(args.take) ? Math.min(Math.max(args.take!, 1), MOST) : PAGE
  const { rows, more } = await eventsOf(projectId, { decisions: args.decisions === true, search, take })
  return { events: await viewsOf(rows, me), more: more && take < MOST, mayAdd: works, mayRemoveText: works && await administersProject(projectId, me) }
}

/** Who a decision can be said to be made by: everyone who works in the project. */
export const getEventDeciders = async (args: { projectId: string }, context: Ctx): Promise<PersonRef[]> => {
  const me = userOf(context)
  return entitledPeople((await reads(args?.projectId, me)).projectId, me)
}

export type AddEventArgs = {
  /** The form's own, a UUID: the same press repeated writes one event. */
  id: string
  projectId: string
  kind: string
  title: string
  reason?: string | null
  link?: string | null
  /** Who made the decision; left out, the person adding it, or whoever the decision it corrects names. */
  decidedById?: string | null
  /** The event this corrects. */
  replacesId?: string | null
}

export const addProjectEvent = async (args: AddEventArgs, context: Ctx): Promise<EventView> => {
  const me = userOf(context)
  const projectId = await writes(args?.projectId, me)
  if (typeof args.id !== 'string' || !UUID.test(args.id)) throw new HttpError(400, `An event has an id of its own. ${NOTHING_CHANGED}`)
  const event = parseEvent(args)
  if ('refusal' in event) throw new HttpError(400, `${event.refusal}. ${NOTHING_CHANGED}`)
  const replacesId = typeof args.replacesId === 'string' ? args.replacesId : null
  const named = typeof args.decidedById === 'string' ? args.decidedById : undefined
  const decider = named === me ? null : named
  if (decider && !(await mayWorkInProject(projectId, decider))) throw new HttpError(400, `Only someone who works in this project can have decided it. ${NOTHING_CHANGED}`)
  const row = await writeEvent(projectId, event, personActor(me), { id: args.id, decidedById: decider, replacesId })
  return (await viewsOf([row], me))[0]!
}

/** An admin takes out text that should not be there; the event stays, and says so. */
export const removeEventText = async (args: { eventId: string }, context: Ctx): Promise<{ ok: true }> => {
  const me = userOf(context)
  const row = typeof args?.eventId === 'string' ? await prisma.projectEvent.findUnique({ where: { id: args.eventId }, select: { projectId: true } }) : null
  if (!row || (await projectStanding(row.projectId, me)) === 'none') throw new HttpError(404, 'Event not found')
  await requireProjectAdmin(row.projectId, me, 'Removing the text of an event')
  await blankEvent(args.eventId, me)
  return { ok: true }
}
