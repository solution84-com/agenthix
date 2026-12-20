/**
 * Reads by product (spec rules 9 to 11, security rules 1, 2 and 4): a product's page counts each task once, names only
 * projects its viewer may see, and reads its plan through the roadmap's own read; the roadmap filters and groups by
 * product; list_tasks takes a product.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { prisma } from '../../test/db'
import { createProject, joinProjectAs } from '../../test/factories'
import { getProduct, getProductBySlug } from '../queries'
import { getRoadmap } from '../../projects/planning/roadmapRead'
import { getProductOp } from '../../server/controlplane/productOps'
import { getRoadmapOp } from '../../server/controlplane/roadmapOp'
import { listTasksOp } from '../../server/controlplane/taskListOp'
import { chatSession, claims, connCtx } from '../../server/controlplane/__tests__/controlPlaneFixtures'
import { as, fernhill } from './fernhill'

/** Fernhill's plan: two sibling products on one epic, a product and its own parent on another, and a private one. */
async function planned() {
  const f = await fernhill()
  const day = await prisma.milestone.create({ data: { projectId: f.shopProject.id, name: 'Spring sale', number: 900, date: new Date('2027-03-01') } })
  const both = await f.task(f.shopProject.id, 'One-page checkout', [f.checkout, f.storefront], { epic: true, milestoneId: day.id })
  const nested = await f.task(f.shopProject.id, 'Pay in instalments', [f.shop, f.checkout], { epic: true })
  const banner = await f.task(f.shopProject.id, 'Hero banner', [f.storefront])
  const giftEpic = await f.task(f.shopProject.id, 'Gift card balance', [f.gift], { epic: true })
  const plain = await f.task(f.shopProject.id, 'Tidy the backlog', [], { epic: true })
  const secret = await f.task(f.treasury.id, 'Secret settlement', [f.checkout], { epic: true })
  return { ...f, day, both, nested, banner, giftEpic, plain, secret }
}

const titles = (cards: ReadonlyArray<{ title: string }>) => cards.map(c => c.title).sort()

describe('totals count each task once (rule 11) @SC-2508', () => {
  it('a task naming two siblings, and one naming a product and its parent, count once in Shop and in each child', async () => {
    const { dana, shop, both, nested } = await planned()
    const page = await getProduct({ productId: shop.id }, as(dana))
    expect(page.tasks).toBe(3)
    expect(page.cards).toBe(2)
    expect(page.children.map(c => [c.name, c.tasks, c.cards])).toEqual([['Checkout', 2, 2], ['Mobile app', 0, 0], ['Storefront', 2, 1]])
    expect(page.plan.map(s => [s.milestone.name, titles(s.cards)])).toEqual([['Spring sale', [both.title]]])
    expect(titles(page.noMilestone)).toEqual([nested.title])
    expect(page.plan[0]!.cards[0]!.products.map(p => p.name)).toEqual(['Checkout', 'Storefront'])
  })
})

describe('security rule 1: a product names only projects the viewer may see @SC-2509', () => {
  it('a private project is neither named nor counted, on screen or through a connection', async () => {
    const { ada, dana, una, shop, checkout, treasury, secret } = await planned()
    for (const page of [
      await getProduct({ productId: shop.id }, as(dana)),
      await getProductBySlug({ slug: 'shop' }, as(dana)),
      (await getProductOp(connCtx(dana.id), { productId: shop.id })).product,
    ]) {
      // Treasury works on Checkout, under Shop: it works on Shop too, for whoever may see it.
      expect(page.projects.map(p => p.name)).toEqual(['Shop'])
      const text = JSON.stringify(page)
      for (const hidden of ['Treasury', treasury.key, secret.title]) expect(text).not.toContain(hidden)
      expect(page.tasks).toBe(3)
      expect(page.children.find(c => c.name === 'Checkout')).toMatchObject({ tasks: 2, cards: 2 })
    }
    const asAda = await getProduct({ productId: shop.id }, as(ada))
    expect(asAda.projects.map(p => p.name).sort()).toEqual(['Shop', 'Treasury'])
    expect(asAda.children.find(c => c.name === 'Checkout')).toMatchObject({ tasks: 3, cards: 3 })
    // Checkout's page lists the projects that name it or a product under it: Shop names the product above it.
    expect((await getProduct({ productId: checkout.id }, as(ada))).projects.map(p => p.name)).toEqual(['Treasury'])
    expect((await getProduct({ productId: checkout.id }, as(dana))).projects).toEqual([])
    const asUna = await getProduct({ productId: checkout.id }, as(una))
    expect([asUna.projects, asUna.plan, asUna.noMilestone, asUna.tasks]).toEqual([[], [], [], 0])
  })
})

describe('security rule 2: a run reads a product within its boundary @SC-2509', () => {
  it('a run in Spring launch reading Shop sees only Spring launch', async () => {
    const { dana, shop, storefront, task } = await planned()
    const launch = await createProject({ name: 'Spring launch', key: 'LNCH', accessLevel: 'PRIVATE' })
    await joinProjectAs(launch.id, dana.id, 'ADMIN')
    await prisma.projectProduct.create({ data: { projectId: launch.id, productId: storefront.id } })
    await task(launch.id, 'Launch page', [storefront], { epic: true })
    await chatSession(dana.id)
    const asRun = await getProductOp({ kind: 'run', claims: claims({ role: null, userId: dana.id, projectId: launch.id }) }, { productId: shop.id })
    expect(asRun.product.projects.map(p => p.name)).toEqual(['Spring launch'])
    expect(titles(asRun.product.noMilestone)).toEqual(['Launch page'])
    expect(asRun.product.plan).toEqual([])
  })
})

describe("security rule 4: a product's plan counts only what the viewer sees @SC-2509", () => {
  it('a Planner reads the cards as on the roadmap; a non-member of a private project reads none of its', async () => {
    const { pat, ada, checkout, both, nested, secret } = await planned()
    const asPat = await getProduct({ productId: checkout.id }, as(pat))
    expect(titles([...asPat.plan.flatMap(s => s.cards), ...asPat.noMilestone])).toEqual(titles([both, nested]))
    expect(asPat.tasks).toBe(2)
    const asAda = await getProduct({ productId: checkout.id }, as(ada))
    expect(titles([...asAda.plan.flatMap(s => s.cards), ...asAda.noMilestone])).toEqual(titles([both, nested, secret]))
  })
})

describe('operational work in a product’s plan @SC-2507', () => {
  it('has the epics that are operational by themselves or from a plain task above, each once, and counts them', async () => {
    const { ada, dana, task, shopProject, treasury, checkout, day } = await planned(), since = { operationalSince: new Date('2026-01-01') }
    const upkeep = await task(shopProject.id, 'Upkeep', [checkout], { epic: true, ...since })
    const chore = await task(shopProject.id, 'This year’s patches', [], { operationalSince: new Date('2026-02-01') })
    const patch = await task(shopProject.id, 'January patch', [checkout], { epic: true, parentId: chore.id })
    // In another card: in that one's count, as on the roadmap.
    await task(shopProject.id, 'Part of the patch', [checkout], { epic: true, parentId: patch.id })
    // Due for a milestone of its own: that milestone's.
    await task(shopProject.id, 'Planned after all', [checkout], { epic: true, parentId: chore.id, milestoneId: day.id })
    const pager = await task(treasury.id, 'Pager', [checkout], { epic: true, ...since })
    const page = await getProduct({ productId: checkout.id }, as(dana))
    expect(page.operational.map(c => c.title)).toEqual([upkeep.title, patch.title])
    expect(titles(page.plan.flatMap(s => s.cards))).toContain('Planned after all')
    expect(page.cards).toBe(page.plan.flatMap(s => s.cards).length + page.noMilestone.length + 2)
    expect(titles((await getProduct({ productId: checkout.id }, as(ada))).operational)).toEqual([patch.title, pager.title, upkeep.title].sort())
  })
})

describe('the roadmap by product', () => {
  it('filters to the chosen products or ones under them, and changes no total @SC-2515', async () => {
    const { dana, shop, gift, both, nested, giftEpic } = await planned()
    const all = await getRoadmap({ groupBy: 'date' }, as(dana) as never)
    const shopOnly = await getRoadmap({ groupBy: 'date', productIds: [shop.id] }, as(dana) as never)
    expect(titles(shopOnly.groups.flatMap(g => [...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])]))).toEqual(titles([both, nested]))
    expect(shopOnly.groups[0]!.sections[0]!.total).toEqual(all.groups[0]!.sections[0]!.total)
    expect(shopOnly.options.products.map(p => p.name)).toEqual(['Gift cards', 'Shop', 'Checkout', 'Storefront'])
    const giftOnly = await getRoadmapOp(connCtx(dana.id), { productIds: [gift.id] })
    expect(giftOnly.noMilestone!.map(c => [c.title, c.products])).toEqual([[giftEpic.title, [{ productId: gift.id, name: 'Gift cards' }]]])
  })

  it('groups a card under each product it names itself, and No product holds the rest @SC-2516', async () => {
    const { dana, both, nested, giftEpic, plain } = await planned()
    const roadmap = await getRoadmap({ groupBy: 'product' }, as(dana) as never)
    const groups = roadmap.groups.map(g => [g.product?.name ?? g.kind, titles([...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])])])
    expect(groups).toEqual([
      ['Gift cards', [giftEpic.title]], ['Shop', [nested.title]], ['Checkout', titles([both, nested])], ['Storefront', [both.title]],
      ['noProduct', [plain.title]],
    ])
    const tool = await getRoadmapOp(connCtx(dana.id), { groupBy: 'product' })
    expect(tool.products!.map(g => ('name' in g ? g.name : 'none'))).toEqual(['Gift cards', 'Shop', 'Checkout', 'Storefront', 'none'])
  })
})

describe('list_tasks by product @SC-2517', () => {
  it('lists the tasks that name the product or one under it, each once', async () => {
    const { dana, shop, storefront, shopProject, both, nested, banner } = await planned()
    const under = await listTasksOp(connCtx(dana.id), { projectId: shopProject.id, productId: shop.id })
    expect(titles(under.tasks)).toEqual(titles([both, nested, banner]))
    const front = await listTasksOp(connCtx(dana.id), { projectId: shopProject.id, productId: storefront.id })
    expect(titles(front.tasks)).toEqual(titles([both, banner]))
    expect(front.tasks.find(t => t.title === banner.title)?.productIds).toEqual([storefront.id])
  })
})
