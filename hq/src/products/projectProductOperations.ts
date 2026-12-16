/**
 * The products a project works on (rule 6) and a task names (rule 7), on screen: anyone who sees the project's tasks
 * reads its products; its admins set them; whoever plans a task sets its products.
 */
import { HttpError } from 'wasp/server'
import { requireProjectAdmin } from '../projects/membership'
import { refuseOnPersonalProject } from '../projects/personalProject'
import { requireMayPlanTask, requireSeesTasks } from '../projects/taskAccess'
import { personActor } from '../projects/taskActivity'
import { projectProductsView, setProjectProducts as setProducts, type ProjectProductsView } from './projectProducts'
import { setTaskProducts as setProductsOfTask } from './taskProducts'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): { id: string } {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user
}

function idOf(raw: unknown, what: string): string {
  if (typeof raw !== 'string' || raw === '') throw new HttpError(400, `Name the ${what}`)
  return raw
}

export const getProjectProducts = async (args: { projectId: string }, context: Ctx): Promise<ProjectProductsView> => {
  const user = userOf(context)
  const projectId = idOf(args?.projectId, 'project')
  await requireSeesTasks(projectId, user.id)
  return projectProductsView(projectId)
}

export const setProjectProducts = async (args: { projectId: string; productIds: string[] }, context: Ctx): Promise<ProjectProductsView> => {
  const user = userOf(context)
  const projectId = idOf(args?.projectId, 'project')
  await requireProjectAdmin(projectId, user.id, 'Changing the products this project works on')
  // A personal project is listed under no product: products are the organisation's.
  await refuseOnPersonalProject(projectId, 'Naming products')
  return setProducts(projectId, args.productIds)
}

/** All of a task's products at once; [] for none. */
export const setTaskProducts = async (args: { taskId: string; productIds: string[] }, context: Ctx): Promise<{ productIds: string[] }> => {
  const user = userOf(context)
  const taskId = idOf(args?.taskId, 'task')
  if (args.productIds === undefined) throw new HttpError(400, "Name the task's products, [] for none")
  await requireMayPlanTask(taskId, user.id, "Changing this task's products")
  return { productIds: (await setProductsOfTask(taskId, args.productIds, personActor(user.id)))! }
}
