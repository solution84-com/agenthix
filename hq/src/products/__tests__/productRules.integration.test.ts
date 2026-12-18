/**
 * The product tree's rules (spec, Products 1 to 8, and security rule 3): products nest without a loop, a project's
 * admins name the products it works on, a task names only those or ones under them at every door, and deleting a
 * product in use is refused with its counts unless forced.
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
import { createProduct, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import { createProduct as createProductAction, deleteProduct, updateProduct } from '../actions'
import { getProductUse } from '../queries'
import { getProjectProducts, setProjectProducts, setTaskProducts } from '../projectProductOperations'
import { holdProductTree } from '../projectProducts'
import { lockProjectOrder } from '../../projects/taskPlace'
import { createTask } from '../../projects/actions'
import { taskNow } from '../../projects/taskWire'
import { deleteProductOp, setProjectProductsOp, updateProductOp } from '../../server/controlplane/productOps'
import { createTaskOp, updateTaskOp } from '../../server/controlplane/taskWriteOps'
import { chatCtx, chatSession, connCtx } from '../../server/controlplane/__tests__/controlPlaneFixtures'
import { as, fernhill } from './fernhill'

const productsOf = async (taskId: string) =>
  (await prisma.taskProduct.findMany({ where: { taskId }, orderBy: { product: { name: 'asc' } }, select: { product: { select: { name: true } } } })).map(p => p.product.name)

describe('a product nests (rules 1 to 3) @SC-2505', () => {
  it('refuses a parent whose chain would reach the product, in words, at every door', async () => {
    const { ada, shop, checkout, gift } = await fernhill()
    await expect(updateProduct({ productId: shop.id, parentId: checkout.id }, as(ada)))
      .rejects.toMatchObject({ statusCode: 400, message: "Shop can't sit under Checkout: Checkout is already under Shop. Nothing was changed." })
    await expect(updateProduct({ productId: shop.id, parentId: shop.id }, as(ada))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateProductOp(connCtx(ada.id, { role: 'ADMIN' }), { productId: shop.id, parentId: checkout.id })).rejects.toMatchObject({ code: 'invalid' })
    await expect(updateProduct({ productId: gift.id, parentId: 'nothing' }, as(ada))).rejects.toMatchObject({ statusCode: 404 })
    expect((await prisma.product.findUniqueOrThrow({ where: { id: shop.id } })).parentId).toBeNull()
    const made = await createProductAction({ name: 'Payments', parentId: checkout.id }, as(ada))
    expect(made.parentId).toBe(checkout.id)
  })

  it('moving a product changes no task, only where it rolls up', async () => {
    const { ada, checkout, gift, shopProject, task } = await fernhill()
    await task(shopProject.id, 'Pay in instalments', [checkout])
    const before = await prisma.taskProduct.findMany({ orderBy: { taskId: 'asc' } })
    await updateProduct({ productId: checkout.id, parentId: gift.id }, as(ada))
    expect(await prisma.taskProduct.findMany({ orderBy: { taskId: 'asc' } })).toEqual(before)
  })
})

describe("a project's products (rules 6 and 8) @SC-2510", () => {
  it('only its admins set them, in order; the deprecated column is the first', async () => {
    const { dana, pat, shop, gift, mobile, shopProject } = await fernhill()
    await expect(setProjectProducts({ projectId: shopProject.id, productIds: [gift.id] }, as(pat))).rejects.toMatchObject({ statusCode: 403 })
    const view = await setProjectProducts({ projectId: shopProject.id, productIds: [gift.id, shop.id, mobile.id] }, as(dana))
    expect(view.products.map(p => p.name)).toEqual(['Gift cards', 'Shop', 'Mobile app'])
    expect(view.products[1]!.children.map(c => c.name)).toEqual(['Checkout', 'Mobile app', 'Storefront'])
    expect((await prisma.project.findUniqueOrThrow({ where: { id: shopProject.id } })).productId).toBe(gift.id)
    expect((await getProjectProducts({ projectId: shopProject.id }, as(pat))).products).toHaveLength(3)
    await expect(setProjectProductsOp(connCtx(pat.id), { projectId: shopProject.id, productIds: [] })).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('refuses taking off a product its tasks name, counting each task once', async () => {
    const { dana, shop, gift, storefront, checkout, shopProject, task } = await fernhill()
    await task(shopProject.id, 'Hero banner', [storefront, checkout])
    await task(shopProject.id, 'Basket', [shop])
    await expect(setProjectProducts({ projectId: shopProject.id, productIds: [gift.id] }, as(dana)))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/^Shop can't be removed: 2 tasks name it or a product under it\./) })
    // Storefront stays allowed when the project names it instead: only Basket is left without its product.
    await expect(setProjectProducts({ projectId: shopProject.id, productIds: [storefront.id, checkout.id] }, as(dana)))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/1 task names it/) })
    expect((await getProjectProducts({ projectId: shopProject.id }, as(dana))).products.map(p => p.name)).toEqual(['Shop', 'Gift cards'])
  })
})

describe("a task's products (rule 7, security rule 3) @SC-2511 @SC-2512 @SC-2517", () => {
  it('refuses a product its project does not work on, at every door, and takes one under a named one', async () => {
    const { ada, dana, storefront, gift, checkout, shopProject, treasury, task } = await fernhill()
    const wholesale = await createProduct({ name: 'Wholesale', slug: 'wholesale' })
    const card = await task(shopProject.id, 'Card', [])
    await chatSession(dana.id)
    await expect(setTaskProducts({ taskId: card.id, productIds: [wholesale.id] }, as(dana))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateTaskOp(connCtx(dana.id), { taskId: card.id, productIds: [wholesale.id] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(updateTaskOp(chatCtx(dana.id), { taskId: card.id, productIds: [storefront.id, wholesale.id] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(createTaskOp(connCtx(dana.id), { projectId: shopProject.id, title: 'New', productIds: [wholesale.id] })).rejects.toMatchObject({ code: 'invalid' })
    await expect(createTask({ projectId: shopProject.id, title: 'New', productIds: [wholesale.id] }, as(dana) as never)).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.task.count({ where: { title: 'New' } })).toBe(0)
    expect(await productsOf(card.id)).toEqual([])

    await setTaskProducts({ taskId: card.id, productIds: [storefront.id, gift.id] }, as(dana))
    expect(await productsOf(card.id)).toEqual(['Gift cards', 'Storefront'])
    expect((await taskNow(card.id, dana.id)).productIds?.sort()).toEqual([gift.id, storefront.id].sort())
    await updateTaskOp(connCtx(dana.id), { taskId: card.id, productIds: [checkout.id] })
    expect(await productsOf(card.id)).toEqual(['Checkout'])
    await updateTaskOp(connCtx(dana.id), { taskId: card.id, productIds: [] })
    expect(await productsOf(card.id)).toEqual([])
    // Treasury works on Checkout alone: Storefront is not under it.
    const settle = await task(treasury.id, 'Settle', [])
    await expect(setTaskProducts({ taskId: settle.id, productIds: [storefront.id] }, as(ada))).rejects.toMatchObject({ statusCode: 400 })
    await expect(setTaskProducts({ taskId: settle.id, productIds: [checkout.id] }, as(dana))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('a Planner sets them; a new task takes the project\'s one product, and none where it names two', async () => {
    const { dana, pat, storefront, gift, shopProject } = await fernhill()
    const launch = await createProject({ name: 'Spring launch', key: 'LNCH', accessLevel: 'PRIVATE' })
    await joinProjectAs(launch.id, dana.id, 'ADMIN')
    await prisma.projectProduct.create({ data: { projectId: launch.id, productId: storefront.id } })
    const made = await createTaskOp(connCtx(dana.id), { projectId: launch.id, title: 'Landing page' })
    expect(await productsOf(made.taskId)).toEqual(['Storefront'])
    const onScreen = await createTask({ projectId: shopProject.id, title: 'Gift wrap', productIds: [gift.id] }, as(pat) as never)
    expect(await productsOf(onScreen.id)).toEqual(['Gift cards'])
    const plain = await createTask({ projectId: shopProject.id, title: 'Nothing named' }, as(dana) as never)
    expect(await productsOf(plain.id)).toEqual([])
  })

  it('are its own: a subtask in another project takes none from its parent', async () => {
    const { ada, checkout, shopProject, treasury, task } = await fernhill()
    const parent = await task(treasury.id, 'Settlement', [checkout], { epic: true })
    const made = await createTaskOp(connCtx(ada.id), { projectId: shopProject.id, title: 'Show the settlement', parent: parent.id })
    expect(await productsOf(made.taskId)).toEqual([])
  })
})

describe('deleting a product (rule 4) @SC-2514', () => {
  it('deletes one nothing uses at once; only an organisation admin may', async () => {
    const { ada, dana } = await fernhill()
    const spare = await createProduct({ name: 'Spare', slug: 'spare' })
    await expect(deleteProduct({ productId: spare.id }, as(dana))).rejects.toMatchObject({ statusCode: 403 })
    expect(await deleteProduct({ productId: spare.id }, as(ada))).toEqual({ deleted: true, forced: false })
    expect(await prisma.product.count({ where: { id: spare.id } })).toBe(0)
  })

  it('refuses one in use with the counts the viewer may see, and changes nothing', async () => {
    const { ada, dana, checkout, shop, shopProject, task } = await fernhill()
    await task(shopProject.id, 'Pay in instalments', [checkout])
    await expect(deleteProduct({ productId: checkout.id }, as(ada)))
      .rejects.toMatchObject({ statusCode: 409, message: 'Checkout is in use: 1 project works on it, 1 task names it. Retire it, or delete it with force to take it off everything. Nothing was changed.' })
    // Only who may delete it asks. An organisation admin in neither project counts neither, and is told only that work
    // they can't see uses it.
    await expect(getProductUse({ productId: checkout.id }, as(dana))).rejects.toMatchObject({ statusCode: 403 })
    const robin = await createUserWithRole('ADMIN', { displayName: 'Robin' })
    expect(await getProductUse({ productId: checkout.id }, as(robin))).toEqual({ name: 'Checkout', children: 0, projects: 0, tasks: 0, unseen: true })
    expect(await getProductUse({ productId: shop.id }, as(ada))).toMatchObject({ children: 3, projects: 1, tasks: 0, unseen: false })
    await expect(deleteProductOp(connCtx(ada.id, { role: 'ADMIN' }), { productId: shop.id })).rejects.toMatchObject({ code: 'conflict' })
    expect(await prisma.product.count()).toBe(5)
  })

  it('one named between its count and its delete is refused, and keeps what names it', async () => {
    const { ada, shopProject, task } = await fernhill()
    const spare = await createProduct({ name: 'Spare', slug: 'spare' })
    const late = await task(shopProject.id, 'Named late', [])
    // Nothing named it when it was counted; a task names it as the delete begins.
    const begin = prisma.$transaction.bind(prisma)
    const spy = vi.spyOn(prisma, '$transaction').mockImplementationOnce((async (...args: Parameters<typeof begin>) => {
      await prisma.taskProduct.create({ data: { taskId: late.id, productId: spare.id } })
      return begin(...args)
    }) as never)
    try {
      await expect(deleteProduct({ productId: spare.id }, as(ada)))
        .rejects.toMatchObject({ statusCode: 409, message: 'Spare came into use as it was being deleted. Nothing was changed.' })
    } finally {
      spy.mockRestore()
    }
    expect(await prisma.product.count({ where: { id: spare.id } })).toBe(1)
    expect(await productsOf(late.id)).toEqual(['Spare'])
  })

  it('forced, takes it off every project and task and moves its children up to its parent', async () => {
    const { ada, shop, checkout, gift, storefront, shopProject, treasury, task } = await fernhill()
    const payments = await createProduct({ name: 'Payments', slug: 'payments', parentId: checkout.id })
    const basket = await task(shopProject.id, 'Basket', [shop, storefront])
    const settle = await task(treasury.id, 'Settle', [checkout])
    expect(await deleteProduct({ productId: checkout.id, force: true }, as(ada))).toEqual({ deleted: true, forced: true })
    expect((await prisma.product.findUniqueOrThrow({ where: { id: payments.id } })).parentId).toBe(shop.id)
    expect(await productsOf(settle.id)).toEqual([])
    expect(await prisma.projectProduct.count({ where: { projectId: treasury.id } })).toBe(0)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: treasury.id } })).productId).toBeNull()

    const done = await deleteProductOp(connCtx(ada.id, { role: 'ADMIN' }), { productId: shop.id, force: true })
    expect(done).toMatchObject({ deleted: true, forced: true })
    expect(await productsOf(basket.id)).toEqual(['Storefront'])
    expect((await prisma.product.findUniqueOrThrow({ where: { id: storefront.id } })).parentId).toBeNull()
    expect((await prisma.project.findUniqueOrThrow({ where: { id: shopProject.id } })).productId).toBe(gift.id)
  })
})

/**
 * A change held in a transaction of the test's own, under the lock the operation must take: the operation waits for it
 * and then sees it, or, taking no lock, goes ahead on what was there before.
 */
async function whileHeld(hold: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown>, then: () => Promise<unknown>) {
  let release!: () => void, ready!: () => void
  const released = new Promise<void>(r => { release = r }), held = new Promise<void>(r => { ready = r })
  const holding = prisma.$transaction(async (tx) => { await hold(tx); ready(); await released })
  await held
  const answer = then().then(() => 'done', (e: { statusCode?: number }) => e.statusCode)
  await new Promise(r => setTimeout(r, 300))
  release()
  await holding
  return answer
}

describe('changes at once keep the rules (R2-04)', () => {
  it('a task naming a product as its project stops working on it waits, then is refused @SC-2510 @SC-2511', async () => {
    const { dana, gift, shopProject, task } = await fernhill()
    const card = await task(shopProject.id, 'Card', [])
    const said = await whileHeld(async (tx) => {
      await lockProjectOrder(tx, shopProject.id)
      await tx.projectProduct.deleteMany({ where: { projectId: shopProject.id, productId: gift.id } })
    }, () => setTaskProducts({ taskId: card.id, productIds: [gift.id] }, as(dana)))
    expect(said).toBe(400)
    expect(await productsOf(card.id)).toEqual([])
  })

  it('two moves at once, each harmless by itself, can\'t close a loop @SC-2505', async () => {
    const { ada, storefront, gift } = await fernhill()
    const said = await whileHeld(async (tx) => {
      await holdProductTree(tx)
      await tx.product.update({ where: { id: gift.id }, data: { parentId: storefront.id } })
    }, () => updateProduct({ productId: storefront.id, parentId: gift.id }, as(ada)))
    expect(said).toBe(400)
    expect((await prisma.product.findUniqueOrThrow({ where: { id: storefront.id } })).parentId).not.toBe(gift.id)
  })
})
