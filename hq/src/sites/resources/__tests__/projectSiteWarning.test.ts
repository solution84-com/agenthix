/** The warning on a project whose site's machine is nearly out of disk or memory: a sentence, never a figure. */
import { describe, it, expect, vi } from 'vitest'
import type { SiteHealth } from '@agenthix/core'

const fleetAdmins = vi.hoisted(() => new Set(['fleet-admin']))
vi.mock('../../../fleet/fleetAdminRole', () => ({ isFleetAdmin: async (id: string) => fleetAdmins.has(id) }))
vi.mock('wasp/server', () => ({ prisma: {} }))

import { projectSiteAsShown, type WarnedSite } from '../projectSiteWarning'

const GIB = 1024 ** 3
const health = (over: Partial<SiteHealth> = {}): SiteHealth => ({
  takenAt: new Date(0).toISOString(),
  runs: { running: 0, maxAtOnce: 4 },
  disk: { freeBytes: 200 * GIB, totalBytes: 500 * GIB },
  docker: { running: true, version: '27' },
  agentImage: { name: 'agent', present: true, version: null },
  ceilings: null,
  memoryNearlyFull: false,
  ...over,
})
const site = (h: SiteHealth, status = 'ONLINE') => ({ id: 'x', label: 'office-server', isDefault: false, status, health: h })

const shownTo = (row: WarnedSite | null, reader = 'member') => projectSiteAsShown(row, 'p1', reader)

describe("a project's site as a member is given it", () => {
  it('warns when its machine is nearly out of disk, in a sentence with no figure', async () => {
    const shown = await shownTo(site(health({ disk: { freeBytes: 2 * GIB, totalBytes: 500 * GIB } })))
    expect(shown).toEqual({ id: 'x', label: 'office-server', warning: 'office-server is nearly out of disk; runs may fail. Your fleet admins have been told.' })
    expect(JSON.stringify(shown)).not.toMatch(/\d/)
  })

  it('warns when it is nearly out of memory, and of both together', async () => {
    expect((await shownTo(site(health({ memoryNearlyFull: true }))))?.warning).toBe(
      'office-server is nearly out of memory; runs may fail. Your fleet admins have been told.')
    expect((await shownTo(site(health({ memoryNearlyFull: true, disk: { freeBytes: 1 * GIB, totalBytes: 50 * GIB } }))))?.warning).toBe(
      'office-server is nearly out of disk and memory; runs may fail. Your fleet admins have been told.')
  })

  it('says nothing when all is well, or of a site that is away, and never passes on its health', async () => {
    const fine = await shownTo(site(health()))
    expect(fine).toEqual({ id: 'x', label: 'office-server', warning: null })
    expect(fine).not.toHaveProperty('health')
    expect((await shownTo(site(health({ memoryNearlyFull: true }), 'OFFLINE')))?.warning).toBeNull()
    expect(await shownTo(null)).toBeNull()
  })

  it("says when this project's files can't be reached, and which machine keeps them to fleet admins alone", async () => {
    const since = new Date(0).toISOString()
    const lost = site(health({ machinesAway: [{ machine: 'office-2', since, projectIds: ['p1'] }] }))
    expect((await shownTo(lost))?.filesAway).toEqual({ since })
    expect((await shownTo(lost, 'fleet-admin'))?.filesAway).toEqual({ since, machine: 'office-2' })
    expect(await projectSiteAsShown(lost, 'p2', 'fleet-admin')).not.toHaveProperty('filesAway')
    // Its report says how it was: the whole site is away now, which is said elsewhere.
    expect(await shownTo({ ...lost, status: 'OFFLINE' })).not.toHaveProperty('filesAway')
  })

  it('says when this project is locked while its files move, and between which machines to fleet admins alone', async () => {
    const since = new Date(0).toISOString()
    const locked = site(health({ projectLocks: [{ project: 'p1', why: 'move', from: 'office-1', to: 'office-2', since }] }))
    expect((await shownTo(locked))?.lock).toEqual({ since })
    expect((await shownTo(locked, 'fleet-admin'))?.lock).toEqual({ since, from: 'office-1', to: 'office-2' })
    expect(await projectSiteAsShown(locked, 'p2', 'fleet-admin')).not.toHaveProperty('lock')
    expect(await shownTo({ ...locked, status: 'OFFLINE' })).not.toHaveProperty('lock')
    const soon = site(health({ projectLocks: [{ project: 'p1', why: 'move', from: 'office-1', to: 'office-2', until: since }] }))
    expect((await shownTo(soon))?.lock).toEqual({ until: since })
  })

  it('says what is being done to the site, and since when', async () => {
    const at = new Date(0)
    const shown = await shownTo({ ...site(health(), 'OFFLINE'), scheduledChanges: [{ kind: 'upgrade', at, resumedAt: null }] })
    expect(shown?.change).toEqual({ kind: 'upgrade', since: at.toISOString() })
  })
})
