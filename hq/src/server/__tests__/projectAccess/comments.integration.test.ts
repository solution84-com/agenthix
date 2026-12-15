/**
 * What is done with a task's comments once written (tasks.md T14 to T17): who changes, removes, resolves and names, by what each
 * may read; and that a change is told to those who may read it, and to nobody else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

import { prisma } from '../../../test/db'
import { createUserWithRole, joinProjectAs, joinSpaceAs } from '../../../test/factories'
import { markNotificationsRead } from '../../../notifications/actions'
import { countsOnBell } from '../../../notifications/notificationKinds'
import { getNotifications } from '../../../notifications/queries'
import { addTaskComment } from '../../../projects/actions'
import { getTaskComments } from '../../../projects/queries'
import { createTaskComment } from '../../../projects/taskStateService'
import { editTaskComment, getTaskMentionPeople, removeTaskComment, reopenTaskTopic, resolveTaskTopic } from '../../../projects/taskCommentOperations'
import { freshWorld, SECRET, type ProjectWorld } from './world'

type Person = { id: string }
let w: ProjectWorld
let sent: Array<{ room: string; event: string; data: Record<string, unknown> }>
const as = (user: Person) => ({ user, entities: { TaskComment: prisma.taskComment } }) as never
const refused = async (call: () => unknown): Promise<[number, string]> => {
  try { await call() } catch (e) { const err = e as { statusCode: number; message: string }; return [err.statusCode, err.message] }
  throw new Error('it was not refused')
}
const say = (who: Person, content: string, more: object = {}) => addTaskComment({ taskId: w.task.id, content, ...more }, as(who))
const row = (id: string) => prisma.taskComment.findUnique({ where: { id }, include: { mentions: true } })
const mentionsFor = async (who: Person) => (await getNotifications(undefined, as(who))).filter(n => n.type === 'task_mention')
const changes = () => sent.filter(s => s.event === 'taskCommentChanged').map(s => [s.room, s.data])

beforeEach(async () => {
  w = await freshWorld()
  sent = []
  ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { to: (room: string) => ({ emit: (event: string, data: Record<string, unknown>) => { sent.push({ room, event, data }) } }) }
})
afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

/** Every change of a comment, by its id. */
const EACH = {
  edit: (commentId: string, who: Person) => editTaskComment({ commentId, content: 'Other words' }, as(who)),
  remove: (commentId: string, who: Person) => removeTaskComment({ commentId }, as(who)),
  resolve: (commentId: string, who: Person) => resolveTaskTopic({ commentId }, as(who)),
  reopen: (commentId: string, who: Person) => reopenTaskTopic({ commentId }, as(who)),
}

describe('one they may not read is as one that is not there @SC-2454 @SC-2387', () => {
  it.each(Object.keys(EACH) as (keyof typeof EACH)[])('%s: in the same words, to a Viewer, a Planner and someone outside', async (what) => {
    const missing = await refused(() => EACH[what]('no-such-comment', w.people.viewer))
    expect(missing).toEqual([404, 'Comment not found. Nothing was changed.'])
    const closed = await prisma.taskComment.findMany({ where: { taskId: w.task.id, content: { startsWith: SECRET } } })
    expect(closed.length).toBe(4)
    for (const c of closed) for (const who of [w.people.viewer, w.people.planner, w.people.outsider]) expect(await refused(() => EACH[what](c.id, who))).toEqual(missing)
    expect(await refused(() => EACH[what](w.openComment.id, w.people.outsider))).toEqual(missing)
  })

  it.each(Object.keys(EACH) as (keyof typeof EACH)[])("%s: a run's request kept as a comment is nobody's, the admin's neither", async (what) => {
    for (const content of ['__MANIFEST_APPROVAL__:{}', '__MANIFEST_REJECTED__: No']) {
      const marker = await prisma.taskComment.create({ data: { taskId: w.task.id, authorType: 'AGENT', agentId: w.agent.id, content } })
      expect((await refused(() => EACH[what](marker.id, w.people.admin)))[0]).toBe(404)
      expect(await row(marker.id)).not.toBeNull()
    }
  })

  it('and nothing is changed in a closed project', async () => {
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    for (const each of Object.values(EACH)) {
      const [status, words] = await refused(() => each(w.openComment.id, w.member))
      expect(status).toBe(403)
      expect(words).toMatch(/project is closed.*Nothing was changed\.$/)
    }
  })
})

describe('changing one (T16) @SC-2452', () => {
  it('is for who wrote it, and says it was changed; nobody else, the admin neither', async () => {
    const mine = await say(w.people.viewer, 'When is it due?')
    for (const who of [w.people.admin, w.member, w.people.planner]) expect((await refused(() => EACH.edit(mine.id, who)))[0]).toBe(403)
    await editTaskComment({ commentId: mine.id, content: 'When is it due, and for whom?' }, as(w.people.viewer))
    const read = (await getTaskComments({ taskId: w.task.id }, as(w.people.planner))).find(c => c.id === mine.id)!
    expect(read).toMatchObject({ content: 'When is it due, and for whom?', open: true, editedAt: expect.any(Date) })
    expect(changes()).toEqual([[`plan:${w.task.id}`, { taskId: w.task.id, commentId: mine.id }]])
  })

  it("an agent's for a person is that person's; a line hq wrote in their name is a record", async () => {
    const forMember = await prisma.taskComment.findFirstOrThrow({ where: { parentId: w.openComment.id, authorType: 'AGENT' } })
    await EACH.edit(forMember.id, w.member)
    expect(await row(forMember.id)).toMatchObject({ content: 'Other words', authorType: 'AGENT', agentId: w.agent.id, open: true })
    const line = await prisma.taskComment.create({ data: { taskId: w.task.id, authorType: 'USER', userId: w.member.id, content: 'This task is now done on behalf of Maya.' } })
    expect((await refused(() => EACH.edit(line.id, w.member)))[0]).toBe(403)
    expect((await refused(() => EACH.remove(line.id, w.member)))[0]).toBe(403)
  })

  it('never opens a closed one, and refuses no words and a marker', async () => {
    const saved = await prisma.taskComment.findFirstOrThrow({ where: { taskId: w.task.id, savedFromConversation: true } })
    await EACH.edit(saved.id, w.member)
    expect(await row(saved.id)).toMatchObject({ content: 'Other words', open: false })
    expect(changes()).toEqual([[`task:${w.task.id}`, { taskId: w.task.id, commentId: saved.id }]])
    for (const content of ['  ', '__MANIFEST_APPROVAL__:{}', undefined]) {
      expect((await refused(() => editTaskComment({ commentId: w.openComment.id, content: content as string }, as(w.member))))[0]).toBe(400)
    }
  })
})

describe('removing one (T16) @SC-2452', () => {
  it("is for who wrote it and the project's admins", async () => {
    const mine = await say(w.people.viewer, 'Never mind')
    for (const who of [w.member, w.people.planner]) expect((await refused(() => EACH.remove(mine.id, who)))[0]).toBe(403)
    await EACH.remove(mine.id, w.people.viewer)
    expect(await row(mine.id)).toBeNull()
    expect(changes()).toEqual([[`plan:${w.task.id}`, { taskId: w.task.id, commentId: mine.id }]])
    const another = await say(w.people.viewer, 'And again')
    await EACH.remove(another.id, w.people.admin)
    expect(await row(another.id)).toBeNull()
  })

  it('never a first comment that has replies, until they are gone', async () => {
    const topic = await say(w.member, 'The banner')
    const reply = await say(w.people.viewer, 'Which one?', { parentId: topic.id })
    for (const who of [w.member, w.people.admin]) {
      expect(await refused(() => EACH.remove(topic.id, who))).toEqual([409, "This comment has replies, so it can't be removed. Nothing was changed."])
    }
    await EACH.remove(reply.id, w.people.viewer)
    await EACH.remove(topic.id, w.member)
    expect(await row(topic.id)).toBeNull()
  })

  it('and a reply written at the same moment is never lost with it', async () => {
    for (let i = 0; i < 8; i++) {
      const topic = await say(w.member, `Topic ${i}`)
      const [removed, replied] = await Promise.allSettled([EACH.remove(topic.id, w.member), say(w.people.viewer, 'A reply', { parentId: topic.id })])
      expect([removed.status, replied.status].sort()).toEqual(['fulfilled', 'rejected'])
      const failed = (removed.status === 'rejected' ? removed : replied) as PromiseRejectedResult
      expect([404, 409]).toContain((failed.reason as { statusCode: number }).statusCode)
    }
  })
})

describe('resolving a topic (T15) @SC-2450', () => {
  it('is for anyone who may comment, keeps who did it first, and a reply opens it again', async () => {
    await resolveTaskTopic({ commentId: w.openComment.id }, as(w.people.viewer))
    await resolveTaskTopic({ commentId: w.openComment.id }, as(w.member))
    expect(await row(w.openComment.id)).toMatchObject({ resolvedAt: expect.any(Date), resolvedById: w.people.viewer.id })
    await reopenTaskTopic({ commentId: w.openComment.id }, as(w.people.planner))
    expect(await row(w.openComment.id)).toMatchObject({ resolvedAt: null, resolvedById: null })
    // Resolved and reopened were told; resolving one that already was changed nothing.
    expect(changes()).toHaveLength(2)
    await resolveTaskTopic({ commentId: w.openComment.id }, as(w.member))
    sent = []
    await say(w.people.planner, 'One more thing', { parentId: w.openComment.id })
    expect(await row(w.openComment.id)).toMatchObject({ resolvedAt: null, resolvedById: null })
    expect(changes()).toEqual([[`plan:${w.task.id}`, { taskId: w.task.id, commentId: w.openComment.id }]])
  })

  it('a reply only who sees the work reads opens it for everyone', async () => {
    await resolveTaskTopic({ commentId: w.openComment.id }, as(w.member))
    sent = []
    await createTaskComment({ taskId: w.task.id, authorType: 'USER', userId: w.member.id, content: 'The branch was merged', parentId: w.openComment.id })
    expect(sent.map(s => [s.room, s.event])).toEqual([[`task:${w.task.id}`, 'taskCommentAdded'], [`plan:${w.task.id}`, 'taskCommentChanged']])
  })

  it('not by a reply', async () => {
    const reply = await say(w.member, 'Yes', { parentId: w.openComment.id })
    for (const each of [EACH.resolve, EACH.reopen]) expect((await refused(() => each(reply.id, w.member)))[0]).toBe(400)
  })
})

describe('naming someone (T14) @SC-2451', () => {
  const offered = async (who: Person) => (await getTaskMentionPeople({ taskId: w.task.id }, as(who))).map(p => p.userId)

  it('@ offers the people added, and who wrote and still sees the task; never who wrote only what the reader may not read', async () => {
    const { viewer, planner, admin, outsider } = w.people
    expect((await offered(viewer)).sort()).toEqual([admin.id, planner.id, w.member.id, w.orgViewer.id].sort())
    // Both see the tasks because the project is open to their space, and neither was added.
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
    const quiet = await createUserWithRole('MEMBER', { displayName: 'Quiet' })
    await joinSpaceAs(w.space.id, quiet.id, 'MEMBER')
    await prisma.taskComment.create({ data: { taskId: w.task.id, authorType: 'USER', userId: quiet.id, content: 'x', savedFromConversation: true } })
    await say(outsider, 'Hello')
    expect(await offered(w.member)).toEqual(expect.arrayContaining([outsider.id, quiet.id]))
    expect(await offered(planner)).toContain(outsider.id)
    expect(await offered(planner)).not.toContain(quiet.id)
    // And naming them by id says no more than naming someone who doesn't exist.
    const nobody = await refused(() => say(planner, '@Nobody', { mentions: ['no-such-person'] }))
    expect(nobody[0]).toBe(400)
    expect(await refused(() => say(planner, '@Quiet', { mentions: [quiet.id] }))).toEqual(nobody)
    expect(await refused(() => editTaskComment({ commentId: w.openComment.id, content: 'x', mentions: ['no-such-person'] }, as(w.member)))).toEqual(nobody)
    // Who wrote and no longer sees the task isn't offered.
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'PRIVATE' } })
    expect(await offered(w.member)).not.toContain(outsider.id)
  })

  it('tells each of them once for a comment, with a link to it and none of its words', async () => {
    const { viewer, planner } = w.people
    const said = await say(planner, '@Viewer when is it due?', { mentions: [viewer.id, viewer.id, planner.id] })
    expect(said.mentions).toEqual([{ userId: viewer.id, name: expect.any(String) }])
    const [told, ...more] = await mentionsFor(viewer)
    expect(more).toEqual([])
    expect(told).toMatchObject({
      actionUrl: `/tasks/WORLD-1?tab=comments&comment=${said.id}`, task: { key: 'WORLD-1' }, detail: expect.stringMatching(/ named you in a comment$/), actor: { id: planner.id },
    })
    expect(JSON.stringify(await prisma.notification.findMany({ where: { type: 'task_mention' } }))).not.toContain('when is it due')
    expect(sent.filter(s => s.event === 'notifications:changed').map(s => s.room)).toEqual([`person:${viewer.id}`])

    // Changed again, named again, taken out and put back: told once, and someone new is told.
    await editTaskComment({ commentId: said.id, content: 'Nobody', mentions: [] }, as(planner))
    expect(await mentionsFor(viewer)).toEqual([])
    await editTaskComment({ commentId: said.id, content: '@Viewer @Maya', mentions: [viewer.id, w.member.id] }, as(planner))
    expect(await mentionsFor(viewer)).toHaveLength(1)
    expect(await mentionsFor(w.member)).toHaveLength(1)
    expect(await prisma.notification.count({ where: { type: 'task_mention' } })).toBe(2)
    // Left out, they stay as they were.
    await editTaskComment({ commentId: said.id, content: '@Viewer @Maya please' }, as(planner))
    expect((await row(said.id))!.mentions).toHaveLength(2)
    await removeTaskComment({ commentId: said.id }, as(planner))
    expect(await prisma.notification.count({ where: { type: 'task_mention' } })).toBe(0)
  })

  it("someone who can't read the comment is never told, and one who no longer sees the task reads nothing of it @A9", async () => {
    const { viewer } = w.people
    // A reply under a topic closed to them.
    await say(w.member, '@Viewer', { parentId: w.taskComment.id, mentions: [viewer.id] })
    expect(await prisma.notification.count({ where: { userId: viewer.id } })).toBe(0)

    await say(w.member, '@Viewer', { mentions: [viewer.id] })
    expect(await mentionsFor(viewer)).toHaveLength(1)
    await prisma.projectMember.deleteMany({ where: { userId: viewer.id } })
    expect(await mentionsFor(viewer)).toEqual([])
    await joinProjectAs(w.project.id, viewer.id, 'VIEWER' as never)
    expect(await mentionsFor(viewer)).toHaveLength(1)
  })

  it('counts on the bell until it is seen, however much has come since, and only while they may read it', async () => {
    const { viewer } = w.people
    const bell = async () => (await getNotifications(undefined, as(viewer))).filter(countsOnBell)
    await say(w.member, '@Viewer can you say by Friday?', { mentions: [viewer.id] })
    await prisma.notification.createMany({ data: Array.from({ length: 60 }, (_, n) => ({
      userId: viewer.id, type: 'scheduled_change', title: `Change ${n}`, body: 'b', createdAt: new Date(Date.now() + (n + 1) * 1000),
    })) })
    const [named, ...others] = await bell()
    expect(others).toEqual([])
    expect(named).toMatchObject({ type: 'task_mention', status: 'unread' })
    // Among the rest by when it was written: here, after everything newer.
    const listed = await getNotifications(undefined, as(viewer))
    expect(listed.map(n => +n.createdAt)).toEqual(listed.map(n => +n.createdAt).sort((a, b) => b - a))

    await prisma.projectMember.deleteMany({ where: { userId: viewer.id } })
    expect(await bell()).toEqual([])
    await joinProjectAs(w.project.id, viewer.id, 'VIEWER' as never)
    expect(await bell()).toHaveLength(1)

    await markNotificationsRead({ ids: [named!.id] }, { user: viewer, entities: { Notification: prisma.notification } } as never)
    expect(await bell()).toEqual([])
  })

  it('a changed name is read as it is now, and one named before may stay though no longer offered', async () => {
    const said = await say(w.member, '@Viewer', { mentions: [w.people.viewer.id] })
    await prisma.user.update({ where: { id: w.people.viewer.id }, data: { displayName: 'New Name' } })
    await prisma.projectMember.deleteMany({ where: { userId: w.people.viewer.id } })
    await editTaskComment({ commentId: said.id, content: '@Viewer, please', mentions: [w.people.viewer.id] }, as(w.member))
    const read = (await getTaskComments({ taskId: w.task.id }, as(w.member))).find(c => c.id === said.id)!
    expect(read.mentions).toEqual([{ userId: w.people.viewer.id, name: 'New Name' }])
  })
})
