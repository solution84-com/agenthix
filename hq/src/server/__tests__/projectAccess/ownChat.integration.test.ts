/**
 * An agent plans for a Viewer or a Planner in a conversation only they are in (access.md A13; adr-0206). What it read
 * of the project's tasks alone is marked as theirs, `tasks:<id>`, besides the asker's own space; what came from the
 * work stays `project:<id>`. The tools, their marks, the records and the reading rule are real.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'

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
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import type { TurnCapability } from '../../../conversations/contract'
import { toolsForPart } from '../../../conversations/coordinator/partTools'
import { partFilterOf } from '../../../conversations/members/parts'
import { maySeeRecord, viewerFilter, visibleSql } from '../../../conversations/members/reading'
import { conversationRecordErasure } from '../../../conversations/placeErasure'
import { appendMessage } from '../../../conversations/store/messages'
import { toolAdapter } from '../../../conversations/tools/toolAdapter'
import { createTaskCall } from '../../../conversations/work/tasks/createTaskTool'
import { openBoardTool } from '../../../conversations/work/tasks/openBoardTool'
import { setProjectMemberRole } from '../../../projects/memberActions'
import { turnOf } from './callers'
import { freshWorld, SECRET, type ProjectWorld } from './world'

let w: ProjectWorld
const id = (who: 'viewer' | 'planner' | 'outsider' | 'admin') => w.people[who].id
const tasks = () => `tasks:${w.project.id}`
const work = () => `project:${w.project.id}`
beforeEach(async () => { w = await freshWorld() })

/** The call as a turn in the conversation's main part makes it. */
async function ask(turn: TurnCapability, name: string, input: object) {
  const tools = toolsForPart(toolAdapter, await partFilterOf(turn.conversationId))
  return tools.call(turn, { id: `${name}-call`, name, input } as never, { waitLimitMs: 20_000, signal: new AbortController().signal } as never)
}

/** The reply written from what the call gave, as a turn marks it (coordinator/turn.ts). */
async function reply(turn: TurnCapability, sourcePlaces: readonly string[] | undefined, text = 'Here they are') {
  const { message } = await appendMessage({
    conversationId: turn.conversationId, role: 'AGENT', kind: 'TEXT', agentId: turn.agentId, turnId: turn.turnId, body: { text }, alsoFrom: [...sourcePlaces ?? []], onlyFrom: true,
  })
  return prisma.conversationMessage.findUniqueOrThrow({ where: { id: message.id } })
}

const join = (turn: TurnCapability, personId: string) =>
  prisma.conversationMember.create({ data: { conversationId: turn.conversationId, personId, role: 'MEMBER', addedById: turn.actingUserId! } })

/** Every way a reading of one record is decided: the rule, the filter over many, and the condition in SQL. */
async function reads(record: { id: string; conversationId: string; sourcePlaces: string[]; channelId: string | null }, userId: string): Promise<boolean> {
  const filter = await viewerFilter(record.conversationId, userId)
  const inSql = await prisma.$queryRaw<unknown[]>`SELECT m.id FROM "ConversationMessage" m WHERE m.id = ${record.id} ${await visibleSql('m', userId)}`
  const answers = [await maySeeRecord(record.conversationId, record, userId), filter.sees(record), inSql.length === 1]
  expect(new Set(answers).size, JSON.stringify(answers)).toBe(1)
  return answers[0]!
}

describe('in a chat of their own @A13 @SC-2394', () => {
  it("a Planner plans, and reads the reply, which is marked as drawn from the project's tasks and nothing of its work", async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    const listed = await ask(turn, 'list_tasks', { projectId: w.project.id })
    expect(listed).toMatchObject({ status: 'done', sourcePlaces: [`person:${id('planner')}`, tasks()] })
    expect(JSON.stringify(listed)).not.toContain(SECRET)

    const updated = await ask(turn, 'update_task', { taskId: w.idle.id, title: 'Planned by asking' })
    expect(updated.status).toBe('done')
    expect(await prisma.task.findUniqueOrThrow({ where: { id: w.idle.id } })).toMatchObject({ title: 'Planned by asking', rewordedById: id('planner') })

    const said = await reply(turn, 'sourcePlaces' in listed ? listed.sourcePlaces : [])
    expect(await reads(said, id('planner'))).toBe(true)
    // The line and the card of the change are theirs to read too, and nothing was put where they can't see it.
    const lines = await prisma.conversationMessage.findMany({ where: { conversationId: turn.conversationId } })
    expect(lines.map(l => l.kind).sort()).toEqual(['ACTION', 'TASK', 'TEXT'])
    for (const line of lines) {
      expect(line.sourcePlaces).not.toContain(work())
      expect(await reads(line, id('planner')), line.kind).toBe(true)
    }
    expect(await prisma.conversationChannel.count({ where: { conversationId: turn.conversationId } })).toBe(0)
  })

  it('a Planner adds a task for later, with no model of the conversation\'s on it, and starts nothing', async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    await prisma.conversation.update({ where: { id: turn.conversationId }, data: { talkingModel: 'world-model', talkingProviderId: 'world-provider' } })
    const before = await prisma.task.count()
    const made = await createTaskCall(turn, { projectId: 'WORLD', title: 'By asking', description: '', when: 'later' })
    expect(made).toMatchObject({ status: 'done' })
    expect(await prisma.task.findFirstOrThrow({ where: { title: 'By asking' } })).toMatchObject({
      modelChoice: null, assignedAgentId: null, onBehalfOfUserId: id('planner'), rewordedById: id('planner'), runState: 'RUN_NONE',
    })
    const refused = async (more: object) => {
      const answer = await ask(turn, 'create_task', { projectId: 'WORLD', title: 'Never', description: '', when: 'later', ...more })
      expect(answer, JSON.stringify(more)).toMatchObject({ status: 'refused' })
      return (answer as { reason: string }).reason
    }
    expect(await refused({ model: 'world-provider/world-model' })).toMatch(/Changing its model needs the Member or Admin role/)
    expect(await refused({ assignedAgentId: w.agent.id })).toMatch(/Changing its agent/)
    expect(await refused({ when: 'now' })).toMatch(/Create it with "when" as "later"/)
    expect(await refused({ when: '2030-01-01T09:00:00Z' })).toMatch(/Create it with "when" as "later"/)
    expect((await ask(turn, 'run_task', { taskId: 'WORLD-4' })).status).toBe('refused')
    expect(await prisma.task.count()).toBe(before + 1)
  })

  it('a Viewer lists the tasks and their projects, and changes nothing', async () => {
    const turn = await turnOf([id('viewer')], id('viewer'), w)
    expect(await ask(turn, 'list_tasks', { projectId: w.project.id })).toMatchObject({ status: 'done', sourcePlaces: [`person:${id('viewer')}`, tasks()] })
    const projects = await ask(turn, 'list_projects', {})
    expect(projects).toMatchObject({ status: 'done', sourcePlaces: [`person:${id('viewer')}`, tasks()] })
    expect(JSON.stringify(projects)).toContain('WORLD')
    const before = JSON.stringify([await prisma.task.findMany({ orderBy: { number: 'asc' } }), await prisma.taskComment.count()])
    for (const [name, input] of [['update_task', { taskId: 'WORLD-4', title: 'x' }], ['archive_task', { taskId: 'WORLD-4' }], ['create_task', { projectId: 'WORLD', title: 'x', description: '', when: 'later' }]] as const) {
      expect((await ask(turn, name, input)).status, name).toBe('refused')
    }
    expect(JSON.stringify([await prisma.task.findMany({ orderBy: { number: 'asc' } }), await prisma.taskComment.count()])).toBe(before)
  })

  it('someone with no part in the project is refused as they were, and not sent to a chat of their own', async () => {
    const turn = await turnOf([id('outsider')], id('outsider'), w)
    expect(await ask(turn, 'list_tasks', { projectId: w.project.id })).toMatchObject({ status: 'refused', reason: expect.not.stringContaining('a chat of their own') })
  })

  it('a board shown there is a card they can see, in a conversation homed in the project too', async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    await prisma.conversation.update({ where: { id: turn.conversationId }, data: { home: 'PROJECT', projectId: w.project.id } })
    expect(await openBoardTool.run(turn, { projectId: w.project.id, kind: 'STATE' }, { signal: new AbortController().signal } as never)).toMatchObject({ status: 'done' })
    const card = await prisma.conversationMessage.findFirstOrThrow({ where: { conversationId: turn.conversationId, kind: 'ACTION' } })
    expect(card).toMatchObject({ channelId: null, sourcePlaces: [`person:${id('planner')}`, tasks()] })
    expect(await reads(card, id('planner'))).toBe(true)
  })
})

describe('where others are in the conversation', () => {
  it.each(['viewer', 'planner'] as const)("a %s is refused, and told where it can be done", async (who) => {
    for (const other of ['admin', 'outsider', who === 'viewer' ? 'planner' : 'viewer'] as const) {
      const turn = await turnOf([id(other), id(who)], id(who), w)
      for (const [name, input] of [['list_tasks', { projectId: w.project.id }], ['get_task_details', { taskId: 'WORLD-4' }]] as const) {
        expect(await ask(turn, name, input), `${name} with ${other}`).toMatchObject({ status: 'refused', reason: expect.stringContaining('They can ask in a chat of their own.') })
      }
    }
  })
})

describe('who reads it afterwards', () => {
  it('someone added later, only if they hold every mark', async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    const [own, shared] = [await reply(turn, [`person:${id('planner')}`, tasks()]), await reply(turn, [tasks()])]
    for (const who of ['viewer', 'outsider', 'admin'] as const) await join(turn, id(who))
    for (const who of ['viewer', 'outsider', 'admin'] as const) expect(await reads(own, id(who)), who).toBe(false)
    expect([await reads(shared, id('viewer')), await reads(shared, id('admin')), await reads(shared, id('outsider'))]).toEqual([true, true, false])
    // One written once they are in it opens no part of its own, and is hidden from who can't see the tasks.
    const later = await reply(turn, [tasks()])
    expect(later.channelId).toBeNull()
    expect(await reads(later, id('outsider'))).toBe(false)
    expect(await prisma.conversationChannel.count({ where: { conversationId: turn.conversationId } })).toBe(0)
  })

  it('not the Planner once the role is gone, and again if it is given back', async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    const said = await reply(turn, [`person:${id('planner')}`, tasks()])
    await prisma.projectMember.deleteMany({ where: { projectId: w.project.id, userId: id('planner') } })
    expect(await reads(said, id('planner'))).toBe(false)
    expect(await ask(turn, 'list_tasks', { projectId: w.project.id })).toMatchObject({ status: 'refused' })
    await prisma.projectMember.create({ data: { projectId: w.project.id, userId: id('planner'), role: 'VIEWER' } })
    expect(await reads(said, id('planner'))).toBe(true)
  })

  it('nobody, where a mark is not one hq knows', async () => {
    const turn = await turnOf([id('admin')], id('admin'), w)
    const said = await reply(turn, [work(), 'later:x'])
    expect(said.sourcePlaces).toEqual(['later:x', work()])
    expect(await reads(said, id('admin'))).toBe(false)
  })

  it("a Member's reply from the work is marked and read as before, and not by them once they only plan", async () => {
    const turn = await turnOf([w.member.id], w.member.id, w)
    const listed = await ask(turn, 'list_tasks', { projectId: w.project.id })
    expect(listed).toMatchObject({ status: 'done', sourcePlaces: [`person:${w.member.id}`, work()] })
    const [own, fromWork] = [await reply(turn, 'sourcePlaces' in listed ? listed.sourcePlaces : []), await reply(turn, [work()])]
    expect([await reads(own, w.member.id), await reads(fromWork, w.member.id)]).toEqual([true, true])
    expect([await reads(fromWork, id('planner')), await reads(fromWork, id('viewer'))]).toEqual([false, false])
    await setProjectMemberRole({ projectId: w.project.id, userId: w.member.id, role: 'PLANNER' }, { user: w.people.admin } as never)
    expect([await reads(own, w.member.id), await reads(fromWork, w.member.id)]).toEqual([false, false])
  })

  it('it is erased with its project', async () => {
    const turn = await turnOf([id('planner')], id('planner'), w)
    const said = await reply(turn, [tasks()])
    await prisma.$transaction(await conversationRecordErasure(prisma, [{ type: 'project', id: w.project.id }]))
    expect(await prisma.conversationMessage.findUnique({ where: { id: said.id } })).toBeNull()
  })
})
