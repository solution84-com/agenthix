import { builtInTaskTypes, idFor, rankBetween } from '@agenthix/core'
import type { SeedOrganisation } from '@agenthix/core'
import { seedPlanning } from './planning'
import { GENERAL_SPACE_KEY, GENERAL_SPACE_NAME, ensurePersonSpace } from '../../spaces/defaultSpaces'
import { builtInBoardId } from '../../navigation/lists/builtInBoards'
import type { SeedContext } from './types'

type Column = { id: string; state: string }
type TypeIds = { id: string; columns: Record<string, Column> }

/** The organisation, its people, agents, teams, projects, task types, tasks and routines. Tasks come after their parents. */
export async function seedOrganisation(c: SeedContext): Promise<void> {
  const o = c.seed.organisation
  await seedOrg(c, o)
  await seedPeople(c, o)
  await seedTeamsAndAgents(c, o)
  await seedProjects(c, o)
  const types = await seedTypes(c, o)
  await seedTasks(c, o, types)
  await seedTaskExtras(c, o)
  await seedBoards(c, o)
  await seedPlanning(c, o)
  // Where each workspace on the site lives: hq's index of them. The site holds the workspaces' rows, from the same data.
  for (const w of c.seed.site.workspaces) await c.db.workspacePlacement.create({ data: { workspaceId: w.id, siteId: c.siteId } })
}

async function seedOrg(c: SeedContext, o: SeedOrganisation) {
  const { db } = c
  await db.org.updateMany({
    data: {
      name: o.org.name, handle: o.org.handle, mission: o.org.mission, vision: o.org.vision,
      setupCompletedAt: c.at(o.org.setupCompletedAt), timeZone: o.org.timeZone, automationAgentSchedules: o.org.agentSchedules,
    },
  })
}

async function seedPeople(c: SeedContext, o: SeedOrganisation) {
  const { db, deps } = c
  for (const p of o.people) {
    const providerData = JSON.stringify({ hashedPassword: await deps.hashPassword(deps.newPassword()) })
    // No one is a fleet admin: that mark is for the person who runs the machine, and the demo's visitors never do.
    await db.user.create({
      data: {
        id: p.id, displayName: p.displayName,
        pledgeDismissedAt: c.at(-1440),
        auth: { create: { identities: { create: { providerName: 'username', providerUserId: p.username, providerData } } } },
      },
    })
    await db.userSettings.create({ data: { userId: p.id, role: p.role, config: {}, timezone: o.org.timeZone, timezoneChosen: true } })
    await db.userStoragePlacement.create({ data: { userId: p.id, siteId: c.siteId } })
    await ensurePersonSpace(p.id, db)
  }
}

async function seedTeamsAndAgents(c: SeedContext, o: SeedOrganisation) {
  const { db, ids } = c
  for (const a of o.agents) {
    await db.agent.create({ data: { id: a.id, name: a.name, handle: a.handle, role: a.role } })
    await c.deps.writeAgentInstructions(db, a.id, a.instructions)
  }
  for (const t of o.teams) {
    await db.team.create({
      data: {
        id: t.id, name: t.name, purpose: t.purpose, createdBy: idFor(ids.people, t.createdBy, 'person'),
        people: { create: t.people.map(p => ({ userId: idFor(ids.people, p, 'person') })) },
      },
    })
    for (const a of t.agents) await db.teamAgent.create({ data: { teamId: t.id, agentId: idFor(ids.agents, a, 'agent') } })
  }
}

async function seedProjects(c: SeedContext, o: SeedOrganisation) {
  const { db, ids } = c
  const agent = (key: string) => (key === 'kernel' ? c.kernelId : idFor(ids.agents, key, 'agent'))
  const admin = o.people.find(p => p.role === 'ADMIN')!.id
  // General, with the sample's admins as its admins and its other people as members, as the upgrade makes it; a
  // personal project goes in its person's own space (spaces spec S26a).
  const general = (await db.space.create({
    data: {
      name: GENERAL_SPACE_NAME, key: GENERAL_SPACE_KEY, kind: 'TEAM',
      members: { create: o.people.map(p => ({ userId: p.id, role: p.role === 'ADMIN' ? 'ADMIN' as const : 'MEMBER' as const })) },
    },
    select: { id: true },
  })).id
  for (const p of o.projects) {
    const personalOwnerId = p.personalOwner ? idFor(ids.people, p.personalOwner, 'person') : null
    await db.project.create({
      data: {
        id: p.id, key: p.key, name: p.name, slug: p.slug, description: p.description,
        executionSiteId: c.siteId, leadUserId: idFor(ids.people, p.lead, 'person'), defaultAgentId: agent(p.defaultAgent),
        members: { create: p.members.map(m => ({ userId: idFor(ids.people, m.person, 'person'), role: m.role, ...(m.direct === undefined ? {} : { direct: m.direct }) })) },
        createdAt: c.at(p.createdAt),
        accessLevel: p.private ? 'PRIVATE' as const : 'OPEN' as const,
        spaceId: personalOwnerId ? await ensurePersonSpace(personalOwnerId, db) : general,
        ...(personalOwnerId ? { personalOwnerId } : {}),
        ...(p.agentSchedules ? { agentSchedules: true } : {}),
      },
    })
    if (p.teams.length) await db.projectTeam.createMany({ data: p.teams.map(t => ({ projectId: p.id, teamId: idFor(ids.teams, t.team, 'team'), role: t.role, addedById: admin })) })
    if (p.agents.length) await db.projectAgent.createMany({ data: p.agents.map(a => ({ projectId: p.id, agentId: agent(a) })) })
    if (p.pinnedBy.length) await db.pin.createMany({ data: p.pinnedBy.map((who, position) => ({ userId: idFor(ids.people, who, 'person'), kind: 'PROJECT' as const, itemId: p.id, position })) })
  }
}

async function makeType(c: SeedContext, projectId: string, t: { name: string; icon: string; kind: string; columns: { name: string; colour: string; state: string; defaultForState: boolean }[] }, order: number): Promise<TypeIds> {
  const made = await c.db.taskType.create({
    data: {
      projectId, name: t.name, icon: t.icon, kind: t.kind as 'TASK', order,
      columns: { create: t.columns.map((col, i) => ({ name: col.name, colour: col.colour, state: col.state as 'TODO', defaultForState: col.defaultForState, order: i })) },
    },
    include: { columns: true },
  })
  return { id: made.id, columns: Object.fromEntries(made.columns.map(col => [col.name, { id: col.id, state: col.state }])) }
}

async function seedTypes(c: SeedContext, o: SeedOrganisation): Promise<Record<string, TypeIds>> {
  const types: Record<string, TypeIds> = {}
  for (const p of o.projects) {
    for (const [order, t] of builtInTaskTypes().entries()) types[`${p.key}:${t.kind}`] = await makeType(c, p.id, t, order)
  }
  for (const t of o.taskTypes) {
    const made = await makeType(c, idFor(c.ids.projects, t.project, 'project'), { ...t, kind: 'CUSTOM' }, builtInTaskTypes().length)
    types[`${t.project}:${t.key}`] = made
    if (t.board) await c.db.board.create({ data: { id: t.board.id, name: t.board.name, projectId: idFor(c.ids.projects, t.project, 'project'), view: 'TYPE', typeId: made.id } })
  }
  // A milestone's number follows its project's tasks' (projects/placeNumber.ts): they share one sequence.
  const last = new Map<string, number>()
  for (const t of o.tasks) last.set(t.project, Math.max(last.get(t.project) ?? 0, t.number))
  for (const m of o.milestones) {
    const number = (last.get(m.project) ?? 0) + 1
    last.set(m.project, number)
    await c.db.milestone.create({
      data: {
        id: m.id, projectId: idFor(c.ids.projects, m.project, 'project'), name: m.name, date: m.at === null ? null : c.at(m.at), number,
        createdAt: c.at(o.projects.find(p => p.key === m.project)!.createdAt),
        ...(m.description ? { description: m.description } : {}),
        ...(m.releasedAt !== undefined ? { releasedAt: c.at(m.releasedAt), releasedById: idFor(c.ids.people, m.releasedBy!, 'person') } : {}),
        ...(m.releasedAt !== undefined ? { activity: { create: [{ kind: 'RELEASED' as const, userId: idFor(c.ids.people, m.releasedBy!, 'person'), createdAt: c.at(m.releasedAt) }] } } : {}),
      },
    })
  }
  return types
}

/** The data lists a parent before its subtasks, as the database needs. */
async function seedTasks(c: SeedContext, o: SeedOrganisation, types: Record<string, TypeIds>) {
  const { db, ids } = c
  let rank: string | null = null
  for (const t of o.tasks) {
    const type = types[`${t.project}:${t.type}`]
    if (!type) throw new Error(`The demo seed's task ${t.key} has a type ${t.type} that its project does not have.`)
    const placed = type.columns[t.column ?? 'Backlog']
    if (!placed) throw new Error(`The demo seed's task ${t.key} is in a column ${t.column} that its type does not have.`)
    rank = rankBetween(rank, null)
    const milestone = t.milestone ? { milestoneId: t.milestone } : {}
    await db.task.create({
      data: {
        id: t.id, projectId: idFor(ids.projects, t.project, 'project'), number: t.number, title: t.title, description: t.description,
        typeId: type.id, columnId: placed.id, state: placed.state as 'TODO', rank,
        assignedAgentId: t.agent ? (t.agent === 'kernel' ? c.kernelId : idFor(ids.agents, t.agent, 'agent')) : null,
        priority: t.priority, onBehalfOfUserId: idFor(ids.people, t.person, 'person'),
        doneAt: t.doneAt !== undefined ? c.at(t.doneAt) : null,
        createdAt: c.at(t.createdAt),
        ...(t.parent ? { parentId: idFor(ids.tasks, t.parent, 'task') } : {}),
        ...(t.planStart !== undefined ? { planStart: c.at(t.planStart) } : {}),
        ...(t.planFinish !== undefined ? { planFinish: c.at(t.planFinish) } : {}),
        ...milestone,
        ...(t.labels ? { labels: t.labels } : {}),
        ...(t.runState ? { runState: t.runState } : {}),
        ...(t.runStateReason ? { runStateReason: t.runStateReason } : {}),
        ...(t.runStartedBy ? { runStartedBy: t.runStartedBy } : {}),
        ...(t.scheduleAt !== undefined ? { runState: 'RUN_NONE' as const, scheduleAt: c.at(t.scheduleAt), scheduleNextDueAt: c.at(t.scheduleAt) } : {}),
      },
    })
  }
}

/** The boards people saved, each of one task's subtasks, and which boards they opened: what their Boards panel lists. */
async function seedBoards(c: SeedContext, o: SeedOrganisation) {
  const { db, ids } = c
  await db.board.createMany({
    data: o.boards.map(b => ({
      id: b.id, name: b.name, projectId: idFor(ids.projects, b.project, 'project'), view: 'STATE' as const,
      filter: { parentId: idFor(ids.tasks, b.parent, 'task') }, createdAt: c.at(b.createdAt),
    })),
  })
  const itemOf = (board: string) => {
    const [project, builtIn] = board.split(':')
    return builtIn ? builtInBoardId(idFor(ids.projects, project!, 'project'), builtIn) : board
  }
  await db.recentOpen.createMany({
    data: o.boardOpens.flatMap(p => p.boards.map((board, i) => ({
      userId: idFor(ids.people, p.person, 'person'), kind: 'BOARD' as const, itemId: itemOf(board), openedAt: c.at(p.newest - i * p.every),
    }))),
  })
}

async function seedTaskExtras(c: SeedContext, o: SeedOrganisation) {
  const { db, ids } = c
  if (o.comments.length) {
    await db.taskComment.createMany({
      data: o.comments.map(m => ({
        taskId: idFor(ids.tasks, m.task, 'task'), content: m.content, createdAt: c.at(m.at),
        ...('person' in m.by
          ? { authorType: 'USER' as const, userId: idFor(ids.people, m.by.person, 'person'), open: true }
          : { authorType: 'AGENT' as const, agentId: idFor(ids.agents, m.by.agent, 'agent') }),
      })),
    })
  }
  // The sample's task attachments are not seeded: a task's files are its folder on the site (adr-0204).
  for (const r of o.routines) {
    const common = { onBehalfOfUserId: idFor(ids.people, r.person, 'person'), agentId: idFor(ids.agents, r.agent, 'agent') }
    await db.routine.create({
      data: {
        id: r.id, projectId: idFor(ids.projects, r.project, 'project'), title: r.title, instructions: r.instructions, agentId: common.agentId,
        cron: r.cron, timezone: o.org.timeZone, enabled: true, nextDueAt: c.at(r.nextDueAt), onBehalfOfUserId: common.onBehalfOfUserId,
        createdByUserId: common.onBehalfOfUserId,
      },
    })
    for (const run of r.runs) {
      await db.routineRun.create({
        data: { id: run.id, routineId: r.id, number: run.number, dueAt: c.at(run.dueAt), onBehalfOfUserId: common.onBehalfOfUserId, state: 'FINISHED', startedAt: c.at(run.startedAt), endedAt: c.at(run.endedAt) },
      })
    }
  }
}
