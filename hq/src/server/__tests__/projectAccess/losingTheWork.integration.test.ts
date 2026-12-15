/**
 * AS4, AS11, AS15 and A9: the moment a Member's role falls to Planner or Viewer, however it fell, they lose what
 * someone removed loses (a live preview's ticket, a file's address, the rooms that carry the work, the conversations
 * only they are in, their home on the site), and keep the tasks. Someone a narrower choice no longer reaches loses the
 * tasks' rooms at once. A notification's text goes with the role.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../../storage/workspaceStore')
  const { workspaceRow } = await import('./world')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => workspaceRow(id)) }
})
vi.mock('../../../features/switches', async () => {
  const actual = await vi.importActual<object>('../../../features/switches')
  return { ...actual, isOrgFeatureOn: async () => true }
})
vi.mock('../../../relays/relayTokens', async () => {
  const actual = await vi.importActual<object>('../../../relays/relayTokens')
  let n = 0
  return { ...actual, signAppTicket: async () => ({ token: 't', expiresAt: Date.now() + 900_000, jti: `world-ticket-${++n}`, enterBy: 0 }) }
})

import type { Prisma } from '@prisma/client'
import { MEMBERSHIP_METHODS } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createUserWithRole, joinSpaceAs, createTeamSpace } from '../../../test/factories'
import { appTickets } from '../../../relays'
import { openFileAction } from '../../../files/operations'
import { sealJson } from '../../../conversations/sealing'
import { getHomeSignals } from '../../../home/homeSignals'
import { getNotifications } from '../../../notifications/queries'
import { createTeam, updateTeam } from '../../../org/teams/teamActions'
import { addTeamToProject, removeTeamFromProject, setProjectTeamRole } from '../../../org/teams/projectTeamActions'
import { addProjectMember, leaveProject, removeProjectMember, setProjectAccessLevel, setProjectMemberRole } from '../../../projects/memberActions'
import { createTaskComment } from '../../../projects/taskStateService'
import { moveProject } from '../../../projects/moveProject'
import { removeSpaceMember } from '../../../spaces/spacePeople'
import type { RoomSocket } from '../../roomAccess'
import { freshWorld, SECRET, type ProjectWorld } from './world'

const as = (user: { id: string }) => ({ user }) as never
const WAIT = { kind: 'wait' } as const

afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

/** The person's open screen, in every room of the project's one task, board, conversation, session and workspace. */
function screenOf(w: ProjectWorld, userId: string, conversationId: string): RoomSocket {
  const rooms = new Set(['own-socket', `person:${userId}`, `plan:${w.task.id}`, `board:${w.board.id}`, `board:${w.project.id}`,
    `task:${w.task.id}`, `session:${w.session.id}`, `workspace:${w.workspaceId}`, `conversation:${conversationId}`])
  const socket: RoomSocket = { id: 'own-socket', data: { user: { id: userId } }, rooms, leave: room => rooms.delete(room), disconnect: () => undefined }
  ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { fetchSockets: async () => [socket], to: () => ({ emit: () => undefined }) }
  return socket
}

/** A member at work: a conversation of their own there, a live app open, an open task, and every room. */
async function atWork(w: ProjectWorld, userId: string) {
  const conversation = await prisma.conversation.create({ data: {
    home: 'PROJECT', projectId: w.project.id, openedById: userId, agentId: w.agent.id, members: { create: { personId: userId, role: 'ADMIN', addedById: userId } },
  } as Prisma.ConversationUncheckedCreateInput })
  await prisma.task.update({ where: { id: w.idle.id }, data: { onBehalfOfUserId: userId, assignedAgentId: w.agent.id } })
  // One nobody gave an agent: there is nothing of it to hold.
  await prisma.task.update({ where: { id: w.other.id }, data: { onBehalfOfUserId: userId, assignedAgentId: null, runState: 'RUN_NONE', runStateReason: null, scheduleNextDueAt: null } })
  // The site that holds the project, where their home is.
  await prisma.project.update({ where: { id: w.project.id }, data: { executionSiteId: w.site.id } })
  await prisma.livePreview.update({ where: { id: w.livePreview.id }, data: { state: 'RUNNING' } })
  const ticket = await appTickets.issue({
    site: w.site.siteId, relay: 'relay-1', person: userId, livePreviewId: w.livePreview.id, workspaceId: w.workspaceId,
    appId: 'abcdefghijklmnopqrstuvwxyz', entry: 'frame', cookie: 'frame', siteTicket: 'site-ticket',
  })
  const screen = screenOf(w, userId, conversation.id)
  const ask = { ticketId: ticket.jti, person: userId, appId: 'abcdefghijklmnopqrstuvwxyz', livePreviewId: w.livePreview.id }
  expect(await appTickets.stands('relay-1', ask)).toBe(true)
  return { conversation, screen, ask }
}

const openNotes = (w: ProjectWorld, userId: string) =>
  openFileAction({ file: { space: 'place', loc: { ownerType: 'project', ownerId: w.project.id }, path: 'notes.md' }, purpose: 'view' } as never, as({ id: userId }))
    .then(answer => JSON.stringify(answer), (err: { statusCode?: number; message: string }) => `${err.statusCode}: ${err.message}`)

type Setting = { w: ProjectWorld; person: { id: string } }

/** A member in their own right. */
async function direct(): Promise<Setting> {
  const w = await freshWorld()
  return { w, person: w.member }
}

/** A member through a team, who may have another role besides. */
async function throughTeam(own: 'PLANNER' | 'VIEWER' | null): Promise<Setting & { teamId: string; orgAdmin: { id: string } }> {
  const w = await freshWorld()
  const person = await createUserWithRole('MEMBER', { displayName: 'Mia' })
  // Sees the project, so may change the people of a team in it.
  const orgAdmin = await createUserWithRole('ADMIN')
  await addProjectMember({ projectId: w.project.id, userId: orgAdmin.id, role: 'VIEWER' }, as(w.people.admin))
  const team = await createTeam({ name: 'Orchard', userIds: [person.id], agentIds: [] }, as(orgAdmin))
  if (own) await addProjectMember({ projectId: w.project.id, userId: person.id, role: own }, as(w.people.admin))
  await addTeamToProject({ projectId: w.project.id, teamId: team.id, role: 'MEMBER' }, as(w.people.admin))
  return { w, person, teamId: team.id, orgAdmin }
}

type Fall = { name: string; after: 'PLANNER' | 'VIEWER' | null; run: () => Promise<Setting & { fall: () => Promise<unknown> }> }
const FALLS: Fall[] = [
  ...(['PLANNER', 'VIEWER'] as const).map((role): Fall => ({
    name: `an admin makes them a ${role}`, after: role,
    run: async () => {
      const s = await direct()
      return { ...s, fall: () => setProjectMemberRole({ projectId: s.w.project.id, userId: s.person.id, role }, as(s.w.people.admin)) }
    },
  })),
  ...(['PLANNER', 'VIEWER'] as const).map((role): Fall => ({
    name: `their team is made a ${role}`, after: role,
    run: async () => {
      const s = await throughTeam(null)
      return { ...s, fall: () => setProjectTeamRole({ projectId: s.w.project.id, teamId: s.teamId, role }, as(s.w.people.admin)) }
    },
  })),
  { name: 'they are taken out of the team, and are a Planner themselves', after: 'PLANNER', run: async () => {
    const s = await throughTeam('PLANNER')
    return { ...s, fall: () => updateTeam({ id: s.teamId, userIds: [] } as never, as(s.orgAdmin)) }
  } },
  { name: 'the team is taken out of the project, and they are a Viewer themselves', after: 'VIEWER', run: async () => {
    const s = await throughTeam('VIEWER')
    return { ...s, fall: () => removeTeamFromProject({ projectId: s.w.project.id, teamId: s.teamId, openTasks: WAIT, agentOpenTasksTo: null }, as(s.w.people.admin)) }
  } },
  ...(['removed', 'leaves'] as const).map((how): Fall => ({
    name: `a Member who is ${how === 'removed' ? 'removed' : 'leaving'} stays a Viewer through a team`, after: 'VIEWER',
    run: async () => {
      const s = await direct()
      const orgAdmin = await createUserWithRole('ADMIN')
      const team = await createTeam({ name: 'Orchard', userIds: [s.person.id], agentIds: [] }, as(orgAdmin))
      await addTeamToProject({ projectId: s.w.project.id, teamId: team.id, role: 'VIEWER' }, as(s.w.people.admin))
      return { ...s, fall: () => (how === 'removed'
        ? removeProjectMember({ projectId: s.w.project.id, userId: s.person.id, openTasks: WAIT }, as(s.w.people.admin))
        : leaveProject({ projectId: s.w.project.id }, as(s.person))) }
    },
  })),
  // What the others are held to: today's removal.
  { name: 'they are removed', after: null, run: async () => {
    const s = await direct()
    return { ...s, fall: () => removeProjectMember({ projectId: s.w.project.id, userId: s.person.id, openTasks: WAIT }, as(s.w.people.admin)) }
  } },
]

describe('someone who no longer works in a project loses its work at once @AS4 @AS11 @SC-2391', () => {
  it.each(FALLS.map(f => [f.name, f] as const))('%s', async (_name, { after, run }) => {
    const { w, person, fall } = await run()
    const { conversation, screen, ask } = await atWork(w, person.id)
    const before = await openNotes(w, person.id)

    await fall()

    expect((await prisma.projectMember.findFirst({ where: { projectId: w.project.id, userId: person.id } }))?.role ?? null).toBe(after)
    expect(await appTickets.stands('relay-1', ask)).toBe(false)
    const kept = ['own-socket', `person:${person.id}`, `conversation:${conversation.id}`]
    const tasks = after === null ? [] : [`plan:${w.task.id}`, `board:${w.board.id}`, `board:${w.project.id}`]
    await vi.waitFor(() => expect([...screen.rooms].sort()).toEqual([...kept, ...tasks].sort()), { timeout: 10_000, interval: 100 })
    expect(await prisma.conversation.findUnique({ where: { id: conversation.id }, select: { status: true, closedReason: true } }))
      .toEqual({ status: 'CLOSED', closedReason: 'LEFT_PROJECT' })
    const told = await prisma.heldSiteInstruction.findMany({ where: { method: MEMBERSHIP_METHODS.memberLeftProject } })
    expect(told.map(r => r.params)).toContainEqual(expect.objectContaining({ userId: person.id, projectId: w.project.id }))
    expect(await prisma.task.findUnique({ where: { id: w.idle.id }, select: { runState: true } })).toEqual({ runState: 'RUN_BLOCKED' })
    expect(await prisma.task.findUnique({ where: { id: w.other.id }, select: { runState: true, runStateReason: true } })).toEqual({ runState: 'RUN_NONE', runStateReason: null })
    const refused = await openNotes(w, person.id)
    expect(refused).toBe(await openNotes(w, w.people.outsider.id))
    expect(refused).not.toBe(before)
  }, 60_000)

  it('a role that still works keeps everything: an Admin made a Member', async () => {
    const w = await freshWorld()
    await setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'ADMIN' }, as(w.people.admin))
    const { conversation, ask } = await atWork(w, w.member.id)
    await setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'MEMBER' }, as(w.people.admin))
    expect(await appTickets.stands('relay-1', ask)).toBe(true)
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).status).not.toBe('CLOSED')
    expect(await prisma.heldSiteInstruction.count()).toBe(0)
  })

  it('a conversation others are in stays open, as when someone is removed', async () => {
    const w = await freshWorld()
    const { conversation } = await atWork(w, w.member.id)
    await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: w.people.admin.id, role: 'MEMBER', addedById: w.member.id } })
    await setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'PLANNER' }, as(w.people.admin))
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).status).not.toBe('CLOSED')
  })
})

describe('whom its tasks are no longer open to @AS15 @SC-2404', () => {
  const narrowings: Array<[string, (w: ProjectWorld) => Promise<unknown>]> = [
    ['made narrower', w => setProjectAccessLevel({ projectId: w.project.id, accessLevel: 'PRIVATE' }, as(w.people.admin))],
    ['moved to another space', async w => {
      const orgAdmin = await createUserWithRole('ADMIN')
      const to = await createTeamSpace({ key: 'another-space' })
      return moveProject({ projectId: w.project.id, toSpaceId: to.id, spaceId: to.id } as never, as(orgAdmin))
    }],
    ['they are taken out of its space', async w => {
      const spaceAdmin = await createUserWithRole('MEMBER')
      await joinSpaceAs(w.space.id, spaceAdmin.id, 'ADMIN')
      return removeSpaceMember({ spaceId: w.space.id, userId: w.people.outsider.id }, as(spaceAdmin))
    }],
  ]
  it.each(narrowings)('leaves its rooms at once: %s', async (_name, narrow) => {
    const w = await freshWorld()
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
    const screen = screenOf(w, w.people.outsider.id, w.conversation.id)
    for (const room of [`task:${w.task.id}`, `session:${w.session.id}`, `workspace:${w.workspaceId}`, `conversation:${w.conversation.id}`]) screen.rooms.delete(room)
    await narrow(w)
    await vi.waitFor(() => expect([...screen.rooms].sort()).toEqual(['own-socket', `person:${w.people.outsider.id}`]), { timeout: 10_000, interval: 100 })
  }, 60_000)
})

describe("a comment's live event @A8 @SC-2390", () => {
  async function roomsOf(w: ProjectWorld, comment: Partial<Parameters<typeof createTaskComment>[0]>) {
    const sent: Array<{ room: string; data: { runId: string | null; content: string } }> = []
    ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { to: (room: string) => ({ emit: (_e: string, data: never) => sent.push({ room, data }) }) }
    await createTaskComment({ taskId: w.task.id, authorType: 'USER', userId: w.member.id, content: 'Ready?', runId: 'world-run', ...comment })
    return sent
  }

  it('goes to everyone who sees the tasks when it is open, without its run, and otherwise to the work alone', async () => {
    const w = await freshWorld()
    const plan = `plan:${w.task.id}`, work = `task:${w.task.id}`
    expect(await roomsOf(w, { open: true })).toMatchObject([{ room: plan, data: { runId: null } }])
    expect(await roomsOf(w, { open: true, parentId: w.openComment.id })).toMatchObject([{ room: plan }])
    expect(await roomsOf(w, {})).toMatchObject([{ room: work, data: { runId: 'world-run' } }])
    expect((await roomsOf(w, { open: true, parentId: w.taskComment.id })).map(s => s.room)).toEqual([work])
  })
})

describe("a notification's text goes with the role @A9 @SC-2392", () => {
  it("of a conversation is its people's, who need not be in the project it is homed in", async () => {
    const w = await freshWorld()
    const guest = w.people.outsider
    await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: guest.id, role: 'MEMBER', addedById: w.people.admin.id } })
    const card = (seq: number, sourcePlaces: string[]) => prisma.conversationMessage.create({ data: {
      conversationId: w.conversation.id, seq, role: 'PLATFORM', kind: 'NOTICE', body: sealJson({ text: 'Done' }), sourcePlaces,
    } as never })
    const [theirs, projects] = [await card(901, [`person:${guest.id}`]), await card(902, [`project:${w.project.id}`])]
    for (const c of [theirs, projects]) {
      await prisma.notification.create({ data: {
        userId: guest.id, type: 'conversation_result', title: 'Kernel', body: `From ${c.seq}`, actionUrl: `/projects/WORLD?c=${w.conversation.id}`, conversationId: w.conversation.id, subjectKey: `card:${c.id}`,
      } })
    }
    const list = async () => (await getNotifications(undefined as never, as(guest))).map(n => n.body)
    expect(await list()).toEqual(['From 901'])
    // Taken out of the conversation, none of it.
    await prisma.conversationMember.deleteMany({ where: { conversationId: w.conversation.id, personId: guest.id } })
    expect(await list()).toEqual([])
  })

  it('is neither listed nor counted once they can no longer read what it names, and is there again if they can', async () => {
    const w = await freshWorld()
    const me = w.member
    const card = await prisma.conversationMessage.create({ data: {
      conversationId: w.conversation.id, seq: 900, role: 'PLATFORM', kind: 'NOTICE', body: sealJson({ text: SECRET }), sourcePlaces: [`project:${w.project.id}`],
    } as never })
    await prisma.conversationMember.createMany({ data: [{ conversationId: w.conversation.id, personId: me.id, role: 'MEMBER', addedById: w.people.admin.id }], skipDuplicates: true })
    await prisma.task.update({ where: { id: w.task.id }, data: { runState: 'RUN_BLOCKED' } })
    const note = (type: string, rest: object) => prisma.notification.create({ data: { userId: me.id, type, title: `${type}: ${SECRET}`, body: SECRET, ...rest } })
    await note('task_waiting', { actionUrl: '/tasks/WORLD-1' })
    await note('routine_failing', { actionUrl: `/routines/${w.routine.id}`, subjectKey: w.routine.id })
    await note('workflow_secret_printed', { actionUrl: '/projects/WORLD/secrets' })
    await note('live_preview', { actionUrl: `/workspaces/${w.workspaceId}/view?branch=work&section=preview` })
    await note('conversation_result', { actionUrl: `/projects/WORLD?c=${w.conversation.id}`, conversationId: w.conversation.id, subjectKey: `card:${card.id}` })
    const plain = await prisma.notification.create({ data: { userId: me.id, type: 'project_taken_over', title: 'An organisation admin took over World', body: 'Now', actionUrl: '/projects/WORLD?tool=members' } })
    const own = await prisma.notification.create({ data: { userId: me.id, type: 'credential_health', title: 'Sign in again', body: 'Now', actionUrl: '/settings' } })
    const list = () => getNotifications(undefined as never, as(me))
    const needing = async () => (await getHomeSignals({ until: new Date(Date.now() + 1000).toISOString() } as never, as(me))).notificationsNeedingYou
    expect(await list()).toHaveLength(7)
    expect(await needing()).toBe(3)

    for (const role of ['PLANNER', 'VIEWER'] as const) {
      await setProjectMemberRole({ projectId: w.project.id, userId: me.id, role }, as(w.people.admin))
      const left = await list()
      expect(left.map(n => n.id).sort()).toEqual([plain.id, own.id].sort())
      expect(JSON.stringify(left)).not.toContain(SECRET)
      expect(await needing()).toBe(1)
    }
    await setProjectMemberRole({ projectId: w.project.id, userId: me.id, role: 'MEMBER' }, as(w.people.admin))
    expect(await list()).toHaveLength(7)
    await removeProjectMember({ projectId: w.project.id, userId: me.id, openTasks: WAIT }, as(w.people.admin))
    expect((await list()).map(n => n.id)).toEqual([own.id])
  })
})
