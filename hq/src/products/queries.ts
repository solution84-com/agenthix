import { HttpError } from 'wasp/server'
import {
  type GetProducts,
  type GetProduct,
  type GetProductBySlug,
  type GetProductUse,
  type GetPrograms,
  type GetProgram,
  type GetProgramBySlug,
} from 'wasp/server/operations'
import { readerOf } from '../projects/planning/subtasks'
import { requireRole } from '../server/identity/requireRole'
import { readProductPage, type ProductPage } from './productReads'
import { productUse, type ProductUse } from './productDelete'
import {
  listProducts,
  listPrograms,
  getProgram as getProgramRecord,
  getProgramBySlug as getProgramBySlugRecord,
} from './productService'

export const getProducts: GetProducts<void, any[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return listProducts({ userId: context.user.id })
}

export const getProduct: GetProduct<{ productId: string }, ProductPage> = async ({ productId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof productId !== 'string' || productId === '') throw new HttpError(400, 'Name the product')
  return readProductPage({ id: productId }, { userId: context.user.id }, await readerOf(context.user.id))
}

export const getProductBySlug: GetProductBySlug<{ slug: string }, ProductPage> = async ({ slug }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof slug !== 'string' || slug === '') throw new HttpError(400, 'Name the product')
  return readProductPage({ slug }, { userId: context.user.id }, await readerOf(context.user.id))
}

/**
 * What uses a product, before it is deleted (rule 4): as the viewer may see it. Only who may delete it asks: that work
 * they can't see uses it is said to them alone.
 */
export const getProductUse: GetProductUse<{ productId: string }, ProductUse> = async ({ productId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  await requireRole(context, 'ADMIN', 'Checking what uses a product')
  if (typeof productId !== 'string' || productId === '') throw new HttpError(400, 'Name the product')
  return productUse(productId, { userId: context.user.id }, (await readerOf(context.user.id)).sees)
}

export const getPrograms: GetPrograms<void, any[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return listPrograms({ userId: context.user.id })
}

export const getProgram: GetProgram<{ programId: string }, any> = async ({ programId }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return getProgramRecord(programId, { userId: context.user.id })
}

export const getProgramBySlug: GetProgramBySlug<{ slug: string }, any> = async ({ slug }, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return getProgramBySlugRecord(slug, { userId: context.user.id })
}
