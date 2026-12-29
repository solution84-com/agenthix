/**
 * A machine leaving its site when answers are lost, late or in the wrong order, against a site that keeps its own record
 * (siteOfMachines.ts).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { followLeaving } from '../join/leaving'
import { PinnedHosts } from '../state/hosts'
import { until } from './fakes'
import { api, inSite, isRemoval, join, online, pinned, press, s, useSite } from './siteOfMachines'

useSite()

describe('a machine whose removal was not answered @SC-2616', () => {
  it('is the only one that goes, when another machine was given its name since', async () => {
    await join('box-2')
    s.answerLost = isRemoval
    expect((await press('box-2', 'leave-site')).status).toBe(504)
    expect(s.removed).toEqual(['box-2'])
    await join('box-3')
    expect(s.site).toMatchObject([{ name: 'box-3', node: 'agenthix-2' }])
    s.answerLost = () => false
    await until(() => !pinned('box-2')?.memberOf)
    expect([s.removed, inSite()]).toEqual([['box-2'], ['box-3']])
    expect(pinned('box-3')?.memberOf).toMatchObject({ node: 'agenthix-2' })
  })
})

describe('what was pressed last @SC-2616', () => {
  const settled = (name: 'box-2' | 'box-3') => until(() => !pinned(name)?.leaving && !pinned(name)?.staying)
  const host = async (name: 'box-2' | 'box-3') => (await api(`/api/hosts/${s.others[name].fingerprint}`)).json.host as { leaving: unknown; staying: unknown; couldNotLeave: unknown }

  it('is about the time the machine is in the site now, when it was let in again since', async () => {
    await join('box-2')
    const before = pinned('box-2')!.memberOf!.id
    s.answerLost = isRemoval
    await press('box-2', 'leave-site')
    // In the fleet as one that may still go, it can't be let in over that.
    expect((await api(`/api/hosts/${s.others['box-2'].fingerprint}/disconnect`, 'POST', {})).status).toBe(409)
    s.answerLost = () => false
    await until(() => !pinned('box-2')?.memberOf)
    expect((await api(`/api/hosts/${s.others['box-2'].fingerprint}/disconnect`, 'POST', {})).status).toBe(200)
    await join('box-2')
    const now = pinned('box-2')!.memberOf!
    expect(now).toMatchObject({ node: 'agenthix-2' })
    expect(now.id).not.toBe(before)
    s.heard = []
    // A page opened before still names the earlier time.
    expect(await press('box-2', 'leave-site', { membershipId: before })).toMatchObject({ status: 409, json: { message: expect.stringMatching(/joined its site again/) } })
    expect((await press('box-2', 'stay-in-site', { membershipId: before })).status).toBe(409)
    await new Promise(r => setTimeout(r, 80))
    expect(s.heard.filter(isRemoval)).toEqual([])
    expect(inSite()).toEqual(['box-2'])
  })

  it('stays, when the answer to the removal before it comes later', async () => {
    await join('box-2')
    s.projects = 2
    let hold: (() => void) | null = null
    s.held = a => (isRemoval(a) && !hold ? new Promise<void>((r) => { hold = r }) : null)
    const removal = press('box-2', 'leave-site')
    await until(() => !!hold)
    expect((await press('box-2', 'stay-in-site')).json).toEqual({ stays: true })
    hold!()
    expect((await removal).json).toEqual({ stays: true })
    await new Promise(r => setTimeout(r, 80))
    expect(await host('box-2')).toMatchObject({ leaving: null, staying: null, couldNotLeave: null })
    expect(s.site).toMatchObject([{ name: 'box-2', closed: false }])
  })

  it('wins at the site too, when the removal before it arrives after it', async () => {
    await join('box-2')
    let hold: (() => void) | null = null
    s.late = a => (isRemoval(a) && !hold ? new Promise<void>((r) => { hold = r }) : null)
    const removal = press('box-2', 'leave-site')
    await until(() => !!hold)
    await press('box-2', 'stay-in-site')
    hold!()
    await removal
    expect([s.removed, inSite()]).toEqual([[], ['box-2']])
    expect(await host('box-2')).toMatchObject({ leaving: null, couldNotLeave: null })
  })

  it('is asked again until the site confirms that the machine stays, and is not undone by the removal meanwhile', async () => {
    await join('box-2')
    s.projects = 1
    await press('box-2', 'leave-site')
    s.answerLost = ({ request }) => request.op === 'cluster.keep'
    expect((await press('box-2', 'stay-in-site')).json).toEqual({ staying: true })
    expect(await host('box-2')).toMatchObject({ leaving: null, staying: { heardAt: expect.any(String) } })
    s.projects = 0
    s.answerLost = () => false
    await settled('box-2')
    expect([s.removed, inSite()]).toEqual([[], ['box-2']])
  })

  it('counts while the first machine is away, and is asked once that is back', async () => {
    await join('box-2')
    s.projects = 1
    await press('box-2', 'leave-site')
    s.cutOff = true
    online(s.first, 'h-first', false)
    expect((await press('box-2', 'stay-in-site')).json).toEqual({ staying: true })
    s.projects = 0
    s.cutOff = false
    online(s.first, 'h-first')
    await settled('box-2')
    expect(inSite()).toEqual(['box-2'])
  })

  it('says that the machine is out, when it went before it could be kept', async () => {
    await join('box-2')
    s.answerLost = isRemoval
    await press('box-2', 'leave-site')
    expect((await press('box-2', 'stay-in-site')).json).toMatchObject({ out: true })
    expect((await press('box-2', 'stay-in-site')).json).toEqual({ out: true, left: true })
    expect((await press('box-2', 'leave-site')).json).toEqual({ out: true, left: true })
    expect(pinned('box-2')?.memberOf).toBeUndefined()
  })

  it('is followed after a step that failed half-way, which is no answer', async () => {
    await join('box-2')
    s.failing = 'It went wrong.'
    expect(await press('box-2', 'leave-site')).toMatchObject({ status: 504, json: { message: 'It went wrong.' } })
    expect(await host('box-2')).toMatchObject({ leaving: { answered: false, problem: 'It went wrong.' }, couldNotLeave: null })
    s.failing = null
    await until(() => !pinned('box-2')?.memberOf)
    expect(s.removed).toEqual(['box-2'])
  })

  it('goes on after the Fleet Console was started again', async () => {
    await join('box-2')
    s.answerLost = isRemoval
    await press('box-2', 'leave-site')
    const written = new PinnedHosts(s.h.state).byFingerprint(s.others['box-2'].fingerprint)!
    expect(written).toMatchObject({ leaving: { by: { userId: expect.any(String) } }, pressed: expect.any(Number) })
    // Nothing but what is on disk is left of it.
    const deps = { ...s.h.ctx, hosts: new PinnedHosts(s.h.state), link: s.h.ctx.link }
    s.h.ctx.hosts.remove(s.others['box-2'].fingerprint)
    s.answerLost = () => false
    followLeaving(deps, 20)
    await until(() => !deps.hosts.byFingerprint(s.others['box-2'].fingerprint)?.memberOf)
    expect(s.removed).toEqual(['box-2'])
  })
})

describe('a joining that ends half-way @SC-2615', () => {
  const failedJoin = async () => { await join('box-2', 'failed') }

  it('is taken back when the site let the machine in and its answer was lost', async () => {
    s.answerLost = ({ request }) => request.op === 'cluster.admit'
    await failedJoin()
    await until(() => !pinned('box-2')?.memberOf)
    expect(inSite()).toEqual([])
  })

  it('leaves nothing of the first try in the site when it is tried again', async () => {
    s.answerLost = ({ request }) => request.op === 'cluster.welcome' || request.op === 'cluster.remove'
    await failedJoin()
    const [firstTry] = s.site.map(m => m.membershipId).concat(pinned('box-2')!.memberOf!.id)
    s.answerLost = () => false
    await api('/api/joins/j-1/confirm', 'POST', {})
    await until(() => s.h.ctx.joins.get('j-1')?.state === 'done')
    expect(s.site).toMatchObject([{ name: 'box-2', membershipId: pinned('box-2')!.memberOf!.id }])
    expect(s.site[0]!.membershipId).not.toBe(firstTry)
  })

  it('is asked about until the site has taken the machine out, and cannot be kept', async () => {
    s.answerLost = ({ request }) => request.op === 'cluster.welcome' || request.op === 'cluster.remove'
    await failedJoin()
    expect(pinned('box-2')).toMatchObject({ leaving: { neverJoined: true } })
    expect((await press('box-2', 'stay-in-site')).status).toBe(409)
    s.answerLost = () => false
    await until(() => !pinned('box-2')?.memberOf)
    expect(inSite()).toEqual([])
  })
})

it("tells a machine that missed a change of the site's addresses until it has it @SC-2624", async () => {
  await join('box-2')
  let missed = 0
  s.answerLost = ({ who, request }) => who === 'box-2' && request.op === 'cluster.members' && ++missed < 3
  await join('box-3')
  await until(() => pinned('box-2')?.told?.length === 3)
  expect(missed).toBeGreaterThan(2)
})

describe('a machine that a project keeps in its site @SC-2616', () => {
  const host = async () => (await api(`/api/hosts/${s.others['box-2'].fingerprint}`)).json.host as { leaving: unknown; couldNotLeave: unknown }
  beforeEach(() => s.h.link.handle('project.names', ({ projectIds }) => ({ projects: projectIds.includes('p1') ? [{ id: 'p1', name: 'Shop' }] : [] })))

  it('is asked about with where its projects would go, by the names the fleet knows', async () => {
    await join('box-2')
    await join('box-3')
    Object.assign(s, { projects: 1, also: { projects: ['p1', 'p2'], plan: { fits: true, projects: [{ id: 'p1', bytes: 5, to: 'agenthix-3' }, { id: 'p2', bytes: 7, to: 'agenthix-1' }] } } })
    expect((await api(`/api/hosts/${s.others['box-2'].fingerprint}/projects-kept`)).json).toMatchObject({
      count: 2, fits: true, projects: [{ name: 'Shop', bytes: 5, to: 'box-3' }, { name: null, bytes: 7, to: 'box-1' }],
    })
  })

  it('says what that waits for while it moves', async () => {
    await join('box-2')
    Object.assign(s, { projects: 1, also: { moving: { project: 'p1', waitsFor: 'workflow' } } })
    await press('box-2', 'leave-site')
    expect((await host()).leaving).toMatchObject({ projects: 1, moving: { project: 'Shop', waitsFor: 'workflow' } })
  })

  it('stays, naming the project that could not be moved, until it is asked to leave again', async () => {
    await join('box-2')
    s.stuck = 'p1'
    expect((await press('box-2', 'leave-site')).json).toEqual({ stays: true })
    expect(await host()).toMatchObject({ leaving: null, couldNotLeave: 'Shop could not be moved. The machine stays in the Site.' })
    s.heard = []
    await new Promise(r => setTimeout(r, 80))
    expect(s.heard.filter(isRemoval)).toEqual([])
    s.stuck = 'p9'
    await press('box-2', 'leave-site')
    expect((await host()).couldNotLeave).toMatch(/^A project on it could not be moved/)
    s.stuck = null
    await press('box-2', 'leave-site')
    expect(inSite()).toEqual([])
  })
})
