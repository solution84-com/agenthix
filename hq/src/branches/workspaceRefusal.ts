/**
 * Why a workspace cannot be opened, for the page the workspace view shows instead of loading for ever. One the person
 * may not read is answered as one that is not there: nothing says that it exists, or whose it is.
 */
import { HttpError } from 'wasp/server'
import { assertReadsWorkspace } from '../storage/locationAccess'
import { rethrowSiteUnreachableAsHttp } from '../storage/httpErrors'
import { locateWorkspace, type LocatedWorkspace } from './workspaceLocation'
import { requireUser } from './workspaceAccess'
import type { WorkspaceRefusalView } from './views'

type Ctx = { user?: { id: string } | null }

export async function getWorkspaceRefusal(args: { workspaceId: string }, context: Ctx): Promise<WorkspaceRefusalView> {
  const userId = requireUser(context)
  const workspaceId = args?.workspaceId
  if (typeof workspaceId !== 'string' || workspaceId.length === 0 || workspaceId.length > 200) return { reason: 'gone' }
  let found: LocatedWorkspace | null
  try {
    found = await locateWorkspace(workspaceId)
  } catch (err) {
    rethrowSiteUnreachableAsHttp(err)
  }
  if (!found) return { reason: 'gone' }
  try {
    await assertReadsWorkspace(found.ref, userId)
    return { reason: 'open' }
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 404) return { reason: 'gone' }
    throw err
  }
}
