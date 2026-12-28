/**
 * A connected agent says how its work goes (Home and Questions spec, R2 to R4, O13), against the real test database: only on its own
 * task or one nobody's agent has, seen by who sees the work, and gone with it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { REPORT_QUIET_MS } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { assignAgent, makeTask } from '../../__tests__/projectsHarness'
import { callOperation } from '../../../server/controlplane/operations'
import { getTaskDetailsOp } from '../../../server/controlplane/taskOps'
import type { CallerContext } from '../../../server/controlplane/types'
import type { ConnectionGroup } from '../../../shared/connections'
import { updateTask } from '../../actions'
import { getTask } from '../../queries'
import { releaseConnection } from '../assign'

const as = (id: string) => ({ user: { id }, entities: { Task: prisma.task, Agent: prisma.agent, Project: prisma.project } }) as never
let avery: string, blake: string, viewer: string, project: string, writer: string

const through = (id: string, userId: string, name: string): CallerContext => ({
  kind: 'connection', connection: { connectionId: id, name, userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['read', 'change_tasks']), projectIds: null },
})
const claude = () => through('c1', avery, 'Claude Code'), codex = () => through('c2', blake, 'Codex')
const report = (ctx: CallerContext, args: Record<string, unknown>) => callOperation('report_work', ctx, args) as Promise<{ note?: string; next: string }>
const row = (id: string) => prisma.task.findUniqueOrThrow({ where: { id } })
const task = (over: Record<string, unknown> = {}) => makeTask(project, { onBehalfOfUserId: avery, ...over })
const NONE = { reportedState: null, reportedWhere: null, reportedLink: null, reportedAt: null }

beforeEach(async () => {
  ;[avery, blake, viewer] = (await Promise.all(['Avery', 'Blake', 'Vic'].map(displayName => createUserWithRole('MEMBER', { displayName })))).map(u => u!.id) as [string, string, string]
  project = (await createProject({ accessLevel: 'PRIVATE' })).id
  for (const id of [avery, blake]) await joinProjectAs(project, id, 'MEMBER')
  await joinProjectAs(project, viewer, 'VIEWER')
  writer = (await createAgent({ name: 'Writer' })).id
  await assignAgent(project, writer)
  for (const [id, userId, name] of [['c1', avery, 'Claude Code'], ['c2', blake, 'Codex']] as const) {
    await prisma.personConnection.create({ data: { id, userId, name, tokenHash: `hash-${id}`, tokenPrefix: 'ahx_', canChangeTasks: true, expiresAt: new Date(Date.now() + 86_400_000) } })
  }
})

describe('a report @SC-2663', () => {
  it('makes it the agent of a task nobody’s agent has, moves nothing, and reminds it to', async () => {
    const t = await task({ state: 'TODO' })
    const said = await report(claude(), { taskId: t.id, state: 'running', where: ' Avery’s laptop ', link: 'https://claude.ai/code/x' })
    expect(said).toMatchObject({ note: expect.stringContaining('You are now'), next: expect.stringContaining('In progress') })
    expect(await row(t.id)).toMatchObject({
      state: 'TODO', runState: 'RUN_NONE', executionState: 'NOT_STARTED', onBehalfOfUserId: avery, assignedConnectionId: 'c1',
      reportedState: 'RUNNING', reportedWhere: 'Avery’s laptop', reportedLink: 'https://claude.ai/code/x',
    })
    expect(await prisma.taskActivity.count({ where: { taskId: t.id, kind: 'ASSIGNED' } })).toBe(1)
    // The next is of the same work: where it said nothing of the place, there is none, and Activity gets no line.
    expect(await report(claude(), { taskId: t.id, state: 'needs_you' })).not.toHaveProperty('note')
    expect(await row(t.id)).toMatchObject({ reportedState: 'NEEDS_YOU', reportedWhere: null, reportedLink: null })
    expect(await prisma.taskActivity.count({ where: { taskId: t.id, kind: 'ASSIGNED' } })).toBe(1)
  })

  it('is refused on a task another agent has, saying who, and changes nothing', async () => {
    const theirs = await task({ assignedAgentId: writer }), codexs = await task()
    await report(codex(), { taskId: codexs.id, state: 'running' })
    await expect(report(claude(), { taskId: theirs.id, state: 'running' })).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('Writer is this task’s agent') })
    await expect(report(claude(), { taskId: codexs.id, state: 'running' })).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('Codex, for Blake, is this task’s agent') })
    expect(await row(theirs.id)).toMatchObject({ assignedAgentId: writer, ...NONE })
    expect(await row(codexs.id)).toMatchObject({ assignedConnectionId: 'c2', reportedState: 'RUNNING' })
  })

  it.each([
    ['work on a done task', { state: 'DONE' }, { state: 'running' }],
    ['work on an archived one', { archived: true }, { state: 'running' }],
    ['a stop of work it never had', {}, { state: 'stopped' }],
    ['a link that is no web address', {}, { state: 'running', link: 'javascript:alert(1)' }],
    ['a place longer than a few words', {}, { state: 'running', where: 'x'.repeat(101) }],
    ['a state there is none of', {}, { state: 'finished' }],
  ])('refuses %s', async (_what, over, args) => {
    const t = await task(over)
    await expect(report(claude(), { taskId: t.id, ...args })).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('Nothing was recorded') })
    expect(await row(t.id)).toMatchObject({ assignedConnectionId: null, ...NONE })
  })

  it('is a connection’s alone', async () => {
    const t = await task({ assignedAgentId: writer })
    const run = { kind: 'run', claims: { agentId: writer, sessionId: 's1', taskId: t.id, projectId: project } } as unknown as CallerContext
    await expect(report(run, { taskId: t.id, state: 'running' })).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('what it said @SC-2663', () => {
  const shown = async (taskId: string, who: string) => (await getTask({ taskId }, as(who)))?.connectedAgent
  it('is shown to who sees the work, and to a Viewer only whose agent it is', async () => {
    const t = await task()
    await report(claude(), { taskId: t.id, state: 'running', where: 'A laptop' })
    expect(await shown(t.id, blake)).toMatchObject({ via: 'Claude Code', report: { state: 'RUNNING', where: 'A laptop', link: null } })
    expect(await shown(t.id, viewer)).toEqual({ userId: avery, name: 'Avery', via: 'Claude Code' })
    expect(await getTaskDetailsOp(codex(), { taskId: t.id })).toMatchObject({ connectedAgent: { reported: { state: 'running' } } })
    await prisma.task.update({ where: { id: t.id }, data: { reportedAt: new Date(Date.now() - REPORT_QUIET_MS) } })
    expect(await getTaskDetailsOp(codex(), { taskId: t.id })).toMatchObject({ connectedAgent: { reported: { quiet: true } } })
    await prisma.task.update({ where: { id: t.id }, data: { state: 'DONE' } })
    expect(await shown(t.id, blake)).not.toHaveProperty('report')
  })

  it('goes when the agent is changed, and when its connection is revoked', async () => {
    const [a, b] = [await task(), await task()]
    for (const t of [a, b]) await report(claude(), { taskId: t.id, state: 'running', where: 'A laptop', link: 'https://claude.ai/code/x' })
    await updateTask({ taskId: a.id, assignedAgentId: writer }, as(blake))
    expect(await row(a.id)).toMatchObject({ assignedAgentId: writer, assignedConnectionId: null, ...NONE })
    await releaseConnection('c1')
    expect(await row(b.id)).toMatchObject({ assignedConnectionId: null, ...NONE })
  })
})
