/**
 * Deleting a product (rule 4). One nothing uses is deleted at once. One in use — named by a project or a task, or with
 * child products — is refused with the counts unless forced; forced, it is taken off every project and task that names
 * it, its child products move up to its own parent, and it is deleted, all at once. Retiring it (`sunset`) is the
 * other way out. Counts say only what the viewer may see: a private project they aren't in, and the tasks of a project
 * whose tasks they don't see, are neither named nor counted, only that work they can't see uses it.
 */
import { HttpError, prisma } from 'wasp/server'
import { projectsVisibleTo, type ProjectViewer } from './productViewer'
import { holdProductTree } from './projectProducts'

export type ProductUse = {
  name: string
  /** Its direct child products, which a force delete moves up to its parent. */
  children: number
  /** The projects the viewer may see that name it. */
  projects: number
  /** The tasks the viewer sees that name it, each once. */
  tasks: number
  /** Whether anything they can't see names it besides. */
  unseen: boolean
}

export const inUse = (u: ProductUse): boolean => u.children + u.projects + u.tasks > 0 || u.unseen

/** `sees`: the projects whose tasks the viewer sees. */
export async function productUse(productId: string, viewer: ProjectViewer, sees: ReadonlySet<string>): Promise<ProductUse> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { name: true, _count: { select: { children: true, workedOnBy: true, tasks: true } } },
  })
  if (!product) throw new HttpError(404, 'Product not found')
  const [projects, tasks] = await Promise.all([
    prisma.project.count({ where: { AND: [projectsVisibleTo(viewer), { products: { some: { productId } } }] } }),
    prisma.task.count({ where: { projectId: { in: [...sees] }, products: { some: { productId } } } }),
  ])
  const { children, workedOnBy, tasks: allTasks } = product._count
  return { name: product.name, children, projects, tasks, unseen: workedOnBy > projects || allTasks > tasks }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function useWords(u: ProductUse): string {
  const parts = [
    u.projects > 0 ? plural(u.projects, 'project works on it', 'projects work on it') : null,
    u.tasks > 0 ? plural(u.tasks, 'task names it', 'tasks name it') : null,
    u.children > 0 ? plural(u.children, 'child product', 'child products') : null,
    u.unseen ? 'work you can\'t see uses it' : null,
  ].filter(Boolean)
  return parts.join(', ')
}

export async function deleteProduct(productId: string, viewer: ProjectViewer, sees: ReadonlySet<string>, force = false): Promise<{ deleted: true; forced: boolean }> {
  if (force !== true && force !== false) throw new HttpError(400, 'force is true or false')
  const use = await productUse(productId, viewer, sees)
  if (inUse(use) && !force) {
    throw new HttpError(409, `${use.name} is in use: ${useWords(use)}. Retire it, or delete it with force to take it off everything. Nothing was changed.`)
  }
  const cameIntoUse = () => new HttpError(409, `${use.name} came into use as it was being deleted. Nothing was changed.`)
  const forced = await prisma.$transaction(async (tx) => {
    // Its children move up to its parent: the tree is held first, as a move holds it (productService.ts).
    await holdProductTree(tx)
    // Held until it is deleted: a project or task naming it meanwhile waits, then finds it gone.
    await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`
    const product = await tx.product.findUnique({ where: { id: productId }, select: { parentId: true } })
    if (!product) throw new HttpError(404, 'Product not found')
    // Asked again under the hold: what named it since it was counted is not taken off without force.
    const [tasks, projects, children] = await Promise.all([
      tx.taskProduct.count({ where: { productId } }),
      tx.projectProduct.count({ where: { productId } }),
      tx.product.count({ where: { parentId: productId } }),
    ])
    const usedNow = tasks + projects + children > 0
    if (usedNow && !force) throw cameIntoUse()
    const naming = await tx.projectProduct.findMany({ where: { productId }, select: { projectId: true } })
    await tx.taskProduct.deleteMany({ where: { productId } })
    await tx.projectProduct.deleteMany({ where: { productId } })
    await tx.product.updateMany({ where: { parentId: productId }, data: { parentId: product.parentId } })
    // The deprecated column stays the first product each project still names.
    for (const { projectId } of naming) {
      const first = await tx.projectProduct.findFirst({ where: { projectId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { productId: true } })
      await tx.project.update({ where: { id: projectId }, data: { productId: first?.productId ?? null } })
    }
    await tx.project.updateMany({ where: { productId }, data: { productId: null } })
    await tx.product.delete({ where: { id: productId } })
    return usedNow
  }).catch((err: unknown) => {
    // Named by something made while it was being deleted: nothing was changed.
    if ((err as { code?: string } | null)?.code === 'P2003') throw cameIntoUse()
    throw err
  })
  return { deleted: true, forced }
}
