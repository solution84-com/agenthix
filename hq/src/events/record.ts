/**
 * What Agenthix adds to a project's Events itself (Home and Questions spec, Events): written with the change it records, in the same
 * transaction, by whoever makes that change and knows who asked for it. Not recorded: making a project, with its first
 * admin and agents; a change of role; a milestone reopened, renamed or deleted; and what erasing a person clears.
 */
import type { Prisma } from '@prisma/client'
import type { TaskActor } from '../projects/taskActivity'

type Tx = Pick<Prisma.TransactionClient, 'projectEvent'>

type Milestone = { id: string; name: string; date: Date | null }
type Sprint = { id: string; startDate: Date; finishDate: Date }

export type OwnEvent =
  | { kind: 'MILESTONE_CREATED' | 'MILESTONE_RELEASED'; milestone: Milestone }
  | { kind: 'MILESTONE_MOVED'; milestone: Milestone; from: Date | null }
  | { kind: 'SPRINT_STARTED' | 'SPRINT_FINISHED'; sprint: Sprint; title: string }
  | { kind: 'PEOPLE_ADDED'; people: readonly string[]; tookOver?: boolean }
  | { kind: 'PEOPLE_REMOVED'; people: readonly string[] }
  | { kind: 'AGENTS_ADDED' | 'AGENTS_REMOVED'; agents: readonly string[] }
  /** Null: the project has no lead now. */
  | { kind: 'LEAD_CHANGED'; lead: string | null }

export function actorColumns(actor: TaskActor) {
  return {
    userId: actor?.kind === 'person' ? actor.userId : null, viaConnection: actor?.kind === 'person' ? actor.via ?? null : null,
    agentId: actor?.kind === 'agent' ? actor.agentId : null,
  }
}

function columnsOf(e: OwnEvent): Omit<Prisma.ProjectEventUncheckedCreateInput, 'projectId' | 'kind'> | null {
  switch (e.kind) {
    case 'MILESTONE_CREATED':
    case 'MILESTONE_RELEASED': return { title: e.milestone.name, milestoneId: e.milestone.id, toDate: e.milestone.date }
    case 'MILESTONE_MOVED': return { title: e.milestone.name, milestoneId: e.milestone.id, fromDate: e.from, toDate: e.milestone.date }
    case 'SPRINT_STARTED':
    case 'SPRINT_FINISHED': return { title: e.title, sprintId: e.sprint.id, fromDate: e.sprint.startDate, toDate: e.sprint.finishDate }
    case 'PEOPLE_ADDED': return e.people.length === 0 ? null : { peopleIds: [...e.people], tookOver: e.tookOver ?? false }
    case 'PEOPLE_REMOVED': return e.people.length === 0 ? null : { peopleIds: [...e.people] }
    case 'AGENTS_ADDED':
    case 'AGENTS_REMOVED': return e.agents.length === 0 ? null : { agentIds: [...e.agents] }
    case 'LEAD_CHANGED': return { peopleIds: e.lead ? [e.lead] : [] }
  }
}

/** Nothing is written for a change that touched no one. */
export async function recordEvent(tx: Tx, projectId: string, event: OwnEvent, actor: TaskActor): Promise<void> {
  const columns = columnsOf(event)
  if (columns) await tx.projectEvent.create({ data: { projectId, kind: event.kind, ...columns, ...actorColumns(actor) } })
}

/** Who joined and who left, from rows written anew: one event for each, however many people or agents a team brought. */
export async function recordMembershipChanges(
  tx: Tx, projectId: string,
  changes: { people: readonly { userId: string; before: unknown; after: unknown }[]; agents: readonly { agentId: string; before: boolean; after: boolean }[] },
  actor: TaskActor,
): Promise<void> {
  const people = (came: boolean) => changes.people.filter(p => (came ? p.before === null && p.after !== null : p.before !== null && p.after === null)).map(p => p.userId)
  const agents = (came: boolean) => changes.agents.filter(a => a.before !== came && a.after === came).map(a => a.agentId)
  await recordEvent(tx, projectId, { kind: 'PEOPLE_ADDED', people: people(true) }, actor)
  await recordEvent(tx, projectId, { kind: 'PEOPLE_REMOVED', people: people(false) }, actor)
  await recordEvent(tx, projectId, { kind: 'AGENTS_ADDED', agents: agents(true) }, actor)
  await recordEvent(tx, projectId, { kind: 'AGENTS_REMOVED', agents: agents(false) }, actor)
}
