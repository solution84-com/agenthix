/** How far a call reaches when a plan crosses projects (access.md A12, A14), beside who its person is. */
import { confinedProjectId, reachesOwnSpace } from './runPerson'
import type { CallerContext } from './types'

/** The projects a call is limited to, beside what its person sees; null: none but that. */
export function limitOf(ctx: CallerContext): readonly string[] | null {
  if (ctx.kind === 'connection') return ctx.connection.projectIds
  if (reachesOwnSpace(ctx)) return null
  const only = confinedProjectId(ctx)
  return only === null ? [] : [only]
}
