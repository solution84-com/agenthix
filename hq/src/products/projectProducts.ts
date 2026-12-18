/**
 * The products a project works on (rule 6), and the products a task names (rule 7). A project's admins choose them
 * from the organisation's products, from any tree; a task names any of them, or ones under them. `Project.productId`
 * is deprecated: hq writes it as the first named product, or null, and reads nothing from it. No auth here: the
 * operations check who may (projectProductOperations.ts, the task doors).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { TASK_PRODUCTS_MAX } from '@agenthix/core'
import { lockProjectOrder } from '../projects/taskPlace'
import { productForest, subtreeIds, underAny, type ProductNode, type ProductTreeNode } from './productTree'

type Db = Pick<Prisma.TransactionClient, 'product' | 'projectProduct'>

/**
 * Holds the products a project works on, and what its tasks name, until the transaction ends: taking one off and a
 * task naming it are then one after the other, never both checked against what the other is changing (rules 7, 8). It
 * is the project's order lock, which making a task takes before anything else.
 */
export const holdProjectProducts = (tx: Prisma.TransactionClient, projectId: string): Promise<void> => lockProjectOrder(tx, projectId)

/** Holds the product tree as it is until the transaction ends: two moves at once can't close a loop between them (rule 1). */
export async function holdProductTree(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('product-tree'), 0)`
}

export async function allProductNodes(db: Pick<Prisma.TransactionClient, 'product'> = prisma): Promise<ProductNode[]> {
  return db.product.findMany({ select: { id: true, name: true, parentId: true } })
}

export async function namedProductIds(projectId: string, db: Pick<Prisma.TransactionClient, 'projectProduct'> = prisma): Promise<string[]> {
  const rows = await db.projectProduct.findMany({ where: { projectId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { productId: true } })
  return rows.map(r => r.productId)
}

/** The products a task of the project may name: each named one and everything under it. */
export async function productsATaskMayName(projectId: string, db: Db = prisma): Promise<Set<string>> {
  const [named, all] = await Promise.all([namedProductIds(projectId, db), allProductNodes(db)])
  return underAny(all, named)
}

export const PRODUCT_NOT_WORKED_ON = "That product is not one this task's project works on, nor under one. Nothing was changed."



/**
 * The products a task may name (security rule 3): undefined leaves them; a list is all of them, [] none, each one its
 * project names or one under it, at every door.
 */
export async function checkedTaskProducts(projectId: string, productIds: unknown, db: Db = prisma): Promise<string[] | undefined> {
  if (productIds === undefined) return undefined
  if (productIds === null) return []
  if (!Array.isArray(productIds) || productIds.length > TASK_PRODUCTS_MAX || !productIds.every(id => typeof id === 'string' && id !== '')) {
    throw new HttpError(400, `Name a task's products as a list of at most ${TASK_PRODUCTS_MAX} ids. Nothing was changed.`)
  }
  const wanted = [...new Set(productIds as string[])]
  if (wanted.length === 0) return []
  const allowed = await productsATaskMayName(projectId, db)
  if (!wanted.every(id => allowed.has(id))) throw new HttpError(400, PRODUCT_NOT_WORKED_ON)
  return wanted
}

/** A new task's products when none are named: the project's one product, when it names exactly one. */
export async function defaultTaskProducts(projectId: string, db: Pick<Prisma.TransactionClient, 'projectProduct'> = prisma): Promise<string[]> {
  const named = await namedProductIds(projectId, db)
  return named.length === 1 ? [named[0]!] : []
}

/** Replaces a task's products with these, already checked. */
export async function writeTaskProducts(tx: Pick<Prisma.TransactionClient, 'taskProduct'>, taskId: string, productIds: readonly string[]): Promise<void> {
  await tx.taskProduct.deleteMany({ where: { taskId, productId: { notIn: [...productIds] } } })
  if (productIds.length > 0) await tx.taskProduct.createMany({ data: productIds.map(productId => ({ taskId, productId })), skipDuplicates: true })
}

/** Each task's products, by id, in the order of the products' names. */
export async function productIdsOfTasks(taskIds: readonly string[]): Promise<Map<string, string[]>> {
  if (taskIds.length === 0) return new Map()
  const rows = await prisma.taskProduct.findMany({
    where: { taskId: { in: [...taskIds] } }, orderBy: [{ product: { name: 'asc' } }, { productId: 'asc' }], select: { taskId: true, productId: true },
  })
  const out = new Map<string, string[]>()
  for (const r of rows) out.set(r.taskId, [...(out.get(r.taskId) ?? []), r.productId])
  return out
}

export type ProjectProductsView = {
  /** Each named product, in the project's order, with its tree beneath it (the picker). */
  products: Array<ProductTreeNode & { parentId: string | null; status: 'active' | 'sunset' }>
}

export async function projectProductsView(projectId: string): Promise<ProjectProductsView> {
  const [named, all, statuses] = await Promise.all([
    namedProductIds(projectId), allProductNodes(), prisma.product.findMany({ where: { status: 'sunset' }, select: { id: true } }),
  ])
  const byId = new Map(all.map(p => [p.id, p]))
  const sunset = new Set(statuses.map(s => s.id))
  return {
    products: named.flatMap(id => {
      const p = byId.get(id)
      if (!p) return []
      const under = subtreeIds(all, id)
      const [tree] = productForest(all.filter(n => under.has(n.id)).map(n => (n.id === id ? { ...n, parentId: null } : n)))
      return tree ? [{ ...tree, parentId: p.parentId, status: sunset.has(id) ? 'sunset' as const : 'active' as const }] : []
    }),
  }
}

function blockedRemoval(name: string, count: number): string {
  return `${name} can't be removed: ${count} ${count === 1 ? 'task names' : 'tasks name'} it or a product under it. ` +
    'Take it off those tasks first. Nothing was changed.'
}

/**
 * The products the project works on, in this order, replacing the list. A product taken off is refused while a task
 * of the project names it or one under it that no product left on the list covers (rule 8), counting each task once.
 * Writes the deprecated `Project.productId` as the first, or null.
 */
export async function setProjectProducts(projectId: string, productIds: unknown): Promise<ProjectProductsView> {
  if (!Array.isArray(productIds) || productIds.length > 50 || !productIds.every(id => typeof id === 'string' && id !== '')) {
    throw new HttpError(400, 'Name the products as a list of at most 50 ids. Nothing was changed.')
  }
  const wanted = [...new Set(productIds as string[])]
  await prisma.$transaction(async (tx) => {
    await holdProjectProducts(tx, projectId)
    const all = await allProductNodes(tx)
    const known = new Set(all.map(p => p.id))
    if (!wanted.every(id => known.has(id))) throw new HttpError(404, 'Product not found')
    const before = await namedProductIds(projectId, tx)
    const allowedAfter = underAny(all, wanted)
    for (const id of before.filter(b => !wanted.includes(b))) {
      const stranded = [...subtreeIds(all, id)].filter(s => !allowedAfter.has(s))
      const count = stranded.length === 0 ? 0 : await tx.task.count({ where: { projectId, products: { some: { productId: { in: stranded } } } } })
      if (count > 0) throw new HttpError(409, blockedRemoval(all.find(p => p.id === id)?.name ?? 'That product', count))
    }
    await tx.projectProduct.deleteMany({ where: { projectId, productId: { notIn: wanted } } })
    for (const [position, productId] of wanted.entries()) {
      await tx.projectProduct.upsert({
        where: { projectId_productId: { projectId, productId } },
        create: { projectId, productId, position },
        update: { position },
      })
    }
    await tx.project.update({ where: { id: projectId }, data: { productId: wanted[0] ?? null } })
  })
  return projectProductsView(projectId)
}

/**
 * The deprecated way of filing a project under one product (`updateProject`'s `productId`, an organisation admin's):
 * a product becomes the project's first named one, keeping the others; null takes its first named one off, as
 * `setProjectProducts` would.
 */
export async function fileProjectUnderProduct(projectId: string, productId: string | null): Promise<void> {
  const named = await namedProductIds(projectId)
  const next = productId === null ? named.slice(1) : [productId, ...named.filter(id => id !== productId)]
  await setProjectProducts(projectId, next)
}
