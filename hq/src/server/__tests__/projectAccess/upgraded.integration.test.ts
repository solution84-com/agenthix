/**
 * After the upgrade (AS10). The upgrade changes no one's row: whoever was a Viewer still has one, and it gives the tasks
 * alone. Here are such a person, a Member and an Admin, each as their row was, over a project with a file, a run that
 * ended with a result, and conversations with and without them.
 */
import { expect, it, vi } from 'vitest'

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
import { viewerFilter } from '../../../conversations/members/reading'
import { getTaskComments } from '../../../projects/queries'
import { callAs } from './compare'
import { everyOperation } from './everyOperation'
import { freshWorld, PLAN, SECRET, type ProjectWorld, type Who } from './world'

const call = async (w: ProjectWorld, name: string, who: Who, more = {}) => {
  const answer = await callAs(everyOperation().find(o => o.name === name)!, w, who, more)
  return 'answered' in answer ? answer.answered : answer.refused
}

it("someone who was a Viewer reads no file, run, result or conversation of it, and still its tasks; a Member and an Admin read what they did @AS10 @SC-2403", async () => {
  const w = await freshWorld()
  const member = { ...w, people: { ...w.people, admin: w.member } } as ProjectWorld
  const work: Array<[string, object]> = [
    ['openFile', {}], ['getFileFacts', {}], ['getTaskRuns', {}], ['getRunPage', {}], ['getTaskSession', {}], ['getKnowledgePage', {}], ['getConversation', {}],
  ]
  for (const [name, more] of work) {
    const refused = await call(w, name, 'outsider', more)
    expect((await call(w, name, 'viewer', more)).split(' ')[0], name).toBe(refused.split(' ')[0])
    expect(await call(w, name, 'viewer', more), name).not.toContain(SECRET)
    // A conversation is its own people's, and the Member was never in this one.
    for (const world of name === 'getConversation' ? [w] : [w, member]) expect(await call(world, name, 'admin', more), name).not.toBe(refused)
  }
  expect(await call(w, 'getTaskRuns', 'admin')).toContain(SECRET)
  expect(await call(w, 'getTaskByKey', 'viewer')).toContain(PLAN)

  const comments = async (userId: string) => (await getTaskComments({ taskId: w.task.id }, { user: { id: userId }, entities: { TaskComment: prisma.taskComment } } as never)).map(c => c.content)
  expect((await comments(w.people.viewer.id)).join()).not.toContain(SECRET)
  expect((await comments(w.member.id)).join()).toContain(SECRET)
})

it('in a conversation they were added to by name, what people wrote shows, and nothing drawn from the project @AS10 @SC-2403', async () => {
  const w = await freshWorld()
  await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: w.people.viewer.id, role: 'MEMBER', addedById: w.people.admin.id } })
  const [viewer, admin] = [await viewerFilter(w.conversation.id, w.people.viewer.id), await viewerFilter(w.conversation.id, w.people.admin.id)]
  const [words, drawn] = [{ sourcePlaces: [], channelId: null }, { sourcePlaces: [`project:${w.project.id}`], channelId: null }]
  expect([viewer.sees(words), viewer.sees(drawn)]).toEqual([true, false])
  await prisma.conversationMessage.create({ data: { conversationId: w.conversation.id, seq: 700, role: 'AGENT', kind: 'TEXT', body: 'x', sourcePlaces: drawn.sourcePlaces } as never })
  expect((await viewerFilter(w.conversation.id, w.people.viewer.id)).sees(drawn)).toBe(false)
  expect((await viewerFilter(w.conversation.id, w.people.admin.id)).sees(drawn)).toBe(true)
  expect(admin.sees(words)).toBe(true)
})
