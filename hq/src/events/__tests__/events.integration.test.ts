/**
 * A project's events against the real test database: what people and connections write, correct and take the words out
 * of, who sees them, and what Agenthix adds with each change it records (Home and Questions spec, E1 to E4).
 */
import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => ({ triggerSnapshotPush: vi.fn() }))

import { prisma } from '../../test/db'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import type { CallerContext, ConnectionGrant } from '../../server/controlplane/types'
import type { ConnectionGroup } from '../../shared/connections'
import { addAgentToProject, removeAgentFromProject } from '../../projects/agentAssignment'
import { addProjectMember, leaveProject, removeProjectMember, setProjectMemberRole } from '../../projects/memberActions'
import { createMilestone, deleteMilestone, releaseMilestone, reopenMilestone, updateMilestone } from '../../projects/planning/milestones'
import { setProjectLead } from '../../projects/projectLead'
import { startSprints } from '../../projects/projectSprintService'
import { finishProjectSprint, startProjectSprint } from '../../projects/sprintTurn'
import { takeOverProject } from '../../projects/takeOver'
import { personActor } from '../../projects/taskActivity'
import { addProjectEvent, getEventDeciders, getProjectEvents, removeEventText } from '../operations'
import { EVENT_TOOL_OPERATIONS } from '../toolOps'

const { record_event: record, list_events: list } = EVENT_TOOL_OPERATIONS
const code = (p: Promise<unknown>) => p.then(() => 'done', (e: { code?: string; statusCode?: number }) => e.code ?? e.statusCode)
const as = (id: string) => ({ user: { id } }) as never
const through = (userId: string, over: Partial<ConnectionGrant> = {}): CallerContext => ({
  kind: 'connection',
  connection: { connectionId: 'c1', name: 'Codex', userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read', 'change_tasks']), projectIds: null, ...over },
})

async function world() {
  const [avery, blake, planner, stranger] = await Promise.all(['Avery', 'Blake', 'Pat', 'Sol'].map(displayName => createUserWithRole('MEMBER', { displayName })))
  const project = await createProject({ accessLevel: 'PRIVATE' })
  await joinProjectAs(project.id, avery!.id, 'ADMIN')
  await joinProjectAs(project.id, blake!.id, 'MEMBER')
  await joinProjectAs(project.id, planner!.id, 'PLANNER')
  return { avery: avery!.id, blake: blake!.id, planner: planner!.id, stranger: stranger!.id, project: project.id }
}
const decision = (projectId: string, over: object = {}) => ({ id: randomUUID(), projectId, kind: 'DECISION', title: 'Macs come first', reason: 'Most of us use one.', ...over })
const all = async (projectId: string, userId: string, q: object = {}) => (await getProjectEvents({ projectId, ...q }, as(userId))).events
const kinds = async (projectId: string) => (await prisma.projectEvent.findMany({ where: { projectId }, orderBy: [{ at: 'asc' }, { id: 'asc' }] })).map(e => e.kind)

describe('an event someone writes @SC-2665', () => {
  it('is there for everyone who works in the project, and for no Planner or stranger', async () => {
    const w = await world()
    await addProjectEvent(decision(w.project), as(w.avery))
    expect(await all(w.project, w.avery)).toMatchObject([{ title: 'Macs come first', by: 'You', decidedBy: null, correctable: true }])
    expect(await getProjectEvents({ projectId: w.project }, as(w.blake))).toMatchObject({ events: [{ by: 'Avery' }], mayAdd: true, mayRemoveText: false })
    for (const who of [w.planner, w.stranger]) {
      expect(await code(getProjectEvents({ projectId: w.project }, as(who)))).toBe(404)
      expect(await code(getEventDeciders({ projectId: w.project }, as(who)))).toBe(404)
      expect(await code(addProjectEvent(decision(w.project), as(who)))).toBe(404)
    }
  })

  it('is written once however often its press is repeated, and never changed by a repeat', async () => {
    const w = await world()
    const it_ = decision(w.project)
    await Promise.all([addProjectEvent(it_, as(w.avery)), addProjectEvent(it_, as(w.avery))])
    expect((await addProjectEvent(it_, as(w.avery))).id).toBe(it_.id)
    expect(await code(addProjectEvent({ ...it_, title: 'Windows comes first' }, as(w.avery)))).toBe(409)
    expect(await code(addProjectEvent(it_, as(w.blake)))).toBe(409)
    expect((await all(w.project, w.avery)).map(e => e.title)).toEqual(['Macs come first'])
  })

  it('is corrected once, by another that replaces it, and keeps who decided unless told otherwise', async () => {
    const w = await world()
    const first = await addProjectEvent(decision(w.project, { decidedById: w.blake }), as(w.avery))
    const second = await addProjectEvent(decision(w.project, { title: 'Macs and Linux come first', replacesId: first.id }), as(w.avery))
    expect(second).toMatchObject({ decidedBy: 'Blake', by: 'You', replaces: first.id })
    expect(await all(w.project, w.avery)).toMatchObject([{ id: second.id, correctable: true }, { id: first.id, title: 'Macs come first', correctable: false, replacedBy: { id: second.id } }])
    expect(await code(addProjectEvent(decision(w.project, { replacesId: first.id }), as(w.blake)))).toBe(409)
    expect(await Promise.all([1, 2].map(() => code(addProjectEvent(decision(w.project, { replacesId: second.id }), as(w.avery)))))).toEqual(expect.arrayContaining(['done', 409]))
  })

  it("replaces none of another project's, and none of Agenthix's own", async () => {
    const w = await world()
    const other = await createProject({ accessLevel: 'PRIVATE' })
    await joinProjectAs(other.id, w.avery, 'ADMIN')
    const elsewhere = await addProjectEvent(decision(other.id), as(w.avery))
    expect(await code(addProjectEvent(decision(w.project, { replacesId: elsewhere.id }), as(w.avery)))).toBe(404)
    await createMilestone({ projectId: w.project, name: 'Launch' }, personActor(w.avery))
    const own = (await all(w.project, w.avery))[0]!
    expect(own.correctable).toBe(false)
    expect(await code(addProjectEvent(decision(w.project, { replacesId: own.id }), as(w.avery)))).toBe(400)
  })

  it('names as its decider only someone who works there', async () => {
    const w = await world()
    for (const who of [w.planner, w.stranger, 'nobody']) expect(await code(addProjectEvent(decision(w.project, { decidedById: who }), as(w.avery)))).toBe(400)
    expect((await getEventDeciders({ projectId: w.project }, as(w.avery))).map(p => p.username)).toEqual(['Avery', 'Blake'])
  })

  it('loses its words to an admin alone, for good, and says who took them', async () => {
    const w = await world()
    const e = await addProjectEvent(decision(w.project, { link: 'https://example.com/x' }), as(w.blake))
    expect(await code(removeEventText({ eventId: e.id }, as(w.blake)))).toBe(403)
    expect(await code(removeEventText({ eventId: e.id }, as(w.stranger)))).toBe(404)
    await removeEventText({ eventId: e.id }, as(w.avery))
    expect(await all(w.project, w.blake)).toMatchObject([{ id: e.id, title: null, reason: null, link: null, blanked: { by: 'Avery' }, correctable: false }])
    expect(await code(addProjectEvent(decision(w.project, { replacesId: e.id }), as(w.avery)))).toBe(409)
  })

  it('is read and never added to in a closed project', async () => {
    const w = await world()
    const e = await addProjectEvent(decision(w.project), as(w.avery))
    await prisma.project.update({ where: { id: w.project }, data: { closedAt: new Date() } })
    expect(await getProjectEvents({ projectId: w.project }, as(w.avery))).toMatchObject({ events: [{ id: e.id }], mayAdd: false, mayRemoveText: false })
    expect(await code(addProjectEvent(decision(w.project), as(w.avery)))).toBe(403)
    expect(await code(removeEventText({ eventId: e.id }, as(w.avery)))).toBe(403)
    expect(await code(record(through(w.avery), { projectId: w.project, kind: 'release', title: '0.3' }))).toBe('forbidden')
  })
})

describe('looking for one @SC-2665', () => {
  it('finds words, names and decisions, newest first, and says when there are more', async () => {
    const w = await world()
    await addProjectEvent(decision(w.project, { title: 'Price is 100% settled' }), as(w.avery))
    await addProjectEvent(decision(w.project, { kind: 'RELEASE', title: '0.3 is out', reason: null }), as(w.avery))
    await addProjectEvent(decision(w.project, { title: 'Ship on Monday', decidedById: w.blake }), as(w.avery))
    const found = async (q: object) => (await all(w.project, w.avery, q)).map(e => e.title)
    expect(await found({})).toEqual(['Ship on Monday', '0.3 is out', 'Price is 100% settled'])
    expect(await found({ decisions: true })).toEqual(['Ship on Monday', 'Price is 100% settled'])
    expect(await found({ search: 'MONDAY' })).toEqual(['Ship on Monday'])
    expect(await found({ search: 'blake' })).toEqual(['Ship on Monday'])
    // A percent sign is a character to look for, not "anything".
    expect(await found({ search: '0% s' })).toEqual(['Price is 100% settled'])
    expect(await found({ search: '%' })).toEqual(['Price is 100% settled'])
    expect(await getProjectEvents({ projectId: w.project, take: 2 }, as(w.avery))).toMatchObject({ more: true, events: [{}, {}] })
  })
})

describe('through a connection @SC-2665', () => {
  it("says who decided and that the connection recorded it, and tells its person's decision from its own", async () => {
    const w = await world()
    const base = { projectId: w.project, kind: 'decision', title: 'Macs come first', reason: 'Most of us use one.' }
    await record(through(w.avery), { ...base, decidedBy: 'person' })
    await record(through(w.avery), { ...base, decidedBy: 'me' })
    await record(through(w.avery), { ...base, decidedBy: w.blake })
    expect((await all(w.project, w.blake)).map(e => [e.decidedBy, e.by])).toEqual([['You', 'Codex, for Avery'], [null, 'Codex, for Avery'], ['Avery', 'Codex']])
    const [, its] = (await list(through(w.avery), { projectId: w.project })).events
    expect(its).toMatchObject({ kind: 'decision', decidedBy: 'Codex, for Avery' })
    // A person corrects what the agent decided: it is still the agent's decision.
    expect(await addProjectEvent(decision(w.project, { replacesId: its!.id }), as(w.blake))).toMatchObject({ decidedBy: 'Codex, for Avery', by: 'You' })
  })

  it('refuses a decision with no decider, a stranger as one, another project, a Planner and a run', async () => {
    const w = await world()
    const base = { projectId: w.project, kind: 'decision', title: 'Macs come first', reason: 'Most of us use one.' }
    expect(await code(record(through(w.avery), base))).toBe('invalid')
    expect(await code(record(through(w.avery), { ...base, decidedBy: w.stranger }))).toBe('not_found')
    expect(await code(record(through(w.avery, { projectIds: ['another'] }), { ...base, decidedBy: 'me' }))).toBe('forbidden')
    for (const who of [w.planner, w.stranger]) {
      expect(await code(record(through(who), { ...base, decidedBy: 'me' }))).toBe('forbidden')
      expect(await code(list(through(who), { projectId: w.project }))).toBe('forbidden')
    }
    expect(await code(record({ kind: 'run', claims: {} } as never, base))).toBe('forbidden')
    expect(await prisma.projectEvent.count()).toBe(0)
  })
})

describe('what Agenthix adds itself @SC-2665', () => {
  it('a milestone made, moved and released; not one renamed, reopened or deleted', async () => {
    const w = await world()
    const actor = personActor(w.avery, 'Codex')
    const m = await createMilestone({ projectId: w.project, name: 'Launch', date: '2027-01-14' }, actor)
    await updateMilestone({ milestoneId: m.id, name: 'Spring launch' }, actor)
    await updateMilestone({ milestoneId: m.id, date: '2027-01-14' }, actor)
    await updateMilestone({ milestoneId: m.id, date: '2027-01-22' }, actor)
    await releaseMilestone(m.id, w.avery, actor)
    await reopenMilestone(m.id, actor)
    expect(await kinds(w.project)).toEqual(['MILESTONE_CREATED', 'MILESTONE_MOVED', 'MILESTONE_RELEASED'])
    expect((await all(w.project, w.blake))[1]).toMatchObject({ title: 'Spring launch', from: '2027-01-14', to: '2027-01-22', by: 'Codex, for Avery', open: { what: 'milestone' } })
    await deleteMilestone(m.id)
    expect((await all(w.project, w.blake)).map(e => [e.title, e.open])).toEqual([['Spring launch', null], ['Spring launch', null], ['Launch', null]])
  })

  it('a sprint started and finished, by whoever did it', async () => {
    const w = await world()
    await startSprints(w.project, { startDate: new Date('2026-12-21'), days: 14 }, personActor(w.avery))
    await finishProjectSprint(w.project, 'none', personActor(w.blake))
    await startProjectSprint(w.project, undefined, personActor(w.blake))
    expect((await all(w.project, w.avery)).map(e => [e.kind, e.title, e.by])).toEqual([
      ['SPRINT_STARTED', 'Sprint 2', 'Blake'], ['SPRINT_FINISHED', 'Sprint 1', 'Blake'], ['SPRINT_STARTED', 'Sprint 1', 'You'],
    ])
  })

  it('who joins and leaves, not a change of role or a repeat', async () => {
    const w = await world()
    await addProjectMember({ projectId: w.project, userId: w.stranger }, as(w.avery))
    await addProjectMember({ projectId: w.project, userId: w.stranger }, as(w.avery))
    await setProjectMemberRole({ projectId: w.project, userId: w.stranger, role: 'VIEWER' }, as(w.avery))
    await removeProjectMember({ projectId: w.project, userId: w.stranger, openTasks: { kind: 'wait' } }, as(w.avery))
    await leaveProject({ projectId: w.project }, as(w.blake))
    expect((await all(w.project, w.avery)).map(e => [e.kind, e.people, e.bySelf])).toEqual([['PEOPLE_REMOVED', ['Blake'], true], ['PEOPLE_REMOVED', ['Sol'], false], ['PEOPLE_ADDED', ['Sol'], false]])
  })

  it('an organisation admin who takes the project over', async () => {
    const w = await world()
    const boss = await createUserWithRole('ADMIN', { displayName: 'Robin' })
    await takeOverProject({ projectId: w.project }, as(boss.id))
    expect(await all(w.project, w.avery)).toMatchObject([{ kind: 'PEOPLE_ADDED', by: 'Robin', bySelf: true, tookOver: true }])
  })

  it('an agent added once and removed once', async () => {
    const w = await world()
    const agent = await createAgent({ name: 'Quill' })
    for (let i = 0; i < 2; i++) await addAgentToProject({ projectId: w.project, agentId: agent.id }, personActor(w.avery))
    for (let i = 0; i < 2; i++) await removeAgentFromProject({ projectId: w.project, agentId: agent.id, openTasksTo: null, newDefaultAgentId: null }, personActor(w.avery))
    expect((await all(w.project, w.avery)).map(e => [e.kind, e.agents])).toEqual([['AGENTS_REMOVED', ['Quill']], ['AGENTS_ADDED', ['Quill']]])
  })

  it('a change of lead, only when it is one', async () => {
    const w = await world()
    for (const userId of [w.blake, w.blake, null, null]) await setProjectLead({ projectId: w.project, userId }, as(w.avery))
    expect((await all(w.project, w.avery)).map(e => [e.kind, e.people])).toEqual([['LEAD_CHANGED', []], ['LEAD_CHANGED', ['Blake']]])
  })
})
