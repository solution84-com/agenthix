/**
 * A site older than site protocol 1.4 does not know an answering run: it would ignore the `answering` claim and run
 * the worker read-write with the network. hq refuses to start one there, before anything is sent (the unit's agent
 * conversations spec, security rule 1). The version is the one the site's live connection speaks; with no connection,
 * the one it stated last.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ spoken: null as { major: number; minor: number } | null, stored: null as string | null }))
vi.mock('wasp/server', () => ({ prisma: { executionSite: { findUnique: async () => (h.stored === null ? null : { protocolVersion: h.stored }) } } }))
vi.mock('../../../sites/channel', () => ({ siteChannelRegistry: { spokenBy: () => h.spoken } }))
vi.mock('../../../storage/storageSite', () => ({ resolveStorageSite: async () => 'site-pay' }))

import { ANSWERING_SITE_TOO_OLD, answeringSiteRefusal, siteRefusesAnswering } from '../answeringSite'

beforeEach(() => { h.spoken = null; h.stored = null })

describe("the asked place's site @SC-2294", () => {
  it('is refused on a connection speaking 1.3, in words the run and the person can read', async () => {
    h.spoken = { major: 1, minor: 3 }
    h.stored = '1.4'
    expect(await siteRefusesAnswering('site-pay')).toBe(ANSWERING_SITE_TOO_OLD)
    expect(await answeringSiteRefusal('pay')).toBe(ANSWERING_SITE_TOO_OLD)
    expect(ANSWERING_SITE_TOO_OLD).toBe("This place's Execution Site is too old to answer another agent: it must speak site protocol 1.4 or later. Upgrade the site.")
  })

  it('goes through on a connection speaking 1.4 or later', async () => {
    h.spoken = { major: 1, minor: 4 }
    expect(await siteRefusesAnswering('site-pay')).toBeNull()
    h.spoken = { major: 2, minor: 0 }
    expect(await siteRefusesAnswering('site-pay')).toBeNull()
  })

  it('with no connection, goes by the version the site stated last, and refuses one that stated none', async () => {
    h.stored = '1.3'
    expect(await siteRefusesAnswering('site-pay')).toBe(ANSWERING_SITE_TOO_OLD)
    h.stored = '1.4'
    expect(await siteRefusesAnswering('site-pay')).toBeNull()
    h.stored = null
    expect(await siteRefusesAnswering('site-pay')).toBe(ANSWERING_SITE_TOO_OLD)
  })
})
