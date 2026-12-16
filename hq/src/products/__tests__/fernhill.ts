/**
 * Fernhill's products, for the product tree's integration tests: Shop, with Storefront, Checkout and Mobile app under
 * it, and Gift cards. The Shop project (private) works on Shop and Gift cards; Treasury (private) works on Checkout.
 * Ada is an organisation admin and a member of both; Dana is Shop's admin; Pat plans Shop; Una is in neither.
 */
import { prisma } from '../../test/db'
import { createProduct, createProject, createUserWithRole, epicTypeOf, joinProjectAs } from '../../test/factories'

let number = 0

export async function fernhill() {
  number = 0
  const [ada, dana, pat, una] = [
    await createUserWithRole('ADMIN', { displayName: 'Ada' }), await createUserWithRole('MEMBER', { displayName: 'Dana' }),
    await createUserWithRole('MEMBER', { displayName: 'Pat' }), await createUserWithRole('MEMBER', { displayName: 'Una' }),
  ]
  const shop = await createProduct({ name: 'Shop', slug: 'shop' })
  const storefront = await createProduct({ name: 'Storefront', slug: 'storefront', parentId: shop.id })
  const checkout = await createProduct({ name: 'Checkout', slug: 'checkout', parentId: shop.id })
  const mobile = await createProduct({ name: 'Mobile app', slug: 'mobile-app', parentId: shop.id })
  const gift = await createProduct({ name: 'Gift cards', slug: 'gift-cards' })
  const shopProject = await createProject({ name: 'Shop', key: 'SHOP', accessLevel: 'PRIVATE' })
  const treasury = await createProject({ name: 'Treasury', key: 'TRSY', accessLevel: 'PRIVATE' })
  await joinProjectAs(shopProject.id, dana!.id, 'ADMIN')
  await joinProjectAs(shopProject.id, pat!.id, 'PLANNER')
  await joinProjectAs(shopProject.id, ada!.id, 'MEMBER')
  await joinProjectAs(treasury.id, ada!.id, 'ADMIN')
  await prisma.projectProduct.createMany({ data: [
    { projectId: shopProject.id, productId: shop.id, position: 0 },
    { projectId: shopProject.id, productId: gift.id, position: 1 },
    { projectId: treasury.id, productId: checkout.id, position: 0 },
  ] })
  await prisma.project.update({ where: { id: shopProject.id }, data: { productId: shop.id } })
  await prisma.project.update({ where: { id: treasury.id }, data: { productId: checkout.id } })

  /** A task naming these products; `epic` makes it one of its project's epics, a card on the roadmap. */
  const task = async (projectId: string, title: string, products: ReadonlyArray<{ id: string }>, more: Record<string, unknown> & { epic?: boolean } = {}) => {
    const { epic, ...rest } = more
    const typeId = epic ? await epicTypeOf(projectId) : undefined
    const made = await prisma.task.create({
      data: { projectId, title, number: ++number, state: 'TODO', onBehalfOfUserId: dana!.id, ...(typeId ? { typeId } : {}), ...rest } as never,
    })
    if (products.length > 0) await prisma.taskProduct.createMany({ data: products.map(p => ({ taskId: made.id, productId: p.id })) })
    return made
  }
  return { ada: ada!, dana: dana!, pat: pat!, una: una!, shop, storefront, checkout, mobile, gift, shopProject, treasury, task }
}

export const as = (user: { id: string }) => ({ user, entities: {} }) as never
