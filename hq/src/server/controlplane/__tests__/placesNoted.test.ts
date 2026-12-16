/**
 * The places a turn's tool call reads are noted for the call (conversations/placesRead.ts; adr-0206) by the two
 * operations that read a place without passing a project check: a person's own runs, and the projects under a
 * product. Without the note their answers reached a turn with no place, and showed to everyone in its conversation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ isSpaceProject: vi.fn(async () => false), getProduct: vi.fn(), entitled: vi.fn(async () => {}) }))
vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../../sessions/activeRuns', () => ({ resolveActiveRuns: async () => [{ title: 'Refunds audit' }] }))
vi.mock('../../../storage/workspaceStore', () => ({ SiteUnreachableError: class extends Error {} }))
vi.mock('../../../projects/personalProject', () => ({ isSpaceProject: h.isSpaceProject }))
vi.mock('../../../projects/membership', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../projects/membership')>()), projectsWithWork: async (ids: string[]) => new Set(ids.filter(id => id !== 'orchard')),
}))
vi.mock('../../../products/productReads', () => ({
  readProductPageAndSources: async (...args: unknown[]) => {
    const page = await h.getProduct(...args)
    return { page, projectIds: page.projects.map((p: { id: string }) => p.id) }
  },
}))
vi.mock('../roadmapOp', () => ({ readerForCaller: async () => ({ projects: new Map(), sees: new Set(), plans: new Set() }) }))
vi.mock('../authorize', () => ({ requireProjectEntitlement: h.entitled, requireRoleFloor: async () => {} }))
vi.mock('../runPerson', async importOriginal => ({
  ...(await importOriginal<typeof import('../runPerson')>()), actingPerson: async () => ({ userId: 'u1', role: 'MEMBER' }),
}))

import { readingPlaces } from '../../../conversations/placesRead'
import { listActiveRunsOp } from '../activeRunsOp'
import { getProductOp } from '../productOps'
import { projectTurn, turnCaller } from './turnFixtures'

beforeEach(() => {
  h.isSpaceProject.mockResolvedValue(false)
})

describe('list_active_runs', () => {
  it("in a person's own space reads their own runs, and notes their space", async () => {
    const { result, read } = await readingPlaces(() => listActiveRunsOp(turnCaller(), {}))
    expect(result.runs).toHaveLength(1)
    expect(read).toEqual(['person:u1'])
  })

  it("in a person's Your space project reads their own runs too", async () => {
    h.isSpaceProject.mockResolvedValue(true)
    expect((await readingPlaces(() => listActiveRunsOp(projectTurn(), {}))).read).toEqual(['person:u1'])
  })

  it("in a project reads the project's, checked as its place (authorize.ts), and notes no person", async () => {
    const { read } = await readingPlaces(() => listActiveRunsOp(projectTurn(), {}))
    expect(h.entitled).toHaveBeenCalledWith(expect.anything(), 'p1', 'list_active_runs', 'read')
    expect(read).toEqual([])
  })
})

describe('get_product', () => {
  it('notes every project it shows under the product, as its work or, for who sees only its tasks, as those', async () => {
    h.getProduct.mockResolvedValue({ id: 'prod-1', name: 'Shop', projects: [{ id: 'storefront', name: 'Storefront' }, { id: 'payments', name: 'Payments' }, { id: 'orchard', name: 'Orchard' }] })
    const { read } = await readingPlaces(() => getProductOp(turnCaller(), { productId: 'prod-1' }))
    expect(read).toEqual(['project:payments', 'project:storefront', 'tasks:orchard'])
  })

  it('notes nothing for a product that shows the caller no project', async () => {
    h.getProduct.mockResolvedValue({ id: 'prod-1', name: 'Shop', projects: [] })
    expect((await readingPlaces(() => getProductOp(turnCaller(), { productId: 'prod-1' }))).read).toEqual([])
  })
})
