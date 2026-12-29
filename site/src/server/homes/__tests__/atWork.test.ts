import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ going: [] as { id: string; status: string }[], workflows: [] as { id: string }[], back: 0, previews: 0 }))
vi.mock('#db', () => ({ prisma: {
  agentRun: { count: async ({ where }: { where: { status?: unknown } }) => (where.status ? db.going.length : 7), findMany: async () => db.going },
  executorRun: { count: async ({ where }: { where: { state?: unknown } }) => (where.state ? db.workflows.length : 3), findMany: async () => db.workflows },
  branchCopy: { count: async () => db.back, findMany: async () => [{ workspaceId: 'w1' }] },
  livePreview: { count: async () => db.previews },
} }))
const did = vi.hoisted(() => [] as unknown[])
vi.mock('../../../agents/runtime/AgentContainerManager', () => ({ agentContainerManager: { removeContainersFor: async () => { did.push('containers') } } }))
vi.mock('../../../agents/cluster/sweep', () => ({ dropPlace: async () => { did.push('place') } }))
vi.mock('../../../agents/cluster/here', () => ({ hereInCluster: () => ({ api: {}, site: { machine: 'agenthix-2' } }) }))
vi.mock('../../../agents/runtime/AgentEngine', () => ({ agentEngine: { cancelRun: async (...args: unknown[]) => { did.push(['cancel', ...args]) } } }))
vi.mock('../../../agents/runtime/toolGateRuns', () => ({ reachGatePause: (id: string) => { did.push(['now', id]) } }))
vi.mock('../../../executor/run', () => ({ stopRun: async (params: object) => { did.push(['workflow', params]) } }))
vi.mock('../../branches/branchCalls', () => ({ inTurn: async (id: string, work: () => Promise<void>) => { did.push(['git', id]); await work() } }))

import { quiet, stopWork } from '../atWork'

beforeEach(() => {
  did.length = 0
  Object.assign(db, { going: [], workflows: [], back: 0, previews: 0 })
})

it('says what works on a project, and removes its containers once nothing does', async () => {
  Object.assign(db, { going: [{ id: 'r', status: 'RUNNING' }], workflows: [{ id: 'w' }], back: 1, previews: 1 })
  expect(await quiet('p1', false)).toEqual({ busy: true, by: 'run', runs: '7 3' })
  db.going = []
  expect((await quiet('p1', true)).by).toBe('workflow')
  db.workflows = []
  expect((await quiet('p1', false)).by).toBe('preview')
  db.previews = 0
  expect((await quiet('p1', false)).by).toBe('branch')
  expect(did).toEqual([])
})

it('once its work was stopped, waits for no branch to be brought back, only for what Git still does', async () => {
  Object.assign(db, { back: 1, previews: 1 })
  expect(await quiet('p1', true)).toEqual({ busy: false, runs: '7 3' })
  expect(did).toEqual(['containers', ['git', 'w1'], 'place'])
})

it('stops runs as paused by the move, those that wait first, and workflows', async () => {
  db.going = [{ id: 'r1', status: 'RUNNING' }, { id: 'r2', status: 'PENDING' }]
  db.workflows = [{ id: 'w1' }]
  await stopWork('p1')
  const by = 'the move of its files to another machine'
  expect(did).toEqual([['cancel', 'r2', 'paused', by], ['now', 'r2'], ['cancel', 'r1', 'paused', by], ['now', 'r1'], ['workflow', { runId: 'w1', reason: 'stopped' }]])
})
