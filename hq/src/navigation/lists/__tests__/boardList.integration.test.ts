/**
 * The built-in boards (Task state, Execution) in the Boards list panel (navigation, places.md §4, L12): each is one
 * item, `<projectId>:<key>`, recorded, pinned and found under its project's access, as a saved board is.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../../sites/channel', async () => {
  const { ChannelRequestFailed } = await vi.importActual<typeof import('../../../sites/channel/pendingRequests')>('../../../sites/channel/pendingRequests')
  return { siteChannelRegistry: channel, ChannelRequestFailed }
})
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { proofWorld } from '../../../spaces/__tests__/spacesProofWorld'
import { as } from '../../../spaces/__tests__/spacesProofEntries'
import { findInPlace, getPanelList, recordOpen } from '../listOperations'
import { pinItem } from '../../../pins/actions'
import { getPins } from '../../../pins/queries'

beforeEach(() => {
  channel.isOnline.mockReset().mockReturnValue(false)
  channel.request.mockReset().mockImplementation(async () => {
    const { ChannelRequestFailed } = await import('../../../sites/channel/pendingRequests')
    throw new ChannelRequestFailed('The site is offline', 'offline')
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('built-in boards in the Boards panel', { timeout: 60_000 }, () => {
  it('records, lists and pins one under its project\'s access, and refuses one of a project the person is not in', async () => {
    const w = await proofWorld()
    const { dana, robin } = w.people
    const state = `${w.projects.supplier.id}:state`
    await recordOpen({ kind: 'BOARD', itemId: state }, as(robin))
    await recordOpen({ kind: 'BOARD', itemId: `${w.projects.supplier.id}:nope` }, as(dana))
    expect(await prisma.recentOpen.count()).toBe(0)

    await recordOpen({ kind: 'BOARD', itemId: state }, as(dana))
    await recordOpen({ kind: 'BOARD', itemId: `${w.projects.supplier.id}:execution` }, as(dana))
    // Opened after Task state, whatever the clock's resolution.
    await prisma.recentOpen.updateMany({ where: { itemId: `${w.projects.supplier.id}:execution` }, data: { openedAt: new Date(Date.now() + 60_000) } })
    expect((await getPanelList({ kind: 'BOARD' }, as(dana))).recent).toEqual([
      expect.objectContaining({ id: `${w.projects.supplier.id}:execution`, name: 'Execution', projectKey: 'SUPR', href: '/projects/SUPR?tool=boards&board=execution' }),
      expect.objectContaining({ id: state, name: 'Task state', projectKey: 'SUPR', projectName: 'Supplier review', href: '/projects/SUPR?tool=boards&board=state' }),
    ])

    await expect(pinItem({ kind: 'BOARD', itemId: state }, as(robin))).rejects.toMatchObject({ statusCode: 404 })
    await pinItem({ kind: 'BOARD', itemId: state }, as(dana))
    const list = await getPanelList({ kind: 'BOARD' }, as(dana))
    expect(list.pinned.map(i => i.id)).toEqual([state])
    expect(list.recent.map(i => i.id)).toEqual([`${w.projects.supplier.id}:execution`])
    expect(await getPins(undefined as never, as(dana))).toEqual([
      expect.objectContaining({ kind: 'BOARD', itemId: state, name: 'Task state', href: '/projects/SUPR/boards/state' }),
    ])

    // A project left: the board drops out of Recent and Pinned, and comes back with the person.
    await prisma.projectMember.deleteMany({ where: { projectId: w.projects.supplier.id, userId: dana.id } })
    const gone = await getPanelList({ kind: 'BOARD' }, as(dana))
    expect([...gone.pinned, ...gone.recent]).toEqual([])
  })

  it('Find lists each project\'s built-in board A to Z, beside saved ones, only for the projects the person is in', async () => {
    const w = await proofWorld()
    const { auditor, dana, robin } = w.people
    const found = await findInPlace({ kind: 'BOARD', text: 'task STATE' }, as(auditor))
    expect(found.items.map(i => [i.name, i.projectKey]).sort()).toEqual([['Task state', 'EXPH'], ['Task state', 'LAUN'], ['Task state', 'SUPR']])
    const first = await findInPlace({ kind: 'BOARD', text: 'state', limit: 2 }, as(auditor))
    const rest = await findInPlace({ kind: 'BOARD', text: 'state', limit: 2, cursor: first.nextCursor }, as(auditor))
    expect(new Set([...first.items, ...rest.items].map(i => i.id)).size).toBe(3)
    expect(rest.nextCursor).toBeNull()
    expect((await findInPlace({ kind: 'BOARD', text: 'execution' }, as(dana))).items.map(i => i.projectKey)).toEqual(['SUPR'])
    expect((await findInPlace({ kind: 'BOARD', text: 'state' }, as(robin))).items).toEqual([])
  })
})
