/**
 * Billing keeps every call's spend and names no one else's personal project (spaces spec S2, SR4): the profiles, the
 * usage report grouped by project and the usage export fold other people's personal projects into one row, "Personal
 * projects", with their figures summed, and still name the reader's own.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))

import { prisma } from '../../test/db'
import { createProject, joinProjectAs } from '../../test/factories'
import { proofWorld, addDanasProjects, SENTINEL, type ProofWorld } from '../../spaces/__tests__/spacesProofWorld'
import { as } from '../../spaces/__tests__/spacesProofEntries'
import { getBillingProfiles, getUsageReport } from '../operations'
import { usageExportHandler } from '../exportApi'
import { monthOf } from '../months'
import { PERSONAL_PROJECTS_KEY } from '../report'

const month = () => monthOf(new Date(), 'UTC')

async function used(w: ProofWorld, projectId: string, userId: string, callId: string, amountMicros: bigint) {
  await prisma.usageEntry.create({ data: { at: new Date(), kind: 'CALL', callId, purpose: 'worker', providerId: 'p', providerName: 'P', model: 'm', inputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, audioMs: 0, characters: 0, amountMicros, currency: 'USD', basis: 'ACTUAL', billingProfileId: w.billing.id, projectId, agentId: w.agent.id, userId } })
}

/** Dana's two personal projects, 7000 each (the world's), Robin's own, 3000, and Expense handbook, 1000. */
async function spent() {
  const w = await proofWorld()
  await addDanasProjects(w)
  const robins = await createProject({ name: 'Robin notes', key: 'RBNN', personalOwnerId: w.people.robin.id, billingProfileId: w.billing.id })
  await joinProjectAs(robins.id, w.people.robin.id, 'ADMIN')
  await used(w, robins.id, w.people.robin.id, 'robin-1', 3000n)
  await used(w, w.projects.handbook.id, w.people.auditor.id, 'handbook-1', 1000n)
  return { w, robins }
}

async function exported(userId: string): Promise<string> {
  let out = ''
  const res = { status: () => res, json: () => res, setHeader: () => res, write: (s: string) => { out += s; return true }, end: () => res, destroy: () => res }
  await usageExportHandler({ query: { month: month() } } as never, res as never, { user: { id: userId } } as never)
  return out
}

describe("billing names no one else's personal project (SR4) @SC-2297", () => {
  it('the usage report by project folds them into one row with their figures summed, and names the reader’s own', async () => {
    const { w } = await spent()
    const report = await getUsageReport({ month: month(), groupBy: 'project' }, as(w.people.robin))
    expect(report.rows.map(r => r.name).sort()).toEqual(['Expense handbook', 'Personal projects', 'Robin notes'])
    const folded = report.rows.find(r => r.key === PERSONAL_PROJECTS_KEY)!
    expect(folded.totals).toEqual([expect.objectContaining({ currency: 'USD', basis: 'ACTUAL', amountMicros: 14000, calls: 2, inputTokens: 10, outputTokens: 10 })])
    expect(JSON.stringify(report)).not.toContain(SENTINEL)
  })

  it('the profiles keep the whole month’s spend, and list and count only shared projects and the reader’s own', async () => {
    const { w } = await spent()
    const profile = (await getBillingProfiles(undefined as never, as(w.people.robin))).profiles.find(p => p.id === w.billing.id)!
    expect(profile.projects.map(p => p.name)).toEqual(['Expense handbook', 'Finance operations', 'Launch costing', 'Robin notes', 'Supplier review'])
    expect(profile.projectCount).toBe(5)
    expect(profile.thisMonth).toEqual([{ currency: 'USD', basis: 'ACTUAL', amountMicros: 18000 }])
  })

  it('the export gives every call, a call in someone else’s personal project under Personal projects', async () => {
    const { w } = await spent()
    const csv = await exported(w.people.robin.id)
    const lines = csv.trim().split(/\r\n/)
    expect(lines).toHaveLength(1 + 4)
    expect(lines.filter(l => l.includes(',Personal projects,'))).toHaveLength(2)
    expect(csv).toContain(',Robin notes,')
    // The world's call ids carry the sentinel; the names of Dana's projects must not appear.
    expect(csv).not.toMatch(new RegExp(`${SENTINEL} (personal|talk)`))
  })
})
