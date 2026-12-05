/**
 * The places' list panels are built from access now (navigation spec R3; places.md §4, L10–L13; panel-slot.md T11),
 * in the spaces proof's organisation: a space admin (Sam), a space member (Mo), a guest in one project (Dana), someone
 * in neither (Ari), an org admin (Robin), and the auditor, in three of Finance's four projects. Every person is given
 * an open row for every item, as if each had opened it once and lost access since; each list must name only what
 * that person can see now.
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

import type { ListPlaceItem, RecentKindName } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createTestTask, joinProjectAs, taskTypeOf } from '../../../test/factories'
import { makeBoard } from '../../../projects/__tests__/projectsHarness'
import { proofWorld, type ProofWorld } from '../../../spaces/__tests__/spacesProofWorld'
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

type User = ProofWorld['people']['sam']

const list = async (u: User, kind: RecentKindName, extra: { cursor?: string | null; limit?: number } = {}) =>
  getPanelList({ kind, ...extra }, as(u))
const names = (items: ListPlaceItem[]) => items.map(i => i.name).sort()

/** Each of Finance's projects gets a board, a routine, and the world's tasks; every person an open row for each. */
async function world() {
  const w = await proofWorld()
  const { ops, launch, handbook, supplier } = w.projects
  const boards: Array<{ id: string }> = []
  const routines: Array<{ id: string }> = []
  for (const p of [ops, launch, handbook, supplier]) {
    boards.push(await makeBoard(p.id, { name: `${p.name} board` }))
    routines.push(await prisma.routine.create({ data: { projectId: p.id, title: `${p.name} routine`, cron: '0 9 * * 1', timezone: 'UTC', onBehalfOfUserId: w.people.auditor.id } }))
  }
  const tasks = await prisma.task.findMany({ select: { id: true } })
  const everyone = Object.values(w.people)
  const items: Record<string, string[]> = {
    BOARD: boards.map(b => b.id), ROUTINE: routines.map(r => r.id), TASK: tasks.map(t => t.id),
    PROJECT: [ops, launch, handbook, supplier].map(p => p.id), WORKROOM: [ops, launch, handbook, supplier].map(p => p.id),
    SPACE: [w.spaces.finance.id, w.spaces.shop.id],
  }
  let minute = 0
  for (const person of everyone) {
    for (const [kind, ids] of Object.entries(items)) {
      for (const itemId of ids) {
        minute += 1
        await prisma.recentOpen.create({ data: { userId: person.id, kind: kind as RecentKindName, itemId, openedAt: new Date(Date.UTC(2026, 11, 1, 0, minute)) } })
      }
    }
  }
  return w
}

describe('a list panel names only what its viewer can see now (R3, L13)', { timeout: 60_000 }, () => {
  it('Boards, Routines and Workrooms: only the projects each person is in, whatever rows they hold', async () => {
    const w = await world()
    const { sam, mo, dana, ari, robin, auditor } = w.people
    const expected: Array<[User, string[]]> = [
      [sam, []], [mo, ['Finance operations']], [dana, ['Supplier review']], [ari, []], [robin, []],
      [auditor, ['Expense handbook', 'Launch costing', 'Supplier review']],
    ]
    for (const [who, projects] of expected) {
      expect(names((await list(who, 'BOARD')).recent), who.id).toEqual(projects.map(p => `${p} board`))
      expect(names((await list(who, 'ROUTINE')).recent), who.id).toEqual(projects.map(p => `${p} routine`))
      // Only Expense handbook and Supplier review have agents, so only they have a Workroom.
      expect(names((await list(who, 'WORKROOM')).recent), who.id).toEqual(projects.filter(p => p === 'Expense handbook' || p === 'Supplier review'))
    }
  })

  it('Projects: every project the person may see listed, an open one included; a private one only for its members', async () => {
    const w = await world()
    const { sam, dana, ari, robin } = w.people
    // Expense handbook is open to the organisation; Launch costing to Finance's people.
    expect(names((await list(sam, 'PROJECT')).recent)).toEqual(['Expense handbook', 'Launch costing'])
    expect(names((await list(dana, 'PROJECT')).recent)).toEqual(['Expense handbook', 'Supplier review'])
    expect(names((await list(ari, 'PROJECT')).recent)).toEqual(['Expense handbook'])
    expect(names((await list(robin, 'PROJECT')).recent)).toEqual(['Expense handbook'])
  })

  it('Your tasks: only the person\'s own, even of a project they are in', async () => {
    const w = await world()
    const { dana, auditor } = w.people
    const supplier = w.projects.supplier
    const hers = await createTestTask({ data: { title: 'Dana\'s check', projectId: supplier.id, number: 9, typeId: await taskTypeOf(supplier.id), onBehalfOfUserId: dana.id } })
    await recordOpen({ kind: 'TASK', itemId: hers.id }, as(dana))
    expect(names((await list(dana, 'TASK')).recent)).toEqual(['Dana\'s check'])
    expect(names((await list(auditor, 'TASK')).recent)).toEqual(['Visible task 1', 'Visible task 2', 'Visible task 3'])
  })

  it('a project left drops out of every list, and comes back with the person', async () => {
    const w = await world()
    const { dana } = w.people
    await prisma.projectMember.deleteMany({ where: { projectId: w.projects.supplier.id, userId: dana.id } })
    for (const kind of ['BOARD', 'ROUTINE', 'WORKROOM', 'PROJECT'] as const) {
      expect(names((await list(dana, kind)).recent).filter(n => n.startsWith('Supplier')), kind).toEqual([])
    }
    await joinProjectAs(w.projects.supplier.id, dana.id, 'MEMBER')
    expect(names((await list(dana, 'BOARD')).recent)).toEqual(['Supplier review board'])
  })

  it('Spaces: team spaces only; Your space is never recorded', async () => {
    const w = await world()
    const { ari, dana } = w.people
    expect(names((await list(ari, 'SPACE')).recent)).toEqual(['Finance', 'Shop'])
    const yours = await prisma.space.upsert({
      where: { personOwnerId: dana.id }, update: {}, create: { name: 'Your space', key: `person-${dana.id}`, kind: 'PERSON', personOwnerId: dana.id },
    })
    await recordOpen({ kind: 'SPACE', itemId: yours.id }, as(dana))
    expect(await prisma.recentOpen.count({ where: { userId: dana.id, itemId: yours.id } })).toBe(0)
  })
})

describe('recordOpen', { timeout: 60_000 }, () => {
  it('records what the person can see, moving it to the top, and refuses quietly what they can\'t', async () => {
    const w = await world()
    const { robin, dana } = w.people
    await prisma.recentOpen.deleteMany({})
    const hidden = await makeBoard(w.projects.ops.id, { name: 'Ops board two' })
    await expect(recordOpen({ kind: 'BOARD', itemId: hidden.id }, as(robin))).resolves.toBeUndefined()
    await expect(recordOpen({ kind: 'BOARD', itemId: 'no-such-board' }, as(robin))).resolves.toBeUndefined()
    await expect(recordOpen({ kind: 'TASK', itemId: (await prisma.task.findFirstOrThrow({ where: { projectId: w.projects.ops.id } })).id }, as(dana))).resolves.toBeUndefined()
    expect(await prisma.recentOpen.count()).toBe(0)

    const [a, b] = await prisma.board.findMany({ where: { projectId: w.projects.supplier.id } }).then(async rows => [rows[0]!, await makeBoard(w.projects.supplier.id, { name: 'Second' })])
    await recordOpen({ kind: 'BOARD', itemId: a!.id }, as(dana))
    await recordOpen({ kind: 'BOARD', itemId: b!.id }, as(dana))
    await recordOpen({ kind: 'BOARD', itemId: a!.id }, as(dana))
    expect((await list(dana, 'BOARD')).recent.map(i => i.id)).toEqual([a!.id, b!.id])
    expect(await prisma.recentOpen.count({ where: { userId: dana.id } })).toBe(2)
  })

  it('refuses a workspace on a site that does not answer, and the list names the site rather than listing nothing', async () => {
    const w = await world()
    await recordOpen({ kind: 'WORKSPACE', itemId: 'ws-1' }, as(w.people.dana))
    expect(await prisma.recentOpen.count({ where: { kind: 'WORKSPACE' } })).toBe(0)
    // A row from before the site went quiet: not listed on trust, and the silent site is named.
    await prisma.recentOpen.create({ data: { userId: w.people.dana.id, kind: 'WORKSPACE', itemId: 'ws-1' } })
    const answer = await list(w.people.dana, 'WORKSPACE')
    expect(answer.recent).toEqual([])
    expect(answer.unanswered.length).toBeGreaterThan(0)
  })

  it('refuses an unknown kind and a caller not signed in', async () => {
    await expect(recordOpen({ kind: 'AGENT' as never, itemId: 'x' }, { user: null } as never)).rejects.toMatchObject({ statusCode: 401 })
    const w = await world()
    await expect(recordOpen({ kind: 'AGENT' as never, itemId: 'x' }, as(w.people.dana))).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('Pinned and Recent pages (T11)', { timeout: 60_000 }, () => {
  it('pages Recent newest first to its end, never a pinned one, Pinned on the first page alone in pin order', async () => {
    const w = await world()
    const { auditor } = w.people
    await prisma.recentOpen.deleteMany({ where: { userId: auditor.id, kind: 'BOARD' } })
    const boards: Array<{ id: string }> = []
    for (let i = 0; i < 5; i++) boards.push(await makeBoard(w.projects.handbook.id, { name: `Page board ${i}` }))
    for (const [i, b] of boards.entries()) {
      await prisma.recentOpen.create({ data: { userId: auditor.id, kind: 'BOARD', itemId: b.id, openedAt: new Date(Date.UTC(2026, 11, 2, i)) } })
    }
    await pinItem({ kind: 'BOARD', itemId: boards[3]!.id }, as(auditor))
    await pinItem({ kind: 'BOARD', itemId: boards[0]!.id }, as(auditor))

    const first = await list(auditor, 'BOARD', { limit: 2 })
    expect(first.pinned.map(i => i.name)).toEqual(['Page board 3', 'Page board 0'])
    expect(first.recent.map(i => i.name)).toEqual(['Page board 4', 'Page board 2'])
    const second = await list(auditor, 'BOARD', { limit: 2, cursor: first.nextCursor })
    expect(second.pinned).toEqual([])
    expect(second.recent.map(i => i.name)).toEqual(['Page board 1'])
    expect(second.nextCursor).toBeNull()
    expect(first.recent[0]).toMatchObject({ projectKey: 'EXPH', projectName: 'Expense handbook', openedAt: '2026-12-02T04:00:00.000Z' })
  })

  it('a page is never short for rows the viewer can no longer see', async () => {
    const w = await world()
    const { dana } = w.people
    await prisma.recentOpen.deleteMany({ where: { userId: dana.id, kind: 'BOARD' } })
    for (let i = 0; i < 6; i++) {
      const project = i % 2 === 0 ? w.projects.ops : w.projects.supplier
      const b = await makeBoard(project.id, { name: `Mixed ${i}` })
      await prisma.recentOpen.create({ data: { userId: dana.id, kind: 'BOARD', itemId: b.id, openedAt: new Date(Date.UTC(2026, 11, 3, i)) } })
    }
    const page = await list(dana, 'BOARD', { limit: 3 })
    expect(page.recent.map(i => i.name)).toEqual(['Mixed 5', 'Mixed 3', 'Mixed 1'])
    expect(page.nextCursor).toBeNull()
  })

  it('a pin of a new kind is checked first, then shown in Pinned and in getPins with its address', async () => {
    const w = await world()
    const { dana, robin } = w.people
    const task = await prisma.task.findFirstOrThrow({ where: { projectId: w.projects.supplier.id }, include: { project: true } })
    await expect(pinItem({ kind: 'TASK', itemId: task.id }, as(robin))).rejects.toMatchObject({ statusCode: 404 })
    await pinItem({ kind: 'TASK', itemId: task.id }, as(dana))
    // The auditor's task: Dana may open it, so she may pin it, though Your tasks lists only her own.
    expect((await list(dana, 'TASK')).pinned.map(i => i.id)).toEqual([task.id])
    expect(await getPins(undefined as never, as(dana))).toEqual([
      expect.objectContaining({ kind: 'TASK', itemId: task.id, href: `/tasks/${task.project.key}-${task.number}` }),
    ])
    const routine = await prisma.routine.findFirstOrThrow({ where: { projectId: w.projects.ops.id } })
    await expect(pinItem({ kind: 'ROUTINE', itemId: routine.id }, as(dana))).rejects.toMatchObject({ statusCode: 404 })
    await expect(pinItem({ kind: 'WORKROOM', itemId: w.projects.launch.id }, as(w.people.auditor))).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('findInPlace', { timeout: 60_000 }, () => {
  it('searches by name over what the place lists for the viewer, A to Z, page by page', async () => {
    const w = await world()
    const { auditor, dana, robin } = w.people
    const first = await findInPlace({ kind: 'BOARD', text: 'BOARD', limit: 2 }, as(auditor))
    expect(first.items.map(i => i.name)).toEqual(['Expense handbook board', 'Launch costing board'])
    const rest = await findInPlace({ kind: 'BOARD', text: 'board', limit: 2, cursor: first.nextCursor }, as(auditor))
    expect(rest.items.map(i => i.name)).toEqual(['Supplier review board'])
    expect(rest.nextCursor).toBeNull()
    expect((await findInPlace({ kind: 'BOARD', text: 'board' }, as(dana))).items.map(i => i.name)).toEqual(['Supplier review board'])
    expect((await findInPlace({ kind: 'ROUTINE', text: 'routine' }, as(robin))).items).toEqual([])
    expect((await findInPlace({ kind: 'PROJECT', text: 'e' }, as(robin))).items.map(i => i.name)).toEqual(['Expense handbook'])
  })

  it('refuses empty text and a cursor it did not give', async () => {
    const w = await world()
    await expect(findInPlace({ kind: 'BOARD', text: '  ' }, as(w.people.dana))).rejects.toMatchObject({ statusCode: 400 })
    await expect(findInPlace({ kind: 'BOARD', text: 'b', cursor: 'nonsense' }, as(w.people.dana))).rejects.toMatchObject({ statusCode: 400 })
  })
})
