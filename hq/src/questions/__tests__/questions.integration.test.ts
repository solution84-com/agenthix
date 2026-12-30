/**
 * Questions against the real test database: asked, read back and closed through a person's connection; answered,
 * dismissed and taken back by the person; who sees them; and the one notice that follows.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../test/db'
import { createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import type { CallerContext, ConnectionGrant } from '../../server/controlplane/types'
import type { ConnectionGroup } from '../../shared/connections'
import { answerQuestion, dismissQuestion, getMyQuestions, getProjectQuestions, getQuestion, getTaskQuestions, questionNotForMe, reopenMyQuestion } from '../operations'
import { projectQuestionNotices } from '../notice'
import { QUESTION_TOOL_OPERATIONS } from '../toolOps'
import { makeTask } from '../../projects/__tests__/projectsHarness'
import { waitsForPeople } from '../waiting'
import { questionActivity } from '../activity'
import { waitsForOf } from '../questionWords'
import { getTaskActivity } from '../../projects/taskActivityQueries'
import { writeWorkingWithYou } from '../../workingWithYou/store'

const { ask_question: ask, list_questions: list, read_answers: answers, close_question: close, withdraw_question: withdraw } = QUESTION_TOOL_OPERATIONS
const code = (p: Promise<unknown>) => p.then(() => 'done', (e: { code?: string; statusCode?: number }) => e.code ?? e.statusCode)
const as = (id: string) => ({ user: { id } })
const through = (userId: string, over: Partial<ConnectionGrant> = {}): CallerContext => ({
  kind: 'connection',
  connection: { connectionId: 'c1', name: 'Codex', userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read', 'change_tasks']), projectIds: null, ...over },
})
const notice = (id: string) => prisma.notification.findMany({ where: { type: 'question', subjectKey: id } })

async function world() {
  const [avery, blake, viewer, stranger] = await Promise.all([1, 2, 3, 4].map(() => createUserWithRole('MEMBER')))
  const project = await createProject({ accessLevel: 'PRIVATE' })
  const other = await createProject({ accessLevel: 'PRIVATE' })
  for (const p of [project, other]) await joinProjectAs(p.id, avery!.id, 'MEMBER')
  await joinProjectAs(project.id, blake!.id, 'MEMBER')
  await joinProjectAs(project.id, viewer!.id, 'VIEWER')
  return { avery: avery!.id, blake: blake!.id, viewer: viewer!.id, stranger: stranger!.id, project: project.id, other: other.id }
}
const question = (projectId: string) => ({ projectId, question: 'Which plan?', why: 'The page waits.', options: [{ label: 'Keep it' }, { label: 'Drop it' }], recommended: [1] })

describe('a question asked through a connection @SC-2657', () => {
  it('reaches its person once, is answered, and is read back as the answer it was', async () => {
    const w = await world()
    await writeWorkingWithYou(w.avery, { howToWork: 'One question at a time.' })
    const asked = await ask(through(w.avery), question(w.project))
    expect(asked.workingWithThem).toContain('One question at a time.')
    expect((await getMyQuestions(undefined, as(w.avery))).map(q => q.id)).toEqual([asked.id])
    expect(await notice(asked.id)).toMatchObject([{ userId: w.avery, title: 'Which plan?', actionUrl: `/?question=${asked.id}`, status: 'unread' }])

    expect(await answers(through(w.avery), {})).toMatchObject({ answers: [], stillOpen: 1 })
    expect(await answerQuestion({ questionId: asked.id, optionIds: ['2'], text: 'after May' }, as(w.avery))).toMatchObject({ state: 'ANSWERED', mayUndo: true })
    expect((await notice(asked.id)).map(n => n.status)).toEqual(['handled'])
    expect((await answers(through(w.avery), {})).answers).toMatchObject([{ id: asked.id, options: ['Drop it'], words: 'after May' }])
    // Given once: the next look has nothing new, and the answer can't be taken back from under the agent.
    expect((await answers(through(w.avery), {})).answers).toEqual([])
    expect(await code(reopenMyQuestion({ questionId: asked.id }, as(w.avery)))).toBe(409)
  })

  it('is taken back before it is read, and waits again with its notice', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    await answerQuestion({ questionId: id, optionIds: ['1'] }, as(w.avery))
    expect(await reopenMyQuestion({ questionId: id }, as(w.avery))).toMatchObject({ state: 'OPEN', answer: null })
    expect((await notice(id)).filter(n => n.status === 'unread')).toHaveLength(1)
    await dismissQuestion({ questionId: id }, as(w.avery))
    expect((await answers(through(w.avery), {})).answers).toMatchObject([{ id, state: 'dismissed' }])
    expect(await reopenMyQuestion({ questionId: id }, as(w.avery))).toMatchObject({ state: 'OPEN' })
  })

  it('may let them choose several: the agent reads every one back, here or closed from a chat', async () => {
    const w = await world()
    const several = { ...question(w.project), several: true, recommended: [1, 2], options: [{ label: 'The menu' }, { label: 'The map' }, { label: 'The photos' }] }
    const { id } = await ask(through(w.avery), several)
    expect((await list(through(w.avery), {})).questions).toMatchObject([{ id, several: true, recommended: [1, 2] }])
    expect(await answerQuestion({ questionId: id, optionIds: ['3', '1'] }, as(w.avery))).toMatchObject({ answer: { optionIds: ['1', '3'], options: ['The menu', 'The photos'] } })
    expect((await answers(through(w.avery), {})).answers).toMatchObject([{ id, options: ['The menu', 'The photos'] }])
    const inChat = await ask(through(w.avery), several)
    await close(through(w.avery), { id: inChat.id, options: [2, 3] })
    expect((await answers(through(w.avery), { ids: [inChat.id] })).answers).toMatchObject([{ state: 'closed', options: ['The map', 'The photos'] }])
    const one = await ask(through(w.avery), question(w.project))
    // Words alone, or two for one, change nothing and say what to give instead; none chosen is said as none.
    await expect(close(through(w.avery), { id: one.id, answer: 'for now' })).rejects.toThrow(/such as \[1\], or \[\]/)
    await expect(close(through(w.avery), { id: one.id, options: [1, 2] })).rejects.toThrow(/takes one option: give one/)
    expect((await prisma.question.findUniqueOrThrow({ where: { id: one.id } })).state).toBe('OPEN')
    const none = await ask(through(w.avery), question(w.project))
    expect(await close(through(w.avery), { id: none.id, options: [], answer: 'Neither' })).toMatchObject({ state: 'closed' })
    const open = await ask(through(w.avery), { projectId: w.project, question: 'What do we call it?', why: 'The sign waits.' })
    expect(await close(through(w.avery), { id: open.id, answer: 'The Bread Shop' })).toMatchObject({ state: 'closed' })
    expect(await code(answerQuestion({ questionId: one.id, optionIds: ['1', '2'] }, as(w.avery)))).toBe(400)
  })

  it('is listed with what was asked, its options in the order an answer counts them', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), { ...question(w.project), why: 'The poster names the day.', options: [{ label: 'In May', detail: 'Warm' }, { label: 'In June' }], recommended: [2] })
    expect((await list(through(w.avery), {})).questions).toMatchObject([{ id, why: 'The poster names the day.', options: [{ label: 'In May', detail: 'Warm' }, { label: 'In June' }], recommended: [2] }])
  })

  it('says how much work waits for it, to the person and to the agent, and is not asked without that', async () => {
    const w = await world()
    expect(await code(ask(through(w.avery), { ...question(w.project), holdsUpWork: true }))).toBe('invalid')
    expect(await getMyQuestions(undefined, as(w.avery))).toEqual([])
    const { id } = await ask(through(w.avery), { ...question(w.project), heldUpMinutes: 360 })
    expect(await getMyQuestions(undefined, as(w.avery))).toMatchObject([{ id, holdsUpWork: true, heldUpMinutes: 360 }])
    expect((await list(through(w.avery), {})).questions).toMatchObject([{ id, holdsUpWork: true, heldUpMinutes: 360 }])
  })

  it('is sent back as someone else’s, and read as that', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), { ...question(w.project), forPerson: w.blake })
    expect(await questionNotForMe({ questionId: id }, as(w.blake))).toMatchObject({ state: 'NOT_THEIRS', mayUndo: true })
    expect(await reopenMyQuestion({ questionId: id }, as(w.blake))).toMatchObject({ state: 'OPEN' })
    await questionNotForMe({ questionId: id }, as(w.blake))
    expect((await answers(through(w.avery), {})).answers).toMatchObject([{ id, state: 'not_theirs', options: [] }])
    expect(await code(reopenMyQuestion({ questionId: id }, as(w.blake)))).toBe(409)
  })

  it('opens where it was asked only for the person whose agent asked', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), { ...question(w.project), forPerson: w.blake, askedAt: 'https://example.com/chat' })
    expect((await getQuestion({ questionId: id }, as(w.avery))).askedAt).toBe('https://example.com/chat')
    expect((await getQuestion({ questionId: id }, as(w.blake))).askedAt).toBeNull()
  })

  it('keeps its task waiting for everyone who holds it up, and stays in its Activity with the answer', async () => {
    const w = await world()
    const task = await makeTask(w.project, { onBehalfOfUserId: w.avery })
    const about = { ...question(w.project), taskId: task.id, heldUpMinutes: 120 }
    const mine = await ask(through(w.avery), about)
    const theirs = await ask(through(w.avery), { ...about, forPerson: w.viewer })
    await ask(through(w.avery), { ...about, heldUpMinutes: undefined, forPerson: w.blake })
    const waits = async (who: string) => (await waitsForPeople([task.id], who)).get(task.id)
    expect(await waits(w.avery)).toMatchObject({ you: true, others: [expect.any(String)] })
    expect((await waits(w.blake))!.others).toHaveLength(2)
    // Someone who doesn't see the work is told of their own alone, here and in the Activity.
    expect(await waits(w.viewer)).toEqual({ you: true, others: [] })
    const planner = (await createUserWithRole('MEMBER')).id
    await joinProjectAs(w.project, planner, 'PLANNER')
    expect(await waits(planner)).toBeUndefined()
    const lines = async (who: string) => (await getTaskActivity({ taskId: task.id }, as(who))).filter(l => String(l.kind).startsWith('QUESTION'))
    expect((await lines(w.viewer)).map(l => l.detail)).toMatchObject([{ questionId: theirs.id, forName: 'You' }])

    expect(await lines(planner)).toEqual([])
    expect(await getTaskQuestions({ taskId: task.id }, as(planner))).toEqual([])

    await answerQuestion({ questionId: mine.id, optionIds: ['1'] }, as(w.avery))
    await answerQuestion({ questionId: theirs.id, text: 'Keep it' }, as(w.viewer))
    expect(await waits(w.avery)).toBeUndefined()
    const now = await lines(w.avery)
    expect(now.map(l => l.kind)).toEqual(['QUESTION_SETTLED', 'QUESTION_SETTLED', 'QUESTION_ASKED', 'QUESTION_ASKED', 'QUESTION_ASKED'])
    expect(now[1]).toMatchObject({ name: 'You', detail: { title: 'Which plan?', answer: 'Keep it' } })
    // Taken back, it was never answered.
    await reopenMyQuestion({ questionId: mine.id }, as(w.avery))
    expect((await lines(w.avery)).filter(l => l.kind === 'QUESTION_SETTLED')).toHaveLength(1)
  })

  it('waits, untouched, while its project is closed, and is back when it is reopened', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    const answered = await ask(through(w.avery), question(w.project))
    await answerQuestion({ questionId: answered.id, optionIds: ['1'] }, as(w.avery))
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: new Date() } })
    await projectQuestionNotices(w.project, 'closed')
    expect(await getMyQuestions(undefined, as(w.avery))).toEqual([])
    expect(await notice(id)).toMatchObject([{ status: 'handled', body: 'Its project is closed' }])
    expect(await getQuestion({ questionId: id }, as(w.avery))).toMatchObject({ state: 'OPEN', closed: true })
    expect(await getQuestion({ questionId: answered.id }, as(w.avery))).toMatchObject({ mayUndo: false })
    expect(await code(answerQuestion({ questionId: id, optionIds: ['1'] }, as(w.avery)))).toBe(403)
    expect(await code(dismissQuestion({ questionId: id }, as(w.avery)))).toBe(403)
    expect(await code(reopenMyQuestion({ questionId: answered.id }, as(w.avery)))).toBe(403)
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: null } })
    await projectQuestionNotices(w.project, 'open')
    expect((await getMyQuestions(undefined, as(w.avery))).map(q => q.id)).toEqual([id])
    expect(await notice(id)).toMatchObject([{ status: 'unread', body: 'Needs your answer' }])
    expect((await notice(answered.id)).map(n => n.status)).toEqual(['handled'])
  })

  it('is withdrawn by the connection that asked: it leaves every list and count, and Activity keeps it with why', async () => {
    const w = await world()
    const task = (await makeTask(w.project)).id
    const { id } = await ask(through(w.avery), { ...question(w.project), taskId: task, heldUpMinutes: 60 })
    expect((await waitsForPeople([task], w.avery)).get(task)).toMatchObject({ you: true })
    expect(await code(withdraw(through(w.blake), { id }))).toBe('not_found')
    expect(await withdraw(through(w.avery), { id, reason: ' The venue\n decided it ' })).toEqual({ id, state: 'withdrawn' })
    expect(await getMyQuestions(undefined, as(w.avery))).toEqual([])
    expect((await notice(id)).map(n => n.status)).toEqual(['handled'])
    expect((await list(through(w.avery), {})).questions).toEqual([])
    expect(await answers(through(w.avery), {})).toMatchObject({ answers: [], stillOpen: 0 })
    expect(await getQuestion({ questionId: id }, as(w.avery))).toMatchObject({ state: 'WITHDRAWN', answer: null, mayUndo: false, withdrawnReason: 'The venue decided it' })
    expect((await list(through(w.avery), { projectId: w.project, state: 'all' })).questions).toMatchObject([{ id, state: 'withdrawn', withdrawnReason: 'The venue decided it' }])
    expect((await waitsForPeople([task], w.avery)).get(task)?.you ?? false).toBe(false)
    expect(waitsForOf(await getTaskQuestions({ taskId: task }, as(w.avery)))).toEqual({ you: false, others: [] })
    expect(await getProjectQuestions({ projectId: w.project, answered: true }, as(w.avery))).toMatchObject({ answered: 0, withdrawn: 1, questions: [{ id }] })
    expect(await questionActivity(task, null, 10, w.avery)).toContainEqual(expect.objectContaining({
      kind: 'QUESTION_SETTLED', detail: expect.objectContaining({ state: 'WITHDRAWN', answer: null, reason: 'The venue decided it' }),
    }))
    for (const late of [() => answerQuestion({ questionId: id, optionIds: ['1'] }, as(w.avery)), () => dismissQuestion({ questionId: id }, as(w.avery)), () => reopenMyQuestion({ questionId: id }, as(w.avery))]) {
      expect(await code(late())).toBe(409)
    }
  })

  it('is withdrawn by nobody else, and only where its connection may still work', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    const own = (over: Partial<ConnectionGrant> = {}) => code(withdraw(through(w.avery, over), { id }))
    expect(await own({ connectionId: 'c2' })).toBe('not_found')
    expect(await own({ projectIds: [w.other] })).toBe('not_found')
    await prisma.projectMember.updateMany({ where: { projectId: w.project, userId: w.avery }, data: { role: 'VIEWER' } })
    expect(await own()).toBe('forbidden')
    await prisma.projectMember.updateMany({ where: { projectId: w.project, userId: w.avery }, data: { role: 'MEMBER' } })
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: new Date() } })
    expect(await own()).toBe('forbidden')
    expect(await getQuestion({ questionId: id }, as(w.avery))).toMatchObject({ state: 'OPEN' })
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: null } })
    expect(await own({ projectIds: [w.project] })).toBe('done')
  })

  it('is not withdrawn once it is answered, and never both', async () => {
    const w = await world()
    const answered = await ask(through(w.avery), question(w.project))
    await answerQuestion({ questionId: answered.id, optionIds: ['1'] }, as(w.avery))
    await expect(withdraw(through(w.avery), { id: answered.id })).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('read_answers') })
    expect((await answers(through(w.avery), {})).answers).toMatchObject([{ id: answered.id, options: ['Keep it'] }])
    const { id } = await ask(through(w.avery), question(w.project))
    const said = await Promise.all([code(withdraw(through(w.avery), { id })), code(answerQuestion({ questionId: id, optionIds: ['2'] }, as(w.avery)))])
    expect(said.filter(x => x === 'done')).toHaveLength(1)
    const now = await getQuestion({ questionId: id }, as(w.avery))
    expect(now.answer?.options ?? []).toEqual(now.state === 'WITHDRAWN' ? [] : ['Drop it'])
  })

  it('leaves no notice behind when it is taken back and withdrawn at once', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    await dismissQuestion({ questionId: id }, as(w.avery))
    await Promise.all([code(reopenMyQuestion({ questionId: id }, as(w.avery))), code(withdraw(through(w.avery), { id }))])
    const { state } = await getQuestion({ questionId: id }, as(w.avery))
    if (state === 'OPEN') await withdraw(through(w.avery), { id })
    expect((await notice(id)).map(n => n.status)).toEqual(['handled'])
  })

  it('shows as many settled ones as asked for, the last first', async () => {
    const w = await world()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) { const { id } = await ask(through(w.avery), question(w.project)); await withdraw(through(w.avery), { id }); ids.push(id) }
    const settled = async (shown?: number) => (await getProjectQuestions({ projectId: w.project, answered: true, shown }, as(w.avery))).questions.map(q => q.id)
    expect(await settled(2)).toEqual([ids[2], ids[1]])
    expect(await settled()).toHaveLength(3)
    expect(await settled(-5)).toHaveLength(1)
  })

  it('is settled once: a close from the chat and an answer here never both win', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    const said = await Promise.all([
      code(close(through(w.avery), { id, options: [1] })), code(answerQuestion({ questionId: id, optionIds: ['2'] }, as(w.avery))),
    ])
    expect(said.filter(x => x === 'done')).toHaveLength(1)
    const now = await getQuestion({ questionId: id }, as(w.avery))
    expect(now.answer?.options).toEqual([now.state === 'CLOSED' ? 'Keep it' : 'Drop it'])
  })

  it('asked of somebody else is never closed with an answer for them, only withdrawn', async () => {
    const w = await world()
    const asked = await ask(through(w.avery), { ...question(w.project), forPerson: w.blake })
    expect(asked.next).not.toContain('close_question')
    await expect(close(through(w.avery), { id: asked.id, options: [1] })).rejects.toMatchObject({ code: 'forbidden', message: expect.stringContaining('withdraw_question') })
    expect(await getQuestion({ questionId: asked.id }, as(w.blake))).toMatchObject({ state: 'OPEN', answer: null })
    expect(await withdraw(through(w.avery), { id: asked.id })).toMatchObject({ state: 'withdrawn' })
  })

  it('is seen by who works in the project, answered only by the person it is for', async () => {
    const w = await world()
    const { id } = await ask(through(w.avery), question(w.project))
    expect(await getQuestion({ questionId: id }, as(w.blake))).toMatchObject({ forMe: false, mayUndo: false })
    expect(await code(answerQuestion({ questionId: id, optionIds: ['1'] }, as(w.blake)))).toBe(403)
    expect(await code(dismissQuestion({ questionId: id }, as(w.blake)))).toBe(403)
    for (const who of [w.viewer, w.stranger]) expect(await code(getQuestion({ questionId: id }, as(who)))).toBe(404)
  })

  it('may be for a Viewer, who sees and answers that one alone; never for someone outside the project', async () => {
    const w = await world()
    await ask(through(w.avery), question(w.project))
    const theirs = await ask(through(w.avery), { ...question(w.project), forPerson: w.viewer })
    expect((await getMyQuestions(undefined, as(w.viewer))).map(q => q.id)).toEqual([theirs.id])
    expect(await answerQuestion({ questionId: theirs.id, text: 'Keep it' }, as(w.viewer))).toMatchObject({ state: 'ANSWERED' })
    expect(await code(ask(through(w.avery), { ...question(w.project), forPerson: w.stranger }))).toBe('not_found')
  })

  it("stays within the connection's projects, its person's rights and its own questions", async () => {
    const w = await world()
    const both = through(w.avery)
    const { id } = await ask(both, question(w.other))
    const one = through(w.avery, { projectIds: [w.project] })
    expect(await code(ask(one, question(w.other)))).not.toBe('done')
    expect((await list(one, { state: 'all' })).questions).toEqual([])
    expect(await code(close(one, { id, options: [1] }))).toBe('not_found')
    expect(await code(close(through(w.avery, { connectionId: 'c2' }), { id, options: [1] }))).toBe('not_found')
    expect(await code(ask(through(w.viewer), question(w.project)))).not.toBe('done')
    await prisma.projectMember.deleteMany({ where: { projectId: w.other, userId: w.avery } })
    expect((await list(both, {})).questions).toEqual([])
    expect(await getMyQuestions(undefined, as(w.avery))).toEqual([])
  })
})
