/**
 * SR2 and SR4 over every list, card, count and search that names projects (spaces spec S13, S2, S9b), against the
 * real test database. Each query in `spacesProofEntries.ts` is asked by a space admin, a space member, a guest in one
 * project, someone in nothing there and an org admin outside the space; then a private project none of them is in
 * is added, with work and on every shared agent, team, product, programme, site and billing profile; then each is
 * asked again. The answers must be the same: the project is neither named nor counted. An org admin's may differ
 * only in S9b's facts, where they read them. The project's own member asks too, and must see a change, so an entry
 * that answers nothing to anyone proves nothing and is named.
 *
 * The same is asked of a person's own projects (SR4): Dana's Personal and a personal project stored as open. Nobody
 * else's answer changes, an org admin's included.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { proofWorld, addHiddenProject, addDanasProjects, SENTINEL, type ProofWorld } from './spacesProofWorld'
import { ENTRIES as ALL } from './spacesProofEntries'
import { answersOf, differing, factsOnly } from './spacesProofAnswers'

beforeEach(() => {
  channel.isOnline.mockReset().mockReturnValue(false)
  channel.request.mockReset()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

// An org admin's view of a private project's spend is decided apart (S9b): those calls are asked for SR4 alone.
const ENTRIES = ALL.filter(e => e.only !== 'SR4')

const viewers = (w: ProofWorld) => ({
  'space admin': w.people.sam, 'space member': w.people.mo, guest: w.people.dana, neither: w.people.ari, 'org admin': w.people.robin,
})

// Each test reads every entry as every viewer, twice: about three seconds alone, more under a full run's load.
describe('a private project a viewer is not in is never named or counted (SR2) @SC-2300', { timeout: 30_000 }, () => {
  it('every entry answers each viewer the same before and after it appears; an org admin differs only by S9b facts', async () => {
    const w = await proofWorld()
    const asking = { ...viewers(w), 'its member': w.people.auditor, 'its org admin member': w.people.olive }
    const before = await answersOf(ENTRIES, asking, w)
    const hidden = await addHiddenProject(w)
    const after = await answersOf(ENTRIES, asking, w)

    const changed = differing(before, after)
    const facts = ENTRIES.filter(e => e.facts).map(e => e.name)
    const moved = Object.fromEntries(Object.keys(viewers(w)).map(who => [who, changed[who]!.filter(n => who !== 'org admin' || !facts.includes(n))]))
    expect(moved).toEqual(Object.fromEntries(Object.keys(viewers(w)).map(who => [who, []])))
    for (const e of ENTRIES.filter(e => e.facts)) {
      expect(factsOnly(before['org admin']![e.name], after['org admin']![e.name], hidden), e.name).toBe(true)
    }
    expect(JSON.stringify(after['org admin'])).not.toContain(`${SENTINEL} description`)
    const seen = new Set([...changed['its member']!, ...changed['its org admin member']!, ...changed['org admin']!.filter(n => facts.includes(n))])
    expect(ENTRIES.map(e => e.name).filter(n => !seen.has(n))).toEqual(UNCONTROLLED)
  })
})

describe('a person\'s own projects are theirs alone (SR4) @SC-2297', () => {
  it('nobody else\'s answer changes when Dana\'s Personal and a personal project stored as open appear', async () => {
    const w = await proofWorld()
    const asking = { ...viewers(w), 'its person': w.people.dana }
    delete (asking as Record<string, unknown>).guest
    const before = await answersOf(ALL, asking, w)
    await addDanasProjects(w)
    const after = await answersOf(ALL, asking, w)

    const changed = differing(before, after)
    const others = Object.keys(asking).filter(k => k !== 'its person')
    expect(Object.fromEntries(others.map(who => [who, changed[who]]))).toEqual(Object.fromEntries(others.map(who => [who, []])))
    expect(changed['its person']!.length).toBeGreaterThan(0)
  }, 20_000) // every viewer asks every list: slow under a loaded machine
})

/**
 * Entries whose answer does not move even for the hidden project's own members: named, so none passes silently.
 * Their answers read what this world does not hold (a site's runs and artefacts, recorded errors, GitHub accounts,
 * scheduled changes, an invitation being accepted) or never name a project (a space's people, one's own space).
 */
const UNCONTROLLED = [
  'getSpace own (Your space)', 'getSpacePeople finance', 'getMyRunsGoingCount', 'getYourArtefacts',
  'getAgentUsage (shared agent)', 'getNeedsAttention', 'getDiagnosticsSummary', 'getRecentErrors',
  'getHomeSignals', 'getOnboardingData', 'getRunsPage', 'getGitHubAccounts', 'getScheduledChangeNotices',
]
