/**
 * A project's events, read and written (Home and Questions spec, Events). They are its work's, so for whoever does or reads that work,
 * as its status update is, and not for a Viewer or a Planner (adr-0231). Nothing is edited or removed: a correction is
 * an event that replaces another, one for each, and taking the words out of one is an admin's alone. No auth here.
 */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { usernames } from '../projects/onBehalfOfOperations'
import { personWords } from '../projects/personWords'
import type { TaskActor } from '../projects/taskActivity'
import { NOTHING_CHANGED } from '../projects/membership'
import { milestoneHref } from '../projects/planning/components/links'
import { sprintsPath } from '../projects/sprints/sprintPaths'
import { isWritten, type ParsedEvent } from './eventArgs'
import { actorColumns } from './record'

export const EVENT_SELECT = {
  id: true, projectId: true, kind: true, at: true, title: true, reason: true, link: true, userId: true, viaConnection: true, agentId: true,
  decidedById: true, decidedVia: true, peopleIds: true, agentIds: true, milestoneId: true, sprintId: true, fromDate: true, toDate: true, tookOver: true,
  replacesId: true, replacedBy: { select: { id: true, at: true, kind: true } }, blankedAt: true, blankedById: true,
  project: { select: { key: true } },
} as const satisfies Prisma.ProjectEventSelect

export type EventRow = Prisma.ProjectEventGetPayload<{ select: typeof EVENT_SELECT }>

export type EventView = {
  id: string
  kind: EventRow['kind']
  at: string
  title: string | null
  reason: string | null
  link: string | null
  /** Who did or recorded it: "You", "Avery", "Claude Code, for Avery", an agent's name, or "Agenthix". */
  by: string
  /** Who made a decision, when that isn't whoever recorded it. */
  decidedBy: string | null
  /** Someone joined or left, or became the lead, by themselves. */
  bySelf: boolean
  people: string[]
  agents: string[]
  from: string | null
  to: string | null
  tookOver: boolean
  /** The milestone or the sprints, while it is still there. */
  open: { what: 'milestone' | 'sprint'; url: string } | null
  replaces: string | null
  replacedBy: { id: string; at: string; kind: EventRow['kind'] } | null
  blanked: { by: string; at: string } | null
  /** Written by someone, with its words, and nothing has replaced it. */
  correctable: boolean
}

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null

export async function viewsOf(rows: readonly EventRow[], me: string | null): Promise<EventView[]> {
  const people = new Set(rows.flatMap(r => [...r.peopleIds, ...[r.userId, r.decidedById, r.blankedById].filter((id): id is string => id !== null)]))
  const agentIds = [...new Set(rows.flatMap(r => [...r.agentIds, ...(r.agentId ? [r.agentId] : [])]))]
  const ids = (key: 'milestoneId' | 'sprintId') => rows.flatMap(r => r[key] ?? [])
  const [names, agents, milestones, sprints] = await Promise.all([
    usernames([...people]),
    prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } }),
    prisma.milestone.findMany({ where: { id: { in: ids('milestoneId') } }, select: { id: true, number: true } }),
    prisma.sprint.findMany({ where: { id: { in: ids('sprintId') } }, select: { id: true } }),
  ])
  const agentNames = new Map(agents.map(a => [a.id, a.name]))
  const numbers = new Map(milestones.map(m => [m.id, m.number]))
  const kept = new Set(sprints.map(s => s.id))
  const person = (id: string) => personWords({ userId: id, viaConnection: null }, me, names)
  const agent = (id: string) => agentNames.get(id) ?? 'A removed agent'
  const openOf = (r: EventRow): EventView['open'] => {
    const number = r.milestoneId ? numbers.get(r.milestoneId) : undefined
    if (number !== undefined) return { what: 'milestone', url: milestoneHref(`${r.project.key}-${number}`) }
    return r.sprintId && kept.has(r.sprintId) ? { what: 'sprint', url: sprintsPath(r.project.key) } : null
  }
  const byOf = (r: EventRow): string => {
    if (r.agentId) return agent(r.agentId)
    if (!r.userId && !r.viaConnection) return 'Agenthix'
    // "Avery decided, recorded by Claude Code": whose connection it is has been said.
    if (r.viaConnection && r.decidedById && r.decidedById === r.userId && !r.decidedVia) return r.viaConnection
    return personWords(r, me, names)
  }
  return rows.map(r => ({
    id: r.id, kind: r.kind, at: r.at.toISOString(), title: r.title, reason: r.reason, link: r.link,
    by: byOf(r), decidedBy: r.decidedById ? personWords({ userId: r.decidedById, viaConnection: r.decidedVia }, me, names) : null,
    bySelf: r.viaConnection === null && r.peopleIds.length === 1 && r.peopleIds[0] === r.userId,
    people: r.peopleIds.map(person), agents: r.agentIds.map(agent), from: day(r.fromDate), to: day(r.toDate), tookOver: r.tookOver,
    open: openOf(r), replaces: r.replacesId,
    replacedBy: r.replacedBy ? { id: r.replacedBy.id, at: r.replacedBy.at.toISOString(), kind: r.replacedBy.kind } : null,
    blanked: r.blankedAt ? { by: r.blankedById ? person(r.blankedById) : 'A removed person', at: r.blankedAt.toISOString() } : null,
    correctable: isWritten(r.kind) && r.blankedAt === null && r.replacedBy === null,
  }))
}

/** What a search finds: words that were written, a milestone's or sprint's name, and the people and agents an event names. */
async function matching(words: string): Promise<Prisma.ProjectEventWhereInput> {
  const like = { contains: words.replace(/[\\%_]/g, c => `\\${c}`), mode: 'insensitive' as const }
  const [people, agents] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ displayName: like }, { auth: { identities: { some: { providerUserId: like } } } }] }, select: { id: true }, take: 200,
    }),
    prisma.agent.findMany({ where: { name: like }, select: { id: true }, take: 200 }),
  ])
  const ids = people.map(p => p.id)
  return { OR: [{ title: like }, { reason: like }, { decidedById: { in: ids } }, { peopleIds: { hasSome: ids } }, { agentIds: { hasSome: agents.map(a => a.id) } }] }
}

/** The newest `take`, and whether there are more. */
export async function eventsOf(projectId: string, q: { decisions?: boolean; search?: string; take: number }): Promise<{ rows: EventRow[]; more: boolean }> {
  const words = q.search?.trim()
  const rows = await prisma.projectEvent.findMany({
    where: { AND: [{ projectId }, q.decisions ? { kind: 'DECISION' } : {}, words ? await matching(words) : {}] },
    orderBy: [{ at: 'desc' }, { id: 'desc' }], take: q.take + 1, select: EVENT_SELECT,
  })
  return { rows: rows.slice(0, q.take), more: rows.length > q.take }
}

const ALREADY = `Someone has corrected that event already. Correct the newer one instead. ${NOTHING_CHANGED}`

type Decider = { decidedById: string | null; decidedVia: string | null }

/** The event being corrected, and who made its decision. One that isn't in this project and one that isn't there are answered alike. */
async function toReplace(tx: Prisma.TransactionClient, projectId: string, id: string): Promise<Decider | null> {
  const old = await tx.projectEvent.findFirst({ where: { id, projectId }, select: { kind: true, blankedAt: true, userId: true, viaConnection: true, decidedById: true, decidedVia: true, replacedBy: { select: { id: true } } } })
  if (!old) throw new HttpError(404, `There is no such event in this project. ${NOTHING_CHANGED}`)
  if (!isWritten(old.kind)) throw new HttpError(400, `Agenthix wrote that event itself, so it isn't corrected. Add an event that says what is so. ${NOTHING_CHANGED}`)
  if (old.blankedAt) throw new HttpError(409, `The text of that event was removed, so there is nothing to correct. ${NOTHING_CHANGED}`)
  if (old.replacedBy) throw new HttpError(409, ALREADY)
  if (old.kind !== 'DECISION') return null
  return old.decidedById ? { decidedById: old.decidedById, decidedVia: old.decidedVia } : { decidedById: old.userId, decidedVia: old.viaConnection }
}

const clash = (err: unknown): string | null =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' ? JSON.stringify(err.meta ?? {}) : null

/**
 * Writes one. `id`: the form's own, so a press repeated because its answer was lost finds what the first one wrote.
 * `decidedById`: who made a decision, checked by the caller; null when whoever records it did, and left out, as the
 * decision it corrects says.
 */
export async function writeEvent(
  projectId: string, event: ParsedEvent, actor: TaskActor, more: { id?: string; decidedById?: string | null; replacesId?: string | null } = {},
): Promise<EventRow> {
  if (more.id) {
    const before = await prisma.projectEvent.findUnique({ where: { id: more.id }, select: EVENT_SELECT })
    if (before) return sameAgain(before, projectId, event, actor)
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const was = more.replacesId ? await toReplace(tx, projectId, more.replacesId) : null
      const said: Decider = more.decidedById === undefined && was ? was : { decidedById: more.decidedById ?? null, decidedVia: null }
      return tx.projectEvent.create({
        data: {
          ...(more.id ? { id: more.id } : {}), projectId, ...event, ...actorColumns(actor),
          ...(event.kind === 'DECISION' ? said : {}), replacesId: more.replacesId ?? null,
        },
        select: EVENT_SELECT,
      })
    })
  } catch (err) {
    const on = clash(err)
    if (!on) throw err
    // The same press twice at once meets on the id; two corrections of one event meet on what they replace.
    const mine = more.id ? await prisma.projectEvent.findUnique({ where: { id: more.id }, select: EVENT_SELECT }) : null
    if (mine) return sameAgain(mine, projectId, event, actor)
    throw new HttpError(409, ALREADY)
  }
}

/** What the first press wrote, unless the words were changed since: it is written, and never edited. */
function sameAgain(row: EventRow, projectId: string, event: ParsedEvent, actor: TaskActor): EventRow {
  if (row.projectId !== projectId || actor?.kind !== 'person' || row.userId !== actor.userId) throw new HttpError(409, `That event could not be added. ${NOTHING_CHANGED}`)
  if (row.kind !== event.kind || row.title !== event.title || row.reason !== event.reason || row.link !== event.link) {
    throw new HttpError(409, 'It was added already, with the words you sent first. Correct that event instead.')
  }
  return row
}

/** Takes the words out of one and leaves that it happened, and who took them out. Done twice, the first stands. */
export async function blankEvent(id: string, by: string): Promise<void> {
  await prisma.projectEvent.updateMany({
    where: { id, blankedAt: null, title: { not: null } },
    data: { title: null, reason: null, link: null, blankedAt: new Date(), blankedById: by },
  })
}
