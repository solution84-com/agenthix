/**
 * What an agent says on a task, and what it doesn't (tasks.md T18 to T20, adr-0234): a run writes no comment and states a
 * result, which whoever sees the work reads with the task; in a conversation an agent comments for the person it answers,
 * with their rights.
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
import { turnCaller } from '../../controlplane/__tests__/turnFixtures'
import { toolsForPart } from '../../../conversations/coordinator/partTools'
import { partFilterOf } from '../../../conversations/members/parts'
import { toolAdapter } from '../../../conversations/tools/toolAdapter'
import { getTaskComments } from '../../../projects/queries'
import { callOperation } from '../../controlplane/operations'
import { noTask } from '../../controlplane/taskKey'
import type { CallerContext } from '../../controlplane/types'
import { callerOf, turnOf, WAYS } from './callers'
import { freshWorld, SECRET, type ProjectWorld } from './world'

type Details = { result: string | null; comments: Array<{ author: string; text: string }> }
let w: ProjectWorld
const details = async (ctx: CallerContext, taskId = 'WORLD-1') => await callOperation('get_task_details', ctx, { taskId }) as Details
const comment = (ctx: CallerContext, content = 'From an agent') => callOperation('add_comment', ctx, { taskId: w.task.id, content }) as Promise<{ commentId: string }>
const turnFor = async (personId: string): Promise<CallerContext> => {
  await prisma.conversationMember.createMany({ data: [{ conversationId: w.conversation.id, personId, role: 'MEMBER', addedById: personId }] as never, skipDuplicates: true })
  return turnCaller({ home: 'PROJECT', projectId: w.project.id, conversationId: w.conversation.id, agentId: w.agent.id, actingUserId: personId })
}

beforeEach(async () => { w = await freshWorld() })

describe("a run's result (T19) @SC-2455", () => {
  it('is in get_task_details for who sees the work, in whatever they ask by, and for nobody else', async () => {
    for (const way of WAYS) expect((await details(await callerOf(way, w.member.id, w))).result, way).toBe(SECRET)
    for (const who of [w.people.viewer, w.people.planner]) {
      for (const way of ['connection', 'own space', 'own chat'] as const) expect((await details(await callerOf(way, who.id, w))).result, way).toBeNull()
    }
  })

  it("is the latest run's: nothing while that one has stated none, and nothing for a task that never ran", async () => {
    const asked = await callerOf('in the project', w.member.id, w)
    await prisma.runResult.create({ data: { runId: 'later', siteId: w.site.siteId, sessionId: w.session.id, stated: false, taskId: w.task.id, number: 2 } })
    expect((await details(asked)).result).toBeNull()
    await prisma.runResult.update({ where: { runId: 'later' }, data: { stated: true, result: 'The banner is up' } })
    expect((await details(asked)).result).toBe('The banner is up')
    expect((await details(asked, 'WORLD-4')).result).toBeNull()
  })
})

describe('add_comment in a run (T19) @SC-2455', () => {
  it.each(['own space', 'in the project'] as const)('%s: refused for whoever sees the task, with what to do instead, and not found for anyone else; nothing is written', async (way) => {
    const before = await prisma.taskComment.count()
    // By its id and by its key, as an agent names it.
    for (const taskId of [w.task.id, 'WORLD-1']) {
      const asked = async (who: { id: string }, named = taskId) => callOperation('add_comment', await callerOf(way, who.id, w), { taskId: named, content: 'x' })
      for (const who of [w.people.admin, w.member, w.people.planner, w.people.viewer, w.orgViewer]) {
        await expect(asked(who)).rejects.toMatchObject({
          code: 'forbidden', message: 'State what this run achieved with set_result. A person shares it if others should see it.',
        })
      }
      // For someone who can't see the task there is none, in the words of one that doesn't exist (access.md A3).
      for (const who of [w.people.outsider, w.orgOutsider]) await expect(asked(who)).rejects.toMatchObject({ code: 'not_found', message: noTask(taskId).refusal })
      await expect(asked(w.member, 'WORLD-999')).rejects.toMatchObject({ code: 'not_found', message: noTask('WORLD-999').refusal })
    }
    expect(await prisma.taskComment.count()).toBe(before)
  })
})

describe('an agent told to comment, in a conversation (T20) @SC-2456', () => {
  it("writes for the person it answers: open, both of theirs, and read by a Viewer", async () => {
    const { commentId } = await comment(await turnFor(w.member.id))
    expect(await prisma.taskComment.findUniqueOrThrow({ where: { id: commentId } })).toMatchObject({
      authorType: 'AGENT', agentId: w.agent.id, userId: w.member.id, open: true, runId: null, savedFromConversation: false,
    })
    const read = await getTaskComments({ taskId: w.task.id }, { user: w.people.viewer, entities: { TaskComment: prisma.taskComment } } as never)
    expect(read.find(c => c.id === commentId)).toMatchObject({ agent: { id: w.agent.id }, userName: expect.any(String), content: 'From an agent' })
    // To another agent, whose words they are and who asked for them.
    const said = (await details(await callerOf('in the project', w.member.id, w))).comments.find(c => c.text === 'From an agent')!
    expect(said.author).toMatch(/^@\S+, for .+ \(Member\)$/)
  })

  it("with that person's rights: nobody outside the project, nothing in a closed one, and never a run's request", async () => {
    const before = await prisma.taskComment.count()
    await expect(comment(await turnFor(w.people.outsider.id))).rejects.toMatchObject({ code: 'not_found', message: noTask(w.task.id).refusal })
    await expect(comment(await turnFor(w.member.id), '__MANIFEST_APPROVAL__:{"runId":"x"}')).rejects.toMatchObject({ code: 'invalid' })
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    await expect(comment(await turnFor(w.member.id))).rejects.toMatchObject({ code: 'forbidden', message: expect.stringContaining('project is closed') })
    expect(await prisma.taskComment.count()).toBe(before)
  })

  it.each(['viewer', 'planner'] as const)("for a %s in a chat only they are in, as theirs, and the reply is drawn from the project's tasks alone", async (who) => {
    const { id } = w.people[who]
    const turn = await turnOf([id], id, w)
    const tools = toolsForPart(toolAdapter, await partFilterOf(turn.conversationId))
    const call = () => tools.call(turn, { id: 'call', name: 'add_comment', input: { taskId: 'WORLD-1', content: 'Asked for' } } as never, { waitLimitMs: 20_000, signal: new AbortController().signal } as never)
    expect(await call()).toMatchObject({ status: 'done', sourcePlaces: [`person:${id}`, `tasks:${w.project.id}`] })
    const said = { where: { content: 'Asked for' } }
    expect(await prisma.taskComment.findMany(said)).toMatchObject([{ authorType: 'AGENT', agentId: w.agent.id, userId: id, open: true }])
    // With someone else there it is refused, as planning is, and they are told where it can be done.
    await prisma.conversationMember.create({ data: { conversationId: turn.conversationId, personId: w.member.id, role: 'MEMBER', addedById: id } })
    expect(await call()).toMatchObject({ status: 'refused', reason: expect.stringContaining('They can ask in a chat of their own.') })
    expect(await prisma.taskComment.count(said)).toBe(1)
  })

  it("by a person's own connection it is the person's, as it was", async () => {
    const { commentId } = await comment(await callerOf('connection', w.people.planner.id, w))
    expect(await prisma.taskComment.findUniqueOrThrow({ where: { id: commentId } })).toMatchObject({ authorType: 'USER', agentId: null, userId: w.people.planner.id, open: true })
  })
})
