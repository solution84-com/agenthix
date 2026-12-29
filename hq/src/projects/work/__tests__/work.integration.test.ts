/** Now, Next and the counts, for Home and for a project's Overview, against the real test database. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { REPORT_QUIET_MS } from '@agenthix/core'
import { AUTOMATION_OFF_REASON, MANIFEST_BLOCKED_REASON, WAITING_FOR_PERSON_REASON, WAITING_FOR_SLOT_REASON } from '../../../agents/taskExecutionReasons'
import { getMyWork, HOME_PROJECTS } from '../../../home/myWork'
import { prisma } from '../../../test/db'
import { createAgent, createProject, createUser, joinProjectAs } from '../../../test/factories'
import { dismissTaskRun } from '../../dismissTaskRun'
import { getProjectOverview } from '../../planning/overviewRead'
import { as, planWorld } from '../../planning/__tests__/planWorld'
import { getProjectQuestions } from '../../../questions/operations'
import { nextGroupOf } from '../workOrder'
import type { WorkRow } from '../workTypes'

/** A Wednesday. */
const TODAY = '2027-04-07'
const DAY = { today: TODAY, since: `${TODAY}T00:00:00.000Z` }
const day = (d: string) => new Date(`${d}T00:00:00Z`)
const titles = (rows: readonly WorkRow[]) => rows.map(r => r.title)

async function world() {
  const w = await planWorld()
  const agent = await createAgent({ name: 'Kernel' })
  const work = (title: string, more: Record<string, unknown> = {}) => w.task(w.bakery.id, title, { state: 'IN_PROGRESS', assignedAgentId: agent.id, runState: 'RUN_NONE', ...more })
  const ask = (taskId: string | null, forUserId: string, more: Record<string, unknown> = {}) =>
    prisma.question.create({ data: { projectId: w.bakery.id, taskId, forUserId, viaConnection: 'Kernel', askedByAgentId: agent.id, title: 'Which oven?', why: 'It waits.', holdsUpWork: true, ...more } })
  const overview = (who: { id: string }) => getProjectOverview({ projectId: w.bakery.id, ...DAY }, as(who))
  const home = (who: { id: string }) => getMyWork(DAY, as(who))
  return { ...w, agent, work, ask, overview, home }
}

describe('Now @SC-2654', () => {
  it('is every task In progress, what runs whatever its state, and what was done today', async () => {
    const w = await world()
    await w.work('By hand', { assignedAgentId: null })
    await w.work('Runs from To do', { state: 'TODO', runState: 'RUN_ACTIVE' })
    await w.work('In line', { state: 'TODO', runState: 'RUN_ACTIVE', runStateReason: WAITING_FOR_SLOT_REASON })
    await w.work('Done today', { state: 'DONE', doneAt: new Date(`${TODAY}T01:00:00Z`) })
    await w.work('Done before', { state: 'DONE', doneAt: day('2027-04-06') })
    await w.work('Put away', { archived: true })
    await w.work('Not begun', { state: 'TODO' })
    const { work } = await w.overview(w.owner)
    expect(work.now.rows.map(r => [r.title, r.doing])).toEqual([['Runs from To do', 'running'], ['In line', 'waiting'], ['By hand', null], ['Done today', null]])
    expect(titles(work.next.rows)).toEqual(['Not begun'])
    expect(work.counts).toMatchObject({ running: 1, waiting: 1 })
    expect((await w.home(w.owner)).now).toEqual(work.now)
  })

  it('keeps a task a connected agent went quiet on, whatever its state, and lists one that needs its person as an issue', async () => {
    const w = await world()
    const by = (more: Record<string, unknown>) => ({ state: 'TODO', assignedAgentId: null, assignedUserId: w.owner.id, assignedConnectionId: 'c1', assignedViaConnection: 'Codex', ...more })
    await w.work('Quiet', by({ reportedState: 'RUNNING', reportedAt: new Date(Date.now() - REPORT_QUIET_MS - 60_000) }))
    await w.work('Stuck', by({ reportedState: 'NEEDS_YOU', reportedWhere: 'A laptop', reportedAt: new Date() }))
    await w.work('Over', by({ state: 'DONE', reportedState: 'NEEDS_YOU', reportedAt: new Date() }))
    const other = await createUser()
    await joinProjectAs(w.bakery.id, other.id, 'MEMBER')
    // Another's task that it works on: it still needs its own person.
    const shared = await w.work('Shared', by({ state: 'IN_PROGRESS', reportedState: 'NEEDS_YOU', reportedAt: new Date() }))
    await prisma.task.update({ where: { id: shared.id }, data: { onBehalfOfUserId: other.id } })
    expect((await w.overview(other)).work.now.rows.find(r => r.title === 'Shared')).toMatchObject({ mine: false, owner: { you: true }, whose: (await w.overview(other)).needs.find(n => n.task.title === 'Shared')!.whose })
    await prisma.task.update({ where: { id: shared.id }, data: { state: 'DONE' } })
    const home = await w.home(w.owner)
    expect(titles(home.now.rows)).toEqual(['Quiet'])
    expect(home.needs).toMatchObject([{ kind: 'reported', task: { title: 'Stuck' }, mine: true, mayDismiss: false, agentName: 'Codex', where: 'A laptop' }])
    expect(home.projects[0]).toMatchObject({ needsYou: 1 })
  })

  it('counts what a connected agent needs once: as its question while that waits, and not again once it is answered', async () => {
    const w = await world()
    const said = new Date(Date.now() - 60_000)
    const t = await w.work('Fix the till', { state: 'TODO', assignedAgentId: null, assignedUserId: w.owner.id, assignedConnectionId: 'c1', assignedViaConnection: 'Codex', reportedState: 'NEEDS_YOU', reportedAt: said })
    const by = { askedByAgentId: null, askedByUserId: w.owner.id, connectionId: 'c1' }
    const q = await w.ask(t.id, w.owner.id, by)
    const needs = async () => (await w.home(w.owner)).needs.map(n => n.kind)
    expect(await needs()).toEqual([])
    expect((await w.home(w.owner)).projects[0]).toMatchObject({ needsYou: 1 })
    await prisma.question.update({ where: { id: q.id }, data: { state: 'ANSWERED', settledAt: new Date() } })
    expect(await needs()).toEqual([])
    // Nor does its line in Now say that it needs somebody.
    await prisma.task.update({ where: { id: t.id }, data: { state: 'IN_PROGRESS' } })
    expect((await w.home(w.owner)).now.rows).toMatchObject([{ title: 'Fix the till', doing: null, waitsFor: null }])
    // It says so again after the answer: that is something else.
    await prisma.task.update({ where: { id: t.id }, data: { reportedAt: new Date(Date.now() + 1_000) } })
    expect(await needs()).toEqual(['reported'])
    // Neither another connection's question nor one that holds nothing up is what it waits for.
    await w.ask(t.id, w.owner.id, { ...by, connectionId: 'c2' })
    await w.ask(t.id, w.owner.id, { ...by, holdsUpWork: false })
    expect(await needs()).toEqual(['reported'])
    expect((await w.home(w.owner)).now.rows).toMatchObject([{ doing: 'needsYou' }])
    // Nor one for somebody else: its own person is still needed.
    await w.ask(t.id, w.baker.id, by)
    expect(await needs()).toEqual(['reported'])
  })

  it('says what a connected agent reports, and when a quiet one was last heard from', async () => {
    const w = await world()
    const by = (more: Record<string, unknown>) => ({ assignedAgentId: null, assignedUserId: w.owner.id, assignedConnectionId: 'c1', assignedViaConnection: 'Codex', ...more })
    const quiet = new Date(Date.now() - REPORT_QUIET_MS - 60_000)
    await w.work('Reported', by({ state: 'TODO', reportedState: 'RUNNING', reportedAt: new Date() }))
    await w.work('Gone quiet', by({ reportedState: 'RUNNING', reportedAt: quiet }))
    await w.work('Said nothing', by({ state: 'TODO' }))
    const { now, next } = (await w.overview(w.owner)).work
    expect(now.rows.map(r => [r.title, r.doing, r.connected?.via, r.lastHeard?.at ?? null])).toEqual([['Reported', 'running', 'Codex', null], ['Gone quiet', null, 'Codex', quiet.toISOString()]])
    expect(titles(next.rows)).toEqual(['Said nothing'])
  })

  it('says whom a task waits for, how its subtasks are, and that nothing has happened to it for days', async () => {
    const w = await world()
    const ago = new Date(Date.now() - 5 * 86_400_000)
    const waits = await w.work('Waits', { runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON, createdAt: ago })
    await w.ask(waits.id, w.owner.id)
    const epic = await w.work('Epic', { createdAt: ago })
    await w.work('Part', { parentId: epic.id })
    await w.work('Finished part', { parentId: epic.id, state: 'DONE', doneAt: day('2027-04-01') })
    const talked = await w.work('Talked about', { createdAt: ago })
    await prisma.taskComment.create({ data: { taskId: talked.id, authorType: 'USER', userId: w.owner.id, content: 'Soon' } })
    const rows = (await w.overview(w.owner)).work.now.rows
    const of = (title: string) => rows.find(r => r.title === title)!
    expect(of('Waits')).toMatchObject({ waitsFor: { you: true, others: [] }, quietDays: null, doing: 'waiting' })
    expect(rows[0]!.title).toBe('Waits')
    expect(of('Epic')).toMatchObject({ subtasks: { done: 1, total: 2 }, quietDays: 5, beneath: [{ title: 'Part' }] })
    expect(of('Talked about').quietDays).toBeNull()
  })
})

describe('Next and the counts @SC-2654', () => {
  it('is by date, late ones today’s; undated ones by priority follow on an Overview alone; Backlog isn’t in it', async () => {
    const w = await world()
    const todo = (title: string, due: string | null, more: Record<string, unknown> = {}) => w.work(title, { state: 'TODO', planFinish: due ? day(due) : null, ...more })
    await todo('Later', '2027-04-20')
    await todo('Late', '2027-04-04')
    await todo('Today', TODAY)
    await todo('Sunday', '2027-04-11')
    await todo('Low', null, { priority: 'LOW' })
    await todo('High', null, { priority: 'HIGH' })
    await todo('Someday', '2027-04-01', { state: 'BACKLOG' })
    await w.work('Late and going', { planFinish: day('2027-04-06') })
    const { next, counts } = (await w.overview(w.owner)).work
    expect(next.rows.map(r => [r.title, nextGroupOf(r.due, TODAY)])).toEqual([['Late', 'today'], ['Today', 'today'], ['Sunday', 'week'], ['Later', 'later'], ['High', 'none'], ['Low', 'none']])
    expect(next.rows[0]!.lateDays).toBe(3)
    expect(counts).toMatchObject({ late: 2, latestBy: 3, dueThisWeek: 2, dueToday: 1 })
    expect(titles((await w.home(w.owner)).next.rows)).toEqual(['Late', 'Today', 'Sunday', 'Later'])
  })

  it('with a sprint running, has the sprint’s undated ones in the project’s order, and marks what is outside it', async () => {
    const w = await world()
    const sprint = await prisma.sprint.create({ data: { projectId: w.bakery.id, number: 1, startDate: day('2027-04-05'), finishDate: day('2027-04-18'), startedAt: day('2027-04-05') } })
    const todo = (title: string, more: Record<string, unknown>) => w.work(title, { state: 'TODO', ...more })
    await todo('Second', { sprintId: sprint.id, rank: 'b' })
    await todo('First', { sprintId: sprint.id, rank: 'a', priority: 'LOW' })
    await todo('Outside, undated', {})
    await todo('Outside, due', { planFinish: day('2027-04-09') })
    await w.work('Going outside', {})
    const { next, now } = (await w.overview(w.owner)).work
    expect(next.rows.map(r => [r.title, r.notInSprint])).toEqual([['Outside, due', true], ['First', false], ['Second', false]])
    expect(now.rows[0]!.notInSprint).toBe(true)
  })
})

describe('questions and issues @SC-2654', () => {
  it('tells an okay asked for from an issue, puts the reader’s own first, and an issue dismissed is gone', async () => {
    const w = await world()
    const chris = await prisma.user.create({ data: { displayName: 'Chris' } })
    await joinProjectAs(w.bakery.id, chris.id, 'MEMBER')
    await w.work('Theirs failed', { runState: 'RUN_FAILED', runStateReason: 'x', onBehalfOfUserId: chris.id })
    await w.work('Asks', { runState: 'RUN_BLOCKED', runStateReason: MANIFEST_BLOCKED_REASON })
    const off = await w.work('Its time came', { state: 'TODO', runStateReason: AUTOMATION_OFF_REASON })
    const failed = await w.work('Mine failed', { runState: 'RUN_FAILED', runStateReason: 'The oven was cold' })
    const needs = async () => (await w.overview(w.owner)).needs.map(n => [n.kind, n.task.title, n.mine])
    expect(await needs()).toEqual([['asks', 'Asks', true], ['failed', 'Mine failed', true], ['notStarted', 'Its time came', true], ['failed', 'Theirs failed', false]])
    expect((await w.home(w.owner)).needs.map(n => n.task.title)).toEqual(['Asks', 'Mine failed', 'Its time came'])
    for (const { id } of [failed, off]) await dismissTaskRun({ taskId: id }, { ...as(w.owner), entities: { Task: prisma.task } } as never)
    expect(await needs()).toEqual([['asks', 'Asks', true], ['failed', 'Theirs failed', false]])
  })

  it('a project’s are everyone’s, the reader’s own first, then those answered', async () => {
    const w = await world()
    const chris = await prisma.user.create({ data: { displayName: 'Chris' } })
    await joinProjectAs(w.bakery.id, chris.id, 'MEMBER')
    await w.ask(null, chris.id, { title: 'For Chris' })
    await w.ask(null, w.owner.id, { title: 'For Olive' })
    await w.ask(null, w.owner.id, { title: 'Settled', state: 'ANSWERED', answerText: 'Yes', settledAt: new Date() })
    await w.ask(null, w.owner.id, { title: 'Dismissed', state: 'DISMISSED', settledAt: new Date() })
    const open = await getProjectQuestions({ projectId: w.bakery.id }, as(w.owner))
    expect([open.questions.map(q => [q.title, q.forMe]), open.answered]).toEqual([[['For Olive', true], ['For Chris', false]], 1])
    expect((await getProjectQuestions({ projectId: w.bakery.id, answered: true }, as(w.owner))).questions.map(q => q.title)).toEqual(['Settled'])
    expect(await getProjectQuestions({ projectId: w.bakery.id }, as(w.baker))).toEqual({ questions: [], answered: 0, withdrawn: 0 })
  })
})

it('tells a Planner and a Viewer of tasks, and nothing of a question, an answer, an issue or a run @AS3 @SC-2440', async () => {
  const w = await world()
  await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
  const asks = await w.work('Bake', { runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON, createdAt: new Date(Date.now() - 9 * 86_400_000) })
  await w.ask(asks.id, w.owner.id, { title: 'Private question' })
  await w.ask(asks.id, w.owner.id, { state: 'ANSWERED', answerText: 'Private answer', settledAt: new Date() })
  await w.work('Proof', { runState: 'RUN_FAILED', runStateReason: 'Private reason' })
  await w.work('Not begun, but runs', { state: 'TODO', runState: 'RUN_ACTIVE', planFinish: day(TODAY) })
  await w.work('Elsewhere', { assignedAgentId: null, assignedUserId: w.owner.id, assignedConnectionId: 'c1', assignedViaConnection: 'Codex', reportedState: 'RUNNING', reportedWhere: 'Private place', reportedAt: new Date() })
  for (const who of [w.baker, w.outsider]) {
    const [overview, home] = [await w.overview(who), await w.home(who)]
    for (const { work, needs } of [overview, { work: home, needs: home.needs }]) {
      expect(needs).toEqual([])
      expect(titles(work.now.rows).sort()).toEqual(['Bake', 'Elsewhere', 'Proof'])
      expect(titles(work.next.rows)).toEqual(['Not begun, but runs'])
      expect([...work.now.rows, ...work.next.rows].map(r => [r.doing, r.waitsFor, r.quietDays, r.lastHeard])).toEqual(Array(4).fill([null, null, null, null]))
      expect(work.counts).toMatchObject({ running: 0, waiting: 0 })
    }
    expect(home.projects).toMatchObject([{ name: 'Bakery', works: false, needsYou: 0, running: 0, open: 4 }])
    expect(JSON.stringify([overview, home, await getProjectQuestions({ projectId: w.bakery.id }, as(who))])).not.toMatch(/Private|RUN_/)
  }
})

describe('Home @SC-2654', () => {
  it('lists the person’s own open projects, the pinned first, each with what needs them and its next milestone', async () => {
    const w = await world()
    await prisma.pin.create({ data: { userId: w.owner.id, kind: 'PROJECT', itemId: w.vans.id, position: 0 } })
    await prisma.project.update({ where: { id: w.ovens.id }, data: { closedAt: new Date() } })
    await createProject({ name: 'Open to all', key: 'OPEN', accessLevel: 'OPEN' })
    const opening = await w.milestone(w.bakery.id, 'Opening day')
    await w.milestone(w.bakery.id, 'Later one', { date: new Date('2027-09-01') })
    await w.work('Failed', { runState: 'RUN_FAILED', milestoneId: opening.id, planFinish: day('2027-04-01') })
    const runs = await w.work('Runs', { runState: 'RUN_ACTIVE', milestoneId: opening.id })
    await w.ask(runs.id, w.owner.id, { holdsUpWork: false })
    const home = await w.home(w.owner)
    expect(home.projects).toMatchObject([
      { key: 'VAN', works: true, needsYou: 0, running: 0, late: 0, open: 0, milestone: null },
      { key: 'BAKE', works: true, needsYou: 2, running: 1, late: 1, open: 2, milestone: { name: 'Opening day', key: `BAKE-${opening.number}`, date: '2027-05-01', movedFrom: null, done: 0, total: 2 } },
    ])
    expect(home.moreProjects).toBe(0)
    for (let i = 0; i < HOME_PROJECTS; i++) await joinProjectAs((await createProject({ name: `P${i}`, key: `PP${i}`, accessLevel: 'PRIVATE' })).id, w.owner.id, 'MEMBER')
    const many = await w.home(w.owner)
    expect([many.projects.length, many.moreProjects, many.projects[0]!.key, many.projects[1]!.key]).toEqual([HOME_PROJECTS, 2, 'VAN', 'BAKE'])
    // One with open tasks comes before those with none, whatever its name.
    const last = await prisma.project.findFirstOrThrow({ where: { key: `PP${HOME_PROJECTS - 1}` } })
    await w.task(last.id, 'Open')
    expect((await w.home(w.owner)).projects[2]!.key).toBe(last.key)
  })
})
