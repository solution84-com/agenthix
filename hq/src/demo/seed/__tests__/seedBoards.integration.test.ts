import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDemoSeed } from '@agenthix/core'
import { prisma } from '../../../test/db'

// The sample's boards on the real test database, read back as the Boards panel reads them: one sample person's list is
// longer than the panel loads at a time, and a visitor's is as empty as it was.

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../sites/channel', async () => {
  const { ChannelRequestFailed } = await vi.importActual<typeof import('../../../sites/channel/pendingRequests')>('../../../sites/channel/pendingRequests')
  return { siteChannelRegistry: { isOnline: () => false, request: async () => { throw new ChannelRequestFailed('The site is offline', 'offline') } }, ChannelRequestFailed }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { seedHqDemo } from '../index'
import { hqSeedDeps } from '../deps'
import { getPanelList } from '../../../navigation/lists/listOperations'
import { shareTheSample } from '../../enter/sampleShare'
import { setDemoModeForTests } from '../../demoMode'
import { createAgent, createUserWithRole, ensureExecutionSite } from '../../../test/factories'

const REPO_DEMO = path.resolve(import.meta.dirname, '../../../../../demo')

beforeEach(() => setDemoModeForTests(true))
afterEach(() => setDemoModeForTests(null))

type Context = Parameters<typeof getPanelList>[1]
const as = (id: string) => ({ user: { id } }) as Context

describe('the sample\'s boards @SC-1977', { timeout: 60_000 }, () => {
  it('fill two pages of one person\'s Boards panel, and none of a visitor\'s', async () => {
    const seed = await loadDemoSeed(REPO_DEMO, { list: dir => readdir(dir), read: file => readFile(file, 'utf8') })
    const site = await ensureExecutionSite()
    // Both are there before the seed runs, which fills the organisation in.
    await prisma.org.create({ data: { name: 'Organisation' } })
    const kernel = await createAgent()
    await prisma.$transaction(tx => seedHqDemo(tx, seed, { siteId: site.id, siteLogicalId: site.siteId, kernelId: kernel.id }, hqSeedDeps(new Date())), { timeout: 60_000 })

    const sam = as(seed.organisation.people.find(p => p.key === 'sam')!.id)
    const first = await getPanelList({ kind: 'BOARD' }, sam)
    expect(first.recent).toHaveLength(30)
    expect(first.recent[0]).toMatchObject({ name: 'Launch plan', projectKey: 'WEB' })
    expect(first.nextCursor).toBeTruthy()
    const second = await getPanelList({ kind: 'BOARD', cursor: first.nextCursor! }, sam)
    expect(second.recent).toHaveLength(seed.organisation.boardOpens[0]!.boards.length - 30)
    expect(second.nextCursor).toBeNull()

    const visitor = await createUserWithRole('MEMBER')
    await prisma.$transaction(tx => shareTheSample(tx, visitor.id))
    expect((await getPanelList({ kind: 'BOARD' }, as(visitor.id))).recent).toEqual([])
    const seen = await prisma.board.count({ where: { project: { members: { some: { userId: visitor.id } } } } })
    expect(seen).toBe(1)
  })
})
