/** A project's Computers against Postgres, with a site that keeps what it was told: asking, the line, and staying in step. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import type { ComputerOnSite, ComputerSaveResult } from '@agenthix/core'
import { ChannelRequestFailed } from '../../sites/channel'
import { secretsDb } from '../../secrets/db'
import { askForComputer, keepComputer, placeInLine, releaseAnyway, releaseComputer } from '../line'
import { computersPass, type SiteAsk } from '../turns'
import { shownComputers } from '../shown'
import { computerSettings } from '../settings'
import { answerComputer, readAsk, sha256 } from '../computerApi'

type Held = Omit<ComputerOnSite, 'computerId'>
/** A site with room for `room` Computers, each running at once. */
function aSite(room: number) {
  const has = new Map<string, Held>()
  const tickets = new Map<string, string>()
  const site = { room: room as number | 'none' | 'small' | 'memory', fails: null as Error | null, online: true, has, saves: { saved: true, branches: [] } as ComputerSaveResult | Error }
  const ask: SiteAsk = {
    online: () => site.online,
    start: async (_, id, ticket, of) => {
      tickets.set(id, ticket)
      if (site.fails) throw site.fails
      if (typeof site.room === 'string') return { started: false, why: site.room }
      if (has.size >= site.room) return { started: false, why: 'full' }
      has.set(id, { state: 'running', machine: 'agenthix-1', of: { ...of, secretHash: null, startedAt: new Date().toISOString() } })
      return { started: true, machine: 'agenthix-1' }
    },
    list: async () => [...has].map(([computerId, c]) => ({ computerId, ...c })),
    save: async () => {
      if (site.saves instanceof Error) throw site.saves
      return site.saves
    },
    end: async (_, id) => { has.delete(id) },
  }
  return { site, tickets, pass: () => computersPass(ask) }
}

let executionSiteId: string
const inProject = () => createProject({ executionSiteId } as any)
const asks = async (projectId: string) => {
  const answer = await askForComputer({ projectId, forUserId: 'someone' })
  if (answer.kind !== 'asked') throw new Error(JSON.stringify(answer))
  return answer.computer.id
}
const row = (id: string) => prisma.computer.findUniqueOrThrow({ where: { id } })
const state = async (id: string) => (await row(id)).state

beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
  executionSiteId = (await ensureExecutionSite()).id
})

describe('asking for a Computer', () => {
  it('is refused while the organisation has them off, and in a closed project @SC-2648', async () => {
    const { id } = await inProject()
    await prisma.project.update({ where: { id }, data: { closedAt: new Date() } })
    expect(await askForComputer({ projectId: id, forUserId: 'x' })).toMatchObject({ kind: 'refused' })
    await prisma.org.updateMany({ data: { computersOn: false } })
    expect(await askForComputer({ projectId: (await inProject()).id, forUserId: 'x' })).toMatchObject({ kind: 'refused' })
    expect(await prisma.computer.count()).toBe(0)
  })
  it('takes the one environment Computers may have, asks which of several, and none that they may not @SC-2653', async () => {
    const { id } = await inProject()
    const db = secretsDb()
    const ask = async (environment?: string) => {
      const answer = await askForComputer({ projectId: id, forUserId: 'x', ...(environment ? { environment } : {}) })
      if (answer.kind === 'asked') await prisma.computer.delete({ where: { id: answer.computer.id } })
      return answer.kind === 'asked' ? answer.computer.environment : answer.kind
    }
    expect([await ask(), await ask('Default')]).toEqual([null, 'whichEnvironment'])
    for (const name of ['Development', 'Staging', 'Production']) await db.createEnvironment({ type: 'project', id }, name, 'admin')
    await db.setForComputers({ type: 'project', id, environment: 'Development' }, true, 'admin')
    expect([await ask(), await ask('Development'), await ask('Production')]).toEqual(['Development', 'Development', 'whichEnvironment'])
    await db.setForComputers({ type: 'project', id, environment: 'Staging' }, true, 'admin')
    expect([await ask(), await ask('Staging'), await ask('Production')]).toEqual(['whichEnvironment', 'Staging', 'whichEnvironment'])
  })
  it('answers those there are at the limit, even when several ask at once @SC-2648', async () => {
    const { id } = await inProject()
    const answers = await Promise.all([1, 2, 3].map(() => askForComputer({ projectId: id, forUserId: 'x' })))
    expect(answers.map(a => a.kind).sort()).toEqual(['asked', 'atLimit', 'atLimit'])
    expect(await prisma.computer.count()).toBe(1)
  })
})

describe('the line', () => {
  it('starts those there is room for, in the order asked, over every project @SC-2648', async () => {
    const { site, pass } = aSite(1)
    const [a, b, c] = [await asks((await inProject()).id), await asks((await inProject()).id), await asks((await inProject()).id)]
    await pass()
    await pass()
    expect([await state(a!), await state(b!), await state(c!)]).toEqual(['RUNNING', 'WAITING', 'WAITING'])
    expect([await placeInLine(await row(a!)), await placeInLine(await row(b!)), await placeInLine(await row(c!))]).toEqual([null, 1, 2])
    await releaseComputer(a!, 'released', 'someone')
    await pass()
    await pass()
    expect(await row(a!)).toMatchObject({ state: 'ENDED', endedWhy: 'released', endedByUserId: 'someone' })
    expect(await state(b!)).toBe('RUNNING')
    expect([...site.has.keys()]).toEqual([b])
  })
  it('passes over a project that has as many as it may, once the limit was lowered @SC-2648', async () => {
    await prisma.org.updateMany({ data: { computersPerProject: 2 } })
    const { id } = await inProject()
    const [a, second] = [await asks(id), await asks(id)]
    await prisma.org.updateMany({ data: { computersPerProject: 1 } })
    const other = await asks((await inProject()).id)
    await aSite(5).pass()
    expect([await state(a!), await state(second!), await state(other)]).toEqual(['STARTING', 'WAITING', 'STARTING'])
  })
  it('keeps one waiting for memory in the line, says so, and starts it once there is enough @SC-2648', async () => {
    const { site, pass } = aSite(0)
    site.room = 'memory'
    const a = await asks((await inProject()).id)
    const short = async () => (await shownComputers([await row(a)], await computerSettings()))[0]!.shortOfMemory
    await pass()
    expect([await state(a), await short()]).toEqual(['WAITING', true])
    site.room = 0
    await pass()
    expect([await state(a), await short()]).toEqual(['WAITING', false])
    site.room = 1
    await pass()
    expect([await state(a), await short()]).toEqual(['STARTING', false])
  })
  it('says it of the one the site was asked for, and only while the site says so @SC-2648', async () => {
    const { site, pass } = aSite(0)
    site.room = 'memory'
    const [a, b] = [await asks((await inProject()).id), await asks((await inProject()).id)]
    const short = async () => (await shownComputers([await row(a), await row(b)], await computerSettings())).map(c => c.shortOfMemory)
    await pass()
    expect(await short()).toEqual([true, false])
    site.online = false
    await pass()
    expect(await short()).toEqual([false, false])
    site.online = true
    await pass()
    site.fails = new ChannelRequestFailed('failed', 'no')
    await pass()
    expect(await short()).toEqual([false, false])
  })
  it('lets go of what no machine could ever hold, and says which it was @SC-2648', async () => {
    const { site, pass } = aSite(0)
    site.room = 'small'
    const a = await asks((await inProject()).id)
    await pass()
    expect(await row(a)).toMatchObject({ state: 'ENDED', endedWhy: 'tooSmall' })
  })
  it('ends for everyone who waits when the organisation turns Computers off @SC-2647', async () => {
    const a = await asks((await inProject()).id)
    await prisma.org.updateMany({ data: { computersOn: false } })
    await aSite(5).pass()
    expect(await row(a)).toMatchObject({ state: 'ENDED', endedWhy: 'turnedOff' })
  })
  it('is left by one who withdraws @SC-2648', async () => {
    const a = await asks((await inProject()).id)
    expect(await releaseComputer(a, 'released')).toBe(true)
    expect(await row(a)).toMatchObject({ state: 'ENDED', endedWhy: 'withdrawn' })
    expect(await releaseComputer(a, 'released')).toBe(false)
  })
})

describe('staying in step with the site', () => {
  it('asks nothing of a site that is away, and keeps the place in line @SC-2648', async () => {
    const { site, pass } = aSite(1)
    site.online = false
    const a = await asks((await inProject()).id)
    await pass()
    expect(await state(a)).toBe('WAITING')
  })
  it('puts one the site refused back in line, and leaves one it never answered for to be looked at @SC-2648', async () => {
    const { site, pass } = aSite(1)
    const a = await asks((await inProject()).id)
    site.fails = new ChannelRequestFailed('no', 'handler_error')
    await pass()
    expect(await state(a)).toBe('WAITING')
    site.fails = new ChannelRequestFailed('late', 'timeout')
    await pass()
    expect(await state(a)).toBe('STARTING')
    site.fails = null
    site.has.set(a, { state: 'running', machine: 'agenthix-2' })
    await pass()
    expect(await row(a)).toMatchObject({ state: 'RUNNING', machine: 'agenthix-2' })
  })
  it('starts again one the site was asked for and never had @SC-2648', async () => {
    const { pass } = aSite(1)
    const a = await asks((await inProject()).id)
    await prisma.computer.update({ where: { id: a }, data: { state: 'STARTING', startingAt: new Date(Date.now() - 5 * 60_000) } })
    await pass()
    await pass()
    expect(await state(a)).toBe('RUNNING')
  })
  it('says one is lost when its machine went, and clears what is left of it @SC-2649', async () => {
    const { site, pass } = aSite(2)
    const [a, b] = [await asks((await inProject()).id), await asks((await inProject()).id)]
    await pass()
    await pass()
    site.has.set(a!, { state: 'ended', machine: null })
    site.has.delete(b!)
    await pass()
    expect([(await row(a!)).endedWhy, (await row(b!)).endedWhy]).toEqual(['lost', 'lost'])
    expect(site.has.size).toBe(0)
  })
  it('ends those of a project that stays closed, and leaves one closed a moment ago, since a Close that fails opens it again @SC-2649', async () => {
    const { site, pass } = aSite(1)
    const [there, waits] = [await inProject(), await inProject()]
    const [a, b] = [await asks(there.id), await asks(waits.id)]
    await pass()
    await pass()
    const closed = (at: number) => prisma.project.updateMany({ where: { id: { in: [there.id, waits.id] } }, data: { closedAt: new Date(at) } })
    await closed(Date.now())
    await pass()
    expect([await state(a), await state(b)]).toEqual(['RUNNING', 'WAITING'])
    await closed(Date.now() - 2 * 60_000)
    await pass()
    expect([await row(a), await row(b)]).toMatchObject([{ state: 'ENDED', endedWhy: 'projectClosed' }, { state: 'ENDED', endedWhy: 'projectClosed' }])
    expect(site.has.size).toBe(0)
  })
  it('ends those of a site that was revoked, which is never asked again @SC-2649', async () => {
    const { site, pass } = aSite(4)
    const ids: string[] = []
    for (const _ of [1, 2, 3, 4]) ids.push(await asks((await inProject()).id))
    await pass()
    await pass()
    const [, saved, waits, starts] = ids
    await prisma.computer.update({ where: { id: saved }, data: { state: 'ENDING', endedWhy: 'released', savedAt: new Date() } })
    await prisma.computer.update({ where: { id: waits }, data: { state: 'WAITING', startedAt: null } })
    await prisma.computer.update({ where: { id: starts }, data: { state: 'STARTING', startedAt: null } })
    await prisma.executionSite.update({ where: { id: executionSiteId }, data: { status: 'REVOKED' } })
    site.online = false
    await pass()
    const rows = await Promise.all(ids.map(row))
    expect(rows.map(r => [r.state, r.endedWhy])).toEqual([['ENDED', 'lost'], ['ENDED', 'released'], ['ENDED', 'cannotRun'], ['ENDED', 'lost']])
    expect(rows.every(r => r.endedAt !== null)).toBe(true)
  })
  it('ends on the site one whose project was deleted @SC-2649', async () => {
    const { site, pass } = aSite(2)
    const gone = await inProject()
    await asks(gone.id)
    await asks((await inProject()).id)
    await pass()
    await prisma.project.delete({ where: { id: gone.id } })
    await pass()
    expect(site.has.size).toBe(1)
  })
})

describe('what a Computer may ask', () => {
  const secretHash = sha256('its own secret')
  const started = async () => {
    const { site, tickets, pass } = aSite(1)
    const project = await inProject()
    const id = await asks(project.id)
    await pass()
    const enter = (ticket = tickets.get(id)!, hash = secretHash) => answerComputer(executionSiteId, { ask: 'enter', computerId: id, ticket, secretHash: hash })
    const git = (ask: 'fetch' | 'push', hash = secretHash, site = executionSiteId) => answerComputer(site, { ask, computerId: id, workspaceId: 'w1', secretHash: hash })
    return { id, project, site, pass, enter, git }
  }
  it('is let in once by its ticket, which is then worth nothing', async () => {
    const { id, project, enter, git } = await started()
    expect(await git('fetch')).toMatchObject({ ok: false })
    expect(await enter('another')).toMatchObject({ ok: false })
    expect(await enter()).toEqual({ ok: true, answer: { projectId: project.id, projectName: project.name, environment: null } })
    // The answer may be lost on its way, so the same one may ask again.
    expect(await enter()).toMatchObject({ ok: true })
    expect(await enter(undefined, sha256('someone else'))).toMatchObject({ ok: false })
    expect(await row(id)).toMatchObject({ ticketHash: null, secretHash })
  })
  it('is given the environment chosen for it, and none once that is no longer for Computers @SC-2653', async () => {
    const { id, project, enter } = await started()
    const shelf = { type: 'project' as const, id: project.id, environment: 'Development' }
    const db = secretsDb()
    await db.createEnvironment(shelf, 'Development', 'admin')
    await db.createVariable(shelf, 'REGION', 'eu-west-2', 'admin')
    await prisma.computer.update({ where: { id }, data: { environment: 'Development' } })
    expect(await enter()).toMatchObject({ ok: true, answer: { environment: null } })
    expect(await row(id)).toMatchObject({ environment: null, environmentAt: null })
    await db.setForComputers(shelf, true, 'admin')
    await prisma.computer.update({ where: { id }, data: { environment: 'Development' } })
    expect(await enter()).toMatchObject({ ok: true, answer: { environment: { name: 'Development', variables: { REGION: 'eu-west-2' }, secrets: [] } } })
    const given = await row(id)
    expect(given).toMatchObject({ environment: 'Development', environmentAt: expect.any(Date) })
    // Turned off, it is given nothing more, and hq still knows what it holds.
    await db.setForComputers(shelf, false, 'admin')
    expect(await enter()).toMatchObject({ ok: true, answer: { environment: null } })
    expect(await row(id)).toMatchObject({ environment: 'Development', environmentAt: given.environmentAt })
    expect((await db.computersHolding(shelf)).environments).toEqual(['Development'])
    await prisma.computer.update({ where: { id }, data: { state: 'ENDED' } })
    expect((await db.computersHolding(shelf)).environments).toEqual([])
  })
  it('fetches and pushes with its own secret, from its own site, until it has ended', async () => {
    const { id, enter, git, pass } = await started()
    await enter()
    await pass()
    expect(await git('fetch')).toMatchObject({ ok: true })
    expect(await git('push')).toMatchObject({ ok: true, answer: { kept: [] } })
    expect(await git('push', sha256('someone else'))).toMatchObject({ ok: false })
    expect(await git('fetch', secretHash, 'another-site')).toMatchObject({ ok: false })
    await prisma.computer.update({ where: { id }, data: { state: 'ENDED' } })
    expect(await git('fetch')).toMatchObject({ ok: false })
  })
  it('is told which branches are a task\'s or a conversation\'s, and pushes nothing to a closed project', async () => {
    const { project, enter, git } = await started()
    await enter()
    const branch = { workspaceId: 'w1', ownerType: 'project' as const, ownerId: project.id, userId: 'someone' }
    await prisma.workspaceBranch.createMany({ data: [{ ...branch, name: 'task' }, { ...branch, name: 'gone', deletedAt: new Date() }, { ...branch, workspaceId: 'w2', name: 'elsewhere' }] })
    expect(await git('push')).toMatchObject({ ok: true, answer: { kept: ['task'] } })
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
    expect(await git('push')).toMatchObject({ ok: false, why: expect.stringContaining('closed') })
    expect(await git('fetch')).toMatchObject({ ok: true })
  })
  it('is refused what does not read', () => {
    const good = { computerId: 'c', ask: 'fetch', secretHash, workspaceId: 'w' }
    expect(readAsk(good)).toEqual(good)
    for (const bad of [null, {}, { ...good, ask: 'delete' }, { ...good, secretHash: 'x' }, { ...good, computerId: { not: '' } }, { ...good, ask: 'enter' }]) expect(readAsk(bad)).toBeNull()
  })
})

describe('ending one that has work in it @SC-2649', () => {
  /** Running, with a secret of its own: it has the project's files. */
  async function entered(s: ReturnType<typeof aSite>) {
    const id = await asks((await inProject()).id)
    await s.pass()
    await s.pass()
    await prisma.computer.update({ where: { id }, data: { ticketHash: null, secretHash: sha256('mine') } })
    return id
  }
  /** What it saved is written down apart from the pass. */
  const until = (id: string, is: (c: Awaited<ReturnType<typeof row>>) => boolean) => vi.waitFor(async () => { if (!is(await row(id))) throw new Error('not yet') })

  it('saves it first, and may push while it does', async () => {
    const s = aSite(1)
    s.site.saves = { saved: true, branches: [{ folder: 'shop', branch: 'one' }] }
    const id = await entered(s)
    await releaseComputer(id, 'released', 'someone')
    expect((await answerComputer(executionSiteId, { ask: 'push', computerId: id, secretHash: sha256('mine'), workspaceId: 'w' })).ok).toBe(true)
    await s.pass()
    await until(id, c => c.savedAt !== null)
    expect(await row(id)).toMatchObject({ state: 'ENDING', savedAs: [{ folder: 'shop', branch: 'one' }] })
    await s.pass()
    expect(await row(id)).toMatchObject({ state: 'ENDED', endedWhy: 'released', endedByUserId: 'someone' })
    expect(s.site.has.size).toBe(0)
    expect((await answerComputer(executionSiteId, { ask: 'push', computerId: id, secretHash: sha256('mine'), workspaceId: 'w' })).ok).toBe(false)
  })

  it('is kept while its work cannot be saved, asked again later, and ended when a person says so', async () => {
    const s = aSite(1)
    s.site.saves = { saved: false, branches: [], why: 'shop: no room' }
    const id = await entered(s)
    expect(await releaseAnyway(id, 'admin')).toBe(false)
    await releaseComputer(id, 'released')
    await s.pass()
    await until(id, c => c.saveProblem === 'shop: no room')
    await s.pass()
    expect([await state(id), s.site.has.size]).toEqual(['ENDING', 1])
    expect(await releaseAnyway(id, 'admin')).toBe(true)
    await s.pass()
    expect(await row(id)).toMatchObject({ state: 'ENDED', savedAt: null, endedByUserId: 'admin' })
  })

  it('is said to be lost when it goes before its work was saved', async () => {
    const s = aSite(1)
    s.site.saves = new ChannelRequestFailed('no answer', 'timeout')
    const id = await entered(s)
    await releaseComputer(id, 'released')
    await s.pass()
    await until(id, c => c.saveProblem !== null)
    s.site.has.clear()
    await s.pass()
    expect(await row(id)).toMatchObject({ state: 'ENDED', endedWhy: 'lost' })
  })

  it('tells its person before an unused one goes, and them and the admins when work can\'t be saved, until it is over', async () => {
    const s = aSite(1)
    const id = await entered(s)
    const [asker, admin] = [await createUser(), await createUser()]
    const { projectId } = await row(id)
    await joinProjectAs(projectId, admin.id, 'ADMIN')
    await prisma.computer.update({ where: { id }, data: { askedForUserId: asker.id, lastUsedAt: new Date(Date.now() - 51 * 60_000) } })
    const told = async () => (await prisma.notification.findMany({ where: { subjectKey: { startsWith: id }, status: 'unread' }, orderBy: { userId: 'asc' } })).map(n => [n.type, n.userId])
    await s.pass()
    expect(await told()).toEqual([['computer_released_soon', asker.id]])
    await keepComputer(id)
    await s.pass()
    expect(await told()).toEqual([])
    s.site.saves = { saved: false, branches: [], why: 'shop: no room' }
    await releaseComputer(id, 'released')
    await s.pass()
    await until(id, c => c.saveProblem !== null)
    await s.pass()
    expect(await told()).toEqual([asker.id, admin.id].sort().map(who => ['computer_not_saved', who]))
    await releaseAnyway(id, admin.id)
    await s.pass()
    expect(await told()).toEqual([])
  })

  it('is let go when nobody used it for the time the organisation gives, unless someone keeps it', async () => {
    const s = aSite(1)
    const id = await entered(s)
    const long = { lastUsedAt: new Date(Date.now() - 61 * 60_000) }
    await prisma.computer.update({ where: { id }, data: long })
    expect(await keepComputer(id)).toBe(true)
    await s.pass()
    expect(await state(id)).toBe('RUNNING')
    await prisma.computer.update({ where: { id }, data: long })
    await s.pass()
    expect(await state(id)).toBe('RUNNING')
    vi.useFakeTimers({ now: Date.now() + 10 * 60_000, toFake: ['Date'] })
    await s.pass().finally(() => vi.useRealTimers())
    expect(await row(id)).toMatchObject({ endedWhy: 'idle' })
    expect(await state(id)).not.toBe('RUNNING')
    expect(await keepComputer(id)).toBe(false)
  })
})
