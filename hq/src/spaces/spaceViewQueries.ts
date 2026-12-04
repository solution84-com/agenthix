/**
 * Every read that lists or names spaces, each built from the one view of a space (`spaceView.ts`; spaces spec S16,
 * R4): All spaces, one space's Overview, Projects, landing page and Settings, and the spaces of the viewer's projects,
 * which Find a project, a project's breadcrumb and its facts name.
 */
import { HttpError } from 'wasp/server'
import type { GetProjectSpaces, GetSpace, GetSpaces } from 'wasp/server/operations'
import type { SpaceRef, SpaceView } from '@agenthix/core'
import { spaceViews, type SpaceViewOf } from './spaceView'
import { SPACE_NOT_FOUND } from './spaceMembership'

type Ctx = { user?: { id: string } | null }

function viewerOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

/**
 * One space by its key, or the viewer's own space when the key is null. A key that names nothing, and another
 * person's space, answer alike (S2).
 */
export const getSpace: GetSpace<{ key: string | null }, SpaceViewOf> = async (args, context: Ctx) => {
  const viewerId = viewerOf(context)
  const key = args?.key ?? null
  if (key !== null && (typeof key !== 'string' || !key)) throw new HttpError(404, SPACE_NOT_FOUND)
  const [view] = await spaceViews(viewerId, key === null ? { personOwnerId: viewerId } : { key })
  if (!view) throw new HttpError(404, SPACE_NOT_FOUND)
  return view
}

/** A space on All spaces (N8): no projects, and a count only of the viewer's own projects there, never the neither's. */
export type SpaceCard = SpaceView & { myProjectCount?: number }

/** Every team space, for everyone (S16), and the viewer's own space first. */
export const getSpaces: GetSpaces<void, SpaceCard[]> = async (_args, context: Ctx) => {
  const views = await spaceViews(viewerOf(context), {}, { facts: false })
  const cards = views.map(({ projects, sections: _s, peopleCount: _p, defaultSiteId: _d, facts: _f, ...view }): SpaceCard =>
    view.standing === 'neither' ? view : { ...view, myProjectCount: projects.filter(p => p.isMember).length })
  return [...cards.filter(c => c.kind === 'PERSON'), ...cards.filter(c => c.kind === 'TEAM')]
}

/** A space with the viewer's projects in it that they may see listed. */
export type ProjectSpace = SpaceRef & { projectIds: string[] }

/**
 * The space of each project the viewer may see listed: Find a project's first row, a project's breadcrumb, and its
 * facts. It takes no project, so it can't be asked which space a project the viewer can't see is in.
 */
export const getProjectSpaces: GetProjectSpaces<void, ProjectSpace[]> = async (_args, context: Ctx) => {
  const views = await spaceViews(viewerOf(context), {}, { facts: false })
  return views
    .filter(v => v.projects.length > 0)
    .map(v => ({ id: v.id, name: v.name, key: v.key, kind: v.kind, projectIds: v.projects.map(p => p.id) }))
}
