import { prisma, HttpError } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { deriveSlug } from '../shared/identifiers'
import { projectsVisibleTo, type ProjectViewer } from './productViewer'
import { allProductNodes, holdProductTree } from './projectProducts'
import { parentRefusal } from './productTree'

export type { ProjectViewer } from './productViewer'

const projectsOfProgram = (viewer: ProjectViewer) => ({
  where: projectsVisibleTo(viewer),
  select: { id: true, name: true, key: true, description: true },
})

// A product or program that is not there is a 404, never the database's own failure (which answers 500).
const isMissingRow = (err: unknown): boolean => (err as { code?: string } | null)?.code === 'P2025'

async function orNotFound<T>(what: 'Product' | 'Program', run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (isMissingRow(err)) throw new HttpError(404, `${what} not found`)
    throw err
  }
}

const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** The slug a caller asks for, in the shape a slug has and not taken by another; a name's slug is numbered by the caller instead. */
function checkedSlug(slug: string, takenByOthers: readonly string[]): string {
  if (typeof slug !== 'string' || !SLUG_FORMAT.test(slug)) {
    throw new HttpError(400, 'A slug is lowercase letters and digits, with single hyphens between them')
  }
  if (takenByOthers.includes(slug)) throw new HttpError(409, `Slug "${slug}" is already taken`)
  return slug
}

const slugsOf = async (kind: 'product' | 'program', exceptId?: string): Promise<string[]> => {
  const where = exceptId ? { id: { not: exceptId } } : undefined
  const rows = kind === 'product'
    ? await prisma.product.findMany({ where, select: { slug: true } })
    : await prisma.program.findMany({ where, select: { slug: true } })
  return rows.map(r => r.slug)
}

// ── Products ──────────────────────────────────────────────────────────────────

// The screens' actions pass what the browser sent: a product's name and status are checked here, at every door.
function productName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) throw new HttpError(400, 'A product needs a name. Nothing was changed.')
  return trimmed
}

const PRODUCT_STATUSES = ['active', 'sunset'] as const

function productStatus(status: unknown): 'active' | 'sunset' | undefined {
  if (status === undefined) return undefined
  if (!PRODUCT_STATUSES.includes(status as 'active')) throw new HttpError(400, "A product's status is active or sunset. Nothing was changed.")
  return status as 'active' | 'sunset'
}

/** Every product, by name, with its parent and how many projects the viewer may see name it, and its children. */
export async function listProducts(viewer: ProjectViewer) {
  const rows = await prisma.product.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { workedOnBy: { where: { project: projectsVisibleTo(viewer) } }, children: true } } },
  })
  // `projects` counts the projects the viewer may see that name it, as `_count.projects` always has.
  return rows.map(({ _count, ...p }) => ({ ...p, _count: { projects: _count.workedOnBy, children: _count.children } }))
}

/** A product's parent, checked (rule 1): of the organisation, and never a chain that reaches the product itself. */
async function checkedParent(productId: string | null, parentId: unknown, tx: Prisma.TransactionClient): Promise<string | null | undefined> {
  if (parentId === undefined || parentId === null) return parentId
  if (typeof parentId !== 'string' || parentId === '') throw new HttpError(400, 'A parent product is named by its id')
  await holdProductTree(tx)
  const all = await allProductNodes(tx)
  if (!all.some(p => p.id === parentId)) throw new HttpError(404, 'Parent product not found')
  const refusal = productId ? parentRefusal(all, productId, parentId) : null
  if (refusal) throw new HttpError(400, `${refusal} Nothing was changed.`)
  return parentId
}

export async function createProduct(params: {
  name: string
  /** Left out, the name's slug is numbered to a free one; given, it must be free. */
  slug?: string
  description?: string
  vision?: string
  status?: 'active' | 'sunset'
  parentId?: string | null
}) {
  // A product groups work and owns nothing (ADR-0061) — no files home is
  // provisioned for it. Named fields only: the id is generated.
  const { description, vision } = params
  const name = productName(params.name)
  const status = productStatus(params.status)
  const taken = await slugsOf('product')
  const slug = params.slug && params.slug.trim() ? checkedSlug(deriveSlug(params.slug), taken) : deriveSlug(name, taken)
  return prisma.$transaction(async (tx) => {
    const parentId = await checkedParent(null, params.parentId, tx)
    return tx.product.create({ data: { name, slug, description, vision, status, parentId } })
  })
}

export async function updateProduct(params: {
  productId: string
  name?: string
  slug?: string
  description?: string | null
  vision?: string | null
  status?: 'active' | 'sunset'
  /** Moving a product changes no task, only where its tasks roll up (rule 3). */
  parentId?: string | null
}) {
  // Named fields only: the action's args come from the browser.
  const { productId, description, vision } = params
  const name = params.name === undefined ? undefined : productName(params.name)
  const status = productStatus(params.status)
  const slug = params.slug === undefined ? undefined : checkedSlug(params.slug, await slugsOf('product', productId))
  // The tree is checked and changed under one hold, so two moves at once can't each pass and close a loop.
  const row = await orNotFound('Product', () => prisma.$transaction(async (tx) => tx.product.update({
    where: { id: productId },
    data: { name, slug, description, vision, status, parentId: await checkedParent(productId, params.parentId, tx) },
    include: { _count: { select: { workedOnBy: true } } },
  })))
  const { _count, ...product } = row
  return { ...product, _count: { projects: _count.workedOnBy } }
}

// ── Programs ──────────────────────────────────────────────────────────────────

export async function listPrograms(viewer: ProjectViewer) {
  return prisma.program.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { projects: { where: projectsVisibleTo(viewer) } } } },
  })
}

export async function getProgram(programId: string, viewer: ProjectViewer) {
  const program = await prisma.program.findUnique({
    where: { id: programId },
    include: { projects: projectsOfProgram(viewer) },
  })
  if (!program) throw new HttpError(404, 'Program not found')
  return program
}

export async function getProgramBySlug(slug: string, viewer: ProjectViewer) {
  const program = await prisma.program.findUnique({
    where: { slug },
    include: { projects: projectsOfProgram(viewer) },
  })
  if (!program) throw new HttpError(404, `Program with slug "${slug}" not found`)
  return program
}

export async function createProgram(params: {
  name: string
  slug?: string
  description?: string
  status?: 'planning' | 'active' | 'archived'
}) {
  const existingSlugs = await slugsOf('program')
  const slug = params.slug && params.slug.trim() ? checkedSlug(deriveSlug(params.slug), existingSlugs) : deriveSlug(params.name, existingSlugs)
  // A program groups projects and owns nothing (ADR-0061) — no files home is
  // provisioned for it. Named fields only: the id is generated.
  const { name, description, status } = params
  return prisma.program.create({ data: { name, description, status, slug } })
}

export async function updateProgram(params: {
  programId: string
  name?: string
  slug?: string
  description?: string | null
  status?: 'planning' | 'active' | 'archived'
}) {
  const { programId, name, description, status } = params
  const slug = params.slug === undefined ? undefined : checkedSlug(params.slug, await slugsOf('program', programId))
  return orNotFound('Program', () => prisma.program.update({
    where: { id: programId },
    data: { name, slug, description, status },
    include: { _count: { select: { projects: true } } },
  }))
}

export async function deleteProgram(programId: string) {
  await orNotFound('Program', () => prisma.$transaction(async (tx) => {
    await tx.project.updateMany({ where: { programId }, data: { programId: null } })
    await tx.program.delete({ where: { id: programId } })
  }))
}
