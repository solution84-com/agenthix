/**
 * One view of a space per viewer (spaces spec S9a, S11, S13, S16; R4), against the real test DB, through every
 * operation that names spaces: All spaces (`getSpaces`), a space's Overview, Projects, landing page and Settings
 * (`getSpace`), and the spaces of the viewer's projects, which Find a project, a project's breadcrumb and its facts
 * read (`getProjectSpaces`). Each is asked by a space admin, a space member, a guest in one project, someone in
 * nothing there, an org admin outside the space and an org admin inside it.
 *
 * Finance holds 2027 audit (private, none of them in it), Finance operations (private, Mo in it), Launch costing
 * (open to the space), Expense handbook (open to the organisation), 2025 audit (open to the organisation, closed) and
 * Supplier review (private, Dana in it). Dana also has her own space.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import {
  createGeneralSpace, createProject, createTeamSpace, createUserWithRole, ensureExecutionSite, joinSpaceAs,
} from '../../test/factories'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { getSpace, getSpaces, getProjectSpaces } from '../spaceViewQueries'
import { withStatedClientVersion } from '../../server/clientScope'

const as = (user: { id: string }) => ({ user, entities: {} }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

async function fernhill() {
  const [sam, mo, dana, ari, robin, olive, auditor] = await Promise.all([
    createUserWithRole('MEMBER', { displayName: 'Sam' }), createUserWithRole('MEMBER', { displayName: 'Mo' }),
    createUserWithRole('MEMBER', { displayName: 'Dana' }), createUserWithRole('MEMBER', { displayName: 'Ari' }),
    createUserWithRole('ADMIN', { displayName: 'Robin' }), createUserWithRole('ADMIN', { displayName: 'Olive' }),
    createUserWithRole('MEMBER', { displayName: 'Auditor' }),
  ])
  const finance = await createTeamSpace({ name: 'Finance', key: 'finance', description: 'Payments and budgets' })
  const shop = await createTeamSpace({ name: 'Shop', key: 'shop' })
  await joinSpaceAs(finance.id, sam.id, 'ADMIN')
  await joinSpaceAs(finance.id, mo.id, 'MEMBER')
  await joinSpaceAs(finance.id, olive.id, 'MEMBER')
  await joinSpaceAs(shop.id, dana.id, 'ADMIN')
  const inFinance = (data: Record<string, unknown>) => createProject({ spaceId: finance.id, ...data })
  const audit = await inFinance({ name: '2027 audit', accessLevel: 'PRIVATE' })
  const ops = await inFinance({ name: 'Finance operations', accessLevel: 'PRIVATE' })
  const launch = await inFinance({ name: 'Launch costing', accessLevel: 'SPACE' })
  const handbook = await inFinance({ name: 'Expense handbook', accessLevel: 'OPEN' })
  const closed = await inFinance({ name: '2025 audit', accessLevel: 'OPEN', closedAt: new Date('2026-11-30T10:00:00Z') })
  const supplier = await inFinance({ name: 'Supplier review', accessLevel: 'PRIVATE' })
  await prisma.projectMember.createMany({
    data: [
      { projectId: audit.id, userId: auditor.id, role: 'ADMIN' },
      { projectId: ops.id, userId: mo.id, role: 'ADMIN' },
      { projectId: launch.id, userId: auditor.id, role: 'ADMIN' },
      { projectId: handbook.id, userId: auditor.id, role: 'ADMIN' },
      { projectId: closed.id, userId: auditor.id, role: 'ADMIN' },
      { projectId: supplier.id, userId: auditor.id, role: 'ADMIN' },
      { projectId: supplier.id, userId: dana.id, role: 'MEMBER' },
    ],
  })
  const personal = await createProject({ name: 'Dana personal', personalOwnerId: dana.id, personalSpace: true })
  const talk = await createProject({ name: 'Dana conference talk', personalOwnerId: dana.id, accessLevel: 'OPEN' })
  await prisma.projectMember.createMany({ data: [personal, talk].map(p => ({ projectId: p.id, userId: dana.id, role: 'ADMIN' as const })) })
  const danaSpace = await prisma.space.findUniqueOrThrow({ where: { personOwnerId: dana.id } })
  return {
    people: { sam, mo, dana, ari, robin, olive, auditor },
    finance, shop, danaSpace,
    projects: { audit, ops, launch, handbook, closed, supplier },
    danas: [personal, talk],
  }
}
type Fernhill = Awaited<ReturnType<typeof fernhill>>

const names = (rows: Array<{ name: string }>) => rows.map(r => r.name).sort()

function namesNone(answer: unknown, projects: Array<{ id: string; key: string; name: string }>) {
  const text = JSON.stringify(answer)
  for (const p of projects) for (const v of [p.id, p.key, p.name]) expect(text).not.toContain(v)
}

/** What each viewer's view of Finance lists as cards (S16), and as an org admin's facts (S9b). */
function expected(f: Fernhill) {
  const { audit, ops, launch, handbook, closed, supplier } = f.projects
  const all = [audit, ops, launch, handbook, closed, supplier]
  return [
    { who: 'space admin', user: f.people.sam, standing: 'member', cards: [launch, handbook, closed], facts: null },
    { who: 'space member', user: f.people.mo, standing: 'member', cards: [ops, launch, handbook, closed], facts: null },
    { who: 'guest', user: f.people.dana, standing: 'throughProject', cards: [supplier, handbook, closed], facts: null },
    { who: 'neither', user: f.people.ari, standing: 'neither', cards: [handbook, closed], facts: null },
    { who: 'org admin outside', user: f.people.robin, standing: 'orgAdmin', cards: [handbook, closed], facts: [audit, ops, launch, supplier] },
    { who: 'org admin inside', user: f.people.olive, standing: 'member', cards: [launch, handbook, closed], facts: [audit, ops, supplier] },
  ].map(r => ({ ...r, hidden: all.filter(p => !r.cards.includes(p) && !(r.facts ?? []).includes(p)) }))
}

describe('the one view of a space (S16) @SR2 @SR1 @SC-2299 @SC-2300', () => {
  it('each viewer gets exactly S16\'s projects; a private one they are not in is never named or counted', async () => {
    const f = await fernhill()
    for (const r of expected(f)) {
      const view = await getSpace({ key: 'finance' }, as(r.user))
      expect(view.standing, r.who).toBe(r.standing)
      expect(names(view.projects), r.who).toEqual(names(r.cards))
      expect(names(view.facts ?? []), r.who).toEqual(names(r.facts ?? []))
      namesNone(view, r.hidden)
      namesNone(view, f.danas)
      expect(view.admins.map(a => a.name), r.who).toEqual(['Sam'])
    }
  })

  it('an org admin\'s cards and facts together name every project in the space once (S9a, S9b)', async () => {
    const f = await fernhill()
    for (const who of [f.people.robin, f.people.olive]) {
      const view = await getSpace({ key: 'finance' }, as(who))
      const ids = [...view.projects, ...(view.facts ?? [])].map(p => p.id).sort()
      expect(ids).toEqual(Object.values(f.projects).map(p => p.id).sort())
    }
  })

  it('an org admin\'s facts are S9b\'s fields only, never its work', async () => {
    const f = await fernhill()
    const view = await getSpace({ key: 'finance' }, as(f.people.robin))
    for (const fact of view.facts ?? []) {
      expect(Object.keys(fact).sort()).toEqual(['admins', 'closedAt', 'id', 'key', 'lastActivityAt', 'memberCount', 'name', 'space'])
    }
    expect(JSON.stringify(view)).not.toContain('Dana')
  })

  it('the sections each view holds (S16, S9a, N5)', async () => {
    const f = await fernhill()
    const sections = async (user: { id: string }) => (await getSpace({ key: 'finance' }, as(user))).sections
    expect(await sections(f.people.sam)).toEqual(['overview', 'projects', 'people', 'settings'])
    expect(await sections(f.people.mo)).toEqual(['overview', 'projects', 'people', 'settings'])
    expect(await sections(f.people.dana)).toEqual(['overview', 'projects'])
    expect(await sections(f.people.ari)).toEqual(['overview'])
    expect(await sections(f.people.robin)).toEqual(['overview', 'projects', 'settings'])
    expect(await sections(f.people.olive)).toEqual(['overview', 'projects', 'people', 'settings'])
  })

  it('a member\'s card says what it is: dates, access, closed, member, joinable in one step (S11, N13)', async () => {
    const f = await fernhill()
    await prisma.project.update({ where: { id: f.projects.launch.id }, data: { startsOn: new Date('2027-02-01'), finishesOn: new Date('2027-05-31') } })
    const view = await getSpace({ key: 'finance' }, as(f.people.mo))
    const card = (id: string) => view.projects.find(p => p.id === id)!
    expect(card(f.projects.launch.id)).toMatchObject({ accessLevel: 'SPACE', isMember: false, joinable: true, closedAt: null })
    expect(card(f.projects.launch.id).startsOn).toEqual(new Date('2027-02-01'))
    expect(card(f.projects.ops.id)).toMatchObject({ accessLevel: 'PRIVATE', isMember: true, joinable: false })
    expect(card(f.projects.closed.id).closedAt).toEqual(new Date('2026-11-30T10:00:00Z'))
    expect(Object.keys(card(f.projects.ops.id)).sort()).toEqual(
      ['accessLevel', 'closedAt', 'finishesOn', 'id', 'isMember', 'joinable', 'key', 'name', 'startsOn'])
  })

  it('a client before 1.10 reads a project open to the space as private (S28) @SC-2313', async () => {
    const f = await fernhill()
    const view = await withStatedClientVersion('1.9', () => getSpace({ key: 'finance' }, as(f.people.mo)))
    expect(view.projects.find(p => p.id === f.projects.launch.id)!.accessLevel).toBe('PRIVATE')
  })

  it('a member counts the space\'s people, never a project\'s members (S12); no one else gets a count', async () => {
    const f = await fernhill()
    expect((await getSpace({ key: 'finance' }, as(f.people.sam))).peopleCount).toBe(3)
    for (const who of [f.people.dana, f.people.ari, f.people.robin]) {
      expect((await getSpace({ key: 'finance' }, as(who))).peopleCount).toBeUndefined()
    }
  })

  it('only those with Settings read the default site (S9a, N17) @SC-2306', async () => {
    const f = await fernhill()
    expect(await getSpace({ key: 'finance' }, as(f.people.sam))).toHaveProperty('defaultSiteId')
    expect(await getSpace({ key: 'finance' }, as(f.people.robin))).toHaveProperty('defaultSiteId')
    expect(await getSpace({ key: 'finance' }, as(f.people.dana))).not.toHaveProperty('defaultSiteId')
    expect(await getSpace({ key: 'finance' }, as(f.people.ari))).not.toHaveProperty('defaultSiteId')
  })
})

describe('the guest view (S16) @SR5 @SC-2299', () => {
  it('Dana, in one Finance project: only her project and those open to the organisation; never People', async () => {
    const f = await fernhill()
    const view = await getSpace({ key: 'finance' }, as(f.people.dana))
    expect(view.standing).toBe('throughProject')
    expect(names(view.projects)).toEqual(['2025 audit', 'Expense handbook', 'Supplier review'])
    expect(view.projects.find(p => p.id === f.projects.supplier.id)!.isMember).toBe(true)
    expect(view.sections).not.toContain('people')
    namesNone(view, [f.projects.launch, f.projects.audit, f.projects.ops])
    expect(JSON.stringify(view)).not.toContain('Mo')
  })
})

describe('the neither view, the landing page (S16) @SR12 @SC-2299', () => {
  it('Ari, in nothing in Finance: name, description, admins and projects open to the organisation, and no count', async () => {
    const f = await fernhill()
    const view = await getSpace({ key: 'finance' }, as(f.people.ari))
    expect(Object.keys(view).sort()).toEqual(
      ['admins', 'description', 'id', 'key', 'kind', 'myRole', 'name', 'projects', 'sections', 'standing'])
    expect(view).toMatchObject({ name: 'Finance', description: 'Payments and budgets', kind: 'TEAM', standing: 'neither', myRole: null })
    expect(names(view.projects)).toEqual(['2025 audit', 'Expense handbook'])
    namesNone(view, [f.projects.audit, f.projects.ops, f.projects.launch, f.projects.supplier])
  })
})

describe('a person space is its person\'s alone (S2, S5) @SR4 @SC-2297', () => {
  it('Dana opens her own: Overview, Projects and Settings, and her projects; nobody else can open it', async () => {
    const f = await fernhill()
    const mine = await getSpace({ key: null }, as(f.people.dana))
    expect(mine).toMatchObject({ kind: 'PERSON', id: f.danaSpace.id, sections: ['overview', 'projects', 'settings'] })
    expect(names(mine.projects)).toEqual(['Dana conference talk', 'Dana personal'])
    expect(mine.projects.every(p => p.accessLevel === 'PRIVATE' && p.isMember && !p.joinable)).toBe(true)
    expect((await getSpace({ key: f.danaSpace.key }, as(f.people.dana))).id).toBe(f.danaSpace.id)
    for (const who of [f.people.robin, f.people.sam, f.people.ari]) {
      await expect(getSpace({ key: f.danaSpace.key }, as(who))).rejects.toMatchObject({ statusCode: 404, message: 'Not found' })
    }
    await expect(getSpace({ key: 'no-such-space' }, as(f.people.robin))).rejects.toMatchObject({ statusCode: 404, message: 'Not found' })
  })

  it('an org admin\'s lists name no person space but their own, nor any of its projects', async () => {
    const f = await fernhill()
    const lists = [
      await getSpaces(undefined, as(f.people.robin)),
      await getProjectSpaces(undefined, as(f.people.robin)),
      await getSpace({ key: 'finance' }, as(f.people.robin)),
    ]
    for (const answer of lists) {
      namesNone(answer, f.danas)
      expect(JSON.stringify(answer)).not.toContain(f.danaSpace.id)
      expect(JSON.stringify(answer)).not.toContain(f.danaSpace.key)
    }
  })
})

describe('All spaces (S16, N8) @SR2 @SC-2298', () => {
  it('every team space is listed for everyone, with what the viewer has there; only their own person space', async () => {
    const f = await fernhill()
    const general = await prisma.space.findUniqueOrThrow({ where: { id: await createGeneralSpace() } })
    for (const r of expected(f)) {
      const cards = await getSpaces(undefined, as(r.user))
      const team = cards.filter(c => c.kind === 'TEAM')
      expect(team.map(c => c.key).sort(), r.who).toEqual([general.key, 'finance', 'shop'].sort())
      const person = cards.filter(c => c.kind === 'PERSON')
      expect(person.length, r.who).toBeLessThanOrEqual(1)
      if (r.user.id === f.people.dana.id) expect(person[0]?.id).toBe(f.danaSpace.id)
      expect(cards.find(c => c.key === 'finance')!.standing, r.who).toBe(r.standing)
      namesNone(cards, [...r.hidden, ...f.danas.filter(() => r.user.id !== f.people.dana.id)])
      if (r.user.id !== f.people.dana.id) expect(JSON.stringify(cards)).not.toContain(f.danaSpace.id)
    }
  })

  it('a card counts only the viewer\'s own projects there, and the neither card carries no count', async () => {
    const f = await fernhill()
    const card = async (user: { id: string }) => (await getSpaces(undefined, as(user))).find(c => c.key === 'finance')!
    expect((await card(f.people.dana)).myProjectCount).toBe(1)
    expect((await card(f.people.mo)).myProjectCount).toBe(1)
    expect(await card(f.people.ari)).not.toHaveProperty('myProjectCount')
    expect(Object.keys(await card(f.people.ari)).sort()).toEqual(
      ['admins', 'description', 'id', 'key', 'kind', 'myRole', 'name', 'standing'])
  })
})

describe('the spaces of the viewer\'s projects: Find a project, breadcrumb, facts (S16, N18, N19) @SR2 @SC-2302 @SC-2300', () => {
  it('each project the viewer may see is under its space, and nothing else', async () => {
    const f = await fernhill()
    for (const r of expected(f)) {
      const spaces = await getProjectSpaces(undefined, as(r.user))
      const finance = spaces.find(s => s.key === 'finance')
      expect((finance?.projectIds ?? []).sort(), r.who).toEqual(r.cards.map(p => p.id).sort())
      namesNone(spaces, [...r.hidden, ...(r.facts ?? [])])
    }
  })

  it('Dana sees her own space by name with her personal projects, beside Finance', async () => {
    const f = await fernhill()
    const spaces = await getProjectSpaces(undefined, as(f.people.dana))
    const own = spaces.find(s => s.kind === 'PERSON')!
    expect(own).toMatchObject({ id: f.danaSpace.id, name: 'Your space' })
    expect(own.projectIds.sort()).toEqual(f.danas.map(p => p.id).sort())
    expect(Object.keys(own).sort()).toEqual(['id', 'key', 'kind', 'name', 'projectIds'])
  })
})
