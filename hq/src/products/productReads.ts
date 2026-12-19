/**
 * A product's page, read for its viewer (rules 9 to 11): who works on it, its plan, its child products, and its counts.
 * A project is listed only to a viewer who may see it (security rules 1 and 2): a private project they aren't in is
 * neither named nor counted. The plan is the roadmap's own read given the product (security rule 4), so the two always
 * agree and a viewer sees of each project what their role there gives them. Every count over products counts each task
 * once: nothing here adds one product's count to another's.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Reader, PlanCard } from '../projects/planning/planCards'
import { operationalCards } from '../projects/planning/operationalLane'
import { EVERY_PROJECT } from '../projects/planning/roadmapFrom'
import { readRoadmap } from '../projects/planning/roadmapRead'
import type { MilestoneNamed } from '../projects/planning/roadmapTypes'
import { projectsVisibleTo, type ProjectViewer } from './productViewer'
import { allProductNodes } from './projectProducts'
import { forestOrder, subtreeIds, type ProductNode } from './productTree'

export type ProductPlanSection = { milestone: MilestoneNamed; cards: PlanCard[] }

export type ProductPage = {
  id: string
  name: string
  slug: string
  description: string | null
  vision: string | null
  status: 'active' | 'sunset'
  parent: { id: string; name: string; slug: string } | null
  parentId: string | null
  /** Each project the viewer may see that names the product or one under it, last changed first. */
  projects: Array<{ id: string; key: string; name: string; description: string | null; space: { id: string; name: string } | null }>
  /** Its child products, by name, each with its cards and tasks counted as the viewer sees them. */
  children: Array<{ id: string; name: string; slug: string; status: 'active' | 'sunset'; cards: number; tasks: number; childCount: number }>
  /** The tasks the viewer sees that name it or a product under it, each once. */
  tasks: number
  /** Its cards (topmost epics and initiatives naming it or a product under it), each once. */
  cards: number
  /** Its plan, as the roadmap reads it given this product: the milestones with any of its cards, next first. */
  plan: ProductPlanSection[]
  /** Its cards due for no milestone. */
  noMilestone: PlanCard[]
  /** Its epics and initiatives that are operational by themselves. */
  operational: PlanCard[]
}

/** The tasks the reader sees that name any of these products, each counted once. */
export async function tasksNaming(productIds: Iterable<string>, sees: ReadonlySet<string>): Promise<number> {
  return prisma.task.count({ where: { archived: false, projectId: { in: [...sees] }, products: { some: { productId: { in: [...productIds] } } } } })
}

const cardsUnder = (cards: readonly PlanCard[], under: ReadonlySet<string>): number =>
  new Set(cards.filter(c => c.products.some(p => under.has(p.id))).map(c => c.id)).size

export async function readProductPage(where: { id: string } | { slug: string }, viewer: ProjectViewer, reader: Reader): Promise<ProductPage> {
  return (await readProductPageAndSources(where, viewer, reader)).page
}

/**
 * The page and every project its answer carries something of: the projects listed, and those of its cards. A turn's
 * reply notes each as read (conversations/placesRead.ts).
 */
export async function readProductPageAndSources(
  where: { id: string } | { slug: string }, viewer: ProjectViewer, reader: Reader,
): Promise<{ page: ProductPage; projectIds: string[] }> {
  const product = await prisma.product.findUnique({
    where,
    select: {
      id: true, name: true, slug: true, description: true, vision: true, status: true,
      parent: { select: { id: true, name: true, slug: true } },
      children: { select: { id: true, name: true, slug: true, status: true, _count: { select: { children: true } } }, orderBy: { name: 'asc' } },
    },
  })
  if (!product) throw new HttpError(404, 'Product not found')
  const all: ProductNode[] = await allProductNodes()
  const tree = subtreeIds(all, product.id)
  const [projects, roadmap, tasks, operational, childTasks] = await Promise.all([
    prisma.project.findMany({
      where: { AND: [projectsVisibleTo(viewer), { products: { some: { productId: { in: [...tree] } } } }] },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, key: true, name: true, description: true, space: { select: { id: true, name: true } } },
    }),
    readRoadmap({
      reader, filter: { productIds: [product.id], noMilestone: true }, chosen: EVERY_PROJECT, works: new Set(), products: tree, productOrder: forestOrder(all),
    }, 'date'),
    tasksNaming(tree, reader.sees),
    operationalCards(tree, reader),
    Promise.all(product.children.map(c => tasksNaming(subtreeIds(all, c.id), reader.sees))),
  ])
  const plan = roadmap.groups.flatMap(g => g.sections).filter(s => s.cards.length > 0).map(s => ({ milestone: s.milestone, cards: s.cards }))
  const noMilestone = roadmap.groups.flatMap(g => g.none?.cards ?? [])
  const cards = [...plan.flatMap(s => s.cards), ...noMilestone, ...operational]
  const page: ProductPage = {
    id: product.id, name: product.name, slug: product.slug, description: product.description, vision: product.vision,
    status: product.status, parent: product.parent, parentId: product.parent?.id ?? null,
    projects,
    children: product.children.map((c, n) => ({
      id: c.id, name: c.name, slug: c.slug, status: c.status, childCount: c._count.children,
      cards: cardsUnder(cards, subtreeIds(all, c.id)), tasks: childTasks[n]!,
    })),
    tasks, cards: new Set(cards.map(c => c.id)).size, plan, noMilestone, operational,
  }
  const projectIds = new Set([...projects.map(p => p.id), ...cards.map(c => c.project.id)])
  return { page, projectIds: [...projectIds] }
}
