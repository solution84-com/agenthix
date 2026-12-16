import {
  type CreateProduct,
  type UpdateProduct,
  type DeleteProduct,
  type CreateProgram,
  type UpdateProgram,
  type DeleteProgram,
} from 'wasp/server/operations'
import { requireRole } from '../server/identity/requireRole'
import {
  createProduct as createProductRecord,
  updateProduct as updateProductRecord,
  createProgram as createProgramRecord,
  updateProgram as updateProgramRecord,
  deleteProgram as deleteProgramRecord,
} from './productService'
import { deleteProduct as deleteProductRecord } from './productDelete'
import { readerOf } from '../projects/planning/subtasks'

export const createProduct: CreateProduct<
  { name: string; slug?: string; description?: string; vision?: string; status?: 'active' | 'sunset'; parentId?: string | null },
  any
> = async (args, context) => {
  await requireRole(context, 'ADMIN', 'Creating a product')
  return createProductRecord(args)
}

export const updateProduct: UpdateProduct<
  { productId: string; name?: string; slug?: string; description?: string | null; vision?: string | null; status?: 'active' | 'sunset'; parentId?: string | null },
  any
> = async (args, context) => {
  await requireRole(context, 'ADMIN', 'Updating a product')
  return updateProductRecord(args)
}

/** `force`: a product in use is taken off everything that names it, its children moved up (rule 4). */
export const deleteProduct: DeleteProduct<{ productId: string; force?: boolean }, { deleted: true; forced: boolean }> = async (
  { productId, force },
  context,
) => {
  await requireRole(context, 'ADMIN', 'Deleting a product')
  return deleteProductRecord(productId, { userId: context.user!.id }, (await readerOf(context.user!.id)).sees, force ?? false)
}

export const createProgram: CreateProgram<
  { name: string; slug?: string; description?: string; status?: 'planning' | 'active' | 'archived' },
  any
> = async (args, context) => {
  await requireRole(context, 'ADMIN', 'Creating a program')
  return createProgramRecord(args)
}

export const updateProgram: UpdateProgram<
  { programId: string; name?: string; slug?: string; description?: string | null; status?: 'planning' | 'active' | 'archived' },
  any
> = async (args, context) => {
  await requireRole(context, 'ADMIN', 'Updating a program')
  return updateProgramRecord(args)
}

export const deleteProgram: DeleteProgram<{ programId: string }, any> = async (
  { programId },
  context,
) => {
  await requireRole(context, 'ADMIN', 'Deleting a program')
  return deleteProgramRecord(programId)
}
