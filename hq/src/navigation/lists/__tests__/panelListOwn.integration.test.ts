/**
 * The places' list panels for what is the person's own (navigation, places.md L13; R3): Your space and a person's own
 * projects list only for them, whatever rows anyone else holds; Your artefacts lists by the one reading rule, and an
 * artefact is pinned only by someone who may read it; a client on 1.10 is sent no pin of a kind it does not know.
 */
import { createHash } from 'node:crypto'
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

import type { RecentKindName } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createConversation, createUserWithRole } from '../../../test/factories'
import { proofWorld, addDanasProjects } from '../../../spaces/__tests__/spacesProofWorld'
import { as } from '../../../spaces/__tests__/spacesProofEntries'
import { withStatedClientVersion } from '../../../server/clientScope'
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

const html = Buffer.from('<h1>Plan</h1>')

async function shownIn(conversationId: string, person: string, id: string) {
  return prisma.conversationArtefact.create({
    data: {
      id, conversationId, sourcePlaces: [`person:${person}`], title: id, kind: 'page', entry: 'index.html',
      madeInPlace: `person:${person}`, contentId: `${id}_00000001`, publishedAt: new Date(), firstShownAt: new Date(), shownAfterSeq: 0,
      files: [{ path: 'index.html', size: html.length, sha256: createHash('sha256').update(html).digest('hex') }],
    },
  })
}

describe('Your space and a person\'s own projects (R3)', { timeout: 60_000 }, () => {
  it('lists their routines, tasks and Your space\'s Workroom only for their owner, whatever rows anyone holds', async () => {
    const w = await proofWorld()
    const [personal, talk] = await addDanasProjects(w)
    const routines = await prisma.routine.findMany({ where: { projectId: { in: [personal!.id, talk!.id] } }, select: { id: true } })
    const tasks = await prisma.task.findMany({ where: { projectId: { in: [personal!.id, talk!.id] } }, select: { id: true } })
    const items: Array<[RecentKindName, string]> = [
      ...routines.map(r => ['ROUTINE', r.id] as [RecentKindName, string]), ...tasks.map(t => ['TASK', t.id] as [RecentKindName, string]),
      ['WORKROOM', personal!.id], ['WORKROOM', talk!.id], ['PROJECT', personal!.id], ['PROJECT', talk!.id],
    ]
    for (const person of Object.values(w.people)) {
      for (const [kind, itemId] of items) await prisma.recentOpen.create({ data: { userId: person.id, kind, itemId } })
    }
    // The world pins each of Dana's projects for her; a pinned one is never in Recent, so Recent is read unpinned first.
    await prisma.pin.deleteMany({ where: { userId: w.people.dana.id, kind: 'PROJECT' } })
    for (const person of Object.values(w.people)) {
      const mine = person.id === w.people.dana.id
      const count = async (kind: RecentKindName) => (await getPanelList({ kind }, as(person))).recent.length
      expect(await count('ROUTINE'), person.id).toBe(mine ? routines.length : 0)
      expect(await count('TASK'), person.id).toBe(mine ? tasks.length : 0)
      // Your space's Workroom is its Runs; a personal project that is not Your space has none in the panel.
      expect(await count('WORKROOM'), person.id).toBe(mine ? 1 : 0)
      // Your space's own project is never one of Projects' items, as in the project switcher; her other one is.
      expect(await count('PROJECT'), person.id).toBe(mine ? 1 : 0)
    }
    expect((await getPanelList({ kind: 'PROJECT' }, as(w.people.dana))).recent.map(i => i.id)).toEqual([talk!.id])
    expect((await findInPlace({ kind: 'PROJECT', text: 'Zephyrquill' }, as(w.people.dana))).items.map(i => i.id)).toEqual([talk!.id])
    await prisma.pin.createMany({ data: [personal!, talk!].map((p, position) => ({ userId: w.people.dana.id, kind: 'PROJECT' as const, itemId: p.id, position })) })
    expect((await getPanelList({ kind: 'PROJECT' }, as(w.people.dana))).pinned.map(i => i.id)).toEqual([talk!.id])
    await prisma.recentOpen.deleteMany({ where: { userId: w.people.dana.id, kind: 'PROJECT' } })
    await recordOpen({ kind: 'PROJECT', itemId: personal!.id }, as(w.people.dana))
    expect(await prisma.recentOpen.count({ where: { userId: w.people.dana.id, kind: 'PROJECT' } })).toBe(0)
    const room = (await getPanelList({ kind: 'WORKROOM' }, as(w.people.dana))).recent[0]
    expect(room).toMatchObject({ id: personal!.id, href: '/space?tool=runs', name: 'Your space', projectName: 'Your space' })
    // Find matches the words the row shows, never the stored name (walk 044); only its owner finds it.
    const findRoom = async (text: string, viewer = w.people.dana) => (await findInPlace({ kind: 'WORKROOM', text }, as(viewer))).items.map(i => i.id)
    expect(await findRoom('your')).toContain(personal!.id)
    expect(await findRoom('personal')).not.toContain(personal!.id)
    expect(await findRoom('your', w.people.sam)).not.toContain(personal!.id)
    // An item in it says where it lives as Your space, whatever the project's stored name.
    expect((await getPanelList({ kind: 'ROUTINE' }, as(w.people.dana))).recent.map(i => i.projectName)).toContain('Your space')
    expect((await getPanelList({ kind: 'TASK' }, as(w.people.dana))).recent.map(i => i.projectName)).not.toContain(personal!.name)
  })
})

describe('Your artefacts, by the one reading rule', { timeout: 60_000 }, () => {
  it('lists only the artefacts the person may read, and refuses to record or pin anyone else\'s', async () => {
    const person = await createUserWithRole('MEMBER')
    const other = await createUserWithRole('MEMBER')
    const mine = await createConversation({ openedById: person.id, title: 'Q4 numbers' })
    const theirs = await createConversation({ openedById: other.id })
    const own = await shownIn(mine.id, person.id, '20261205T101500123Z-aaaaaaaa')
    const notMine = await shownIn(theirs.id, other.id, '20261205T101500125Z-cccccccc')

    await recordOpen({ kind: 'ARTEFACT', itemId: own.id }, as(person))
    await recordOpen({ kind: 'ARTEFACT', itemId: notMine.id }, as(person))
    expect(await prisma.recentOpen.findMany({ where: { userId: person.id }, select: { itemId: true } })).toEqual([{ itemId: own.id }])

    // A row left from before: still never listed.
    await prisma.recentOpen.create({ data: { userId: person.id, kind: 'ARTEFACT', itemId: notMine.id, openedAt: new Date(Date.now() + 60_000) } })
    expect((await getPanelList({ kind: 'ARTEFACT' }, as(person))).recent.map(i => i.id)).toEqual([own.id])

    await expect(pinItem({ kind: 'ARTEFACT', itemId: notMine.id }, as(person))).rejects.toMatchObject({ statusCode: 404 })
    await pinItem({ kind: 'ARTEFACT', itemId: own.id }, as(person))
    const list = await getPanelList({ kind: 'ARTEFACT' }, as(person))
    expect(list.pinned.map(i => i.id)).toEqual([own.id])
    // In no project, its row says the conversation it came from (L11).
    expect(list.pinned[0]).toMatchObject({ projectName: null, livesIn: 'Q4 numbers' })
    expect(list.recent).toEqual([])
    expect(await getPins(undefined as never, as(person))).toEqual([
      expect.objectContaining({ kind: 'ARTEFACT', itemId: own.id, href: expect.stringMatching(/^\/artefacts\?open=/) }),
    ])
  })

  it('sends a pin of a kind added in 1.11 to a client on 1.11, never to one on 1.10', async () => {
    const person = await createUserWithRole('MEMBER')
    const mine = await createConversation({ openedById: person.id })
    const own = await shownIn(mine.id, person.id, '20261205T101500126Z-dddddddd')
    await pinItem({ kind: 'ARTEFACT', itemId: own.id }, as(person))
    const older = await withStatedClientVersion('1.10', () => getPins(undefined as never, as(person)))
    const current = await withStatedClientVersion('1.11', () => getPins(undefined as never, as(person)))
    expect(older).toEqual([])
    expect(current.map(p => p.itemId)).toEqual([own.id])
  })
})
