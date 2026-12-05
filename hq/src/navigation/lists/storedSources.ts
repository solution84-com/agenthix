/**
 * The places whose rule can't be a `where` (navigation, places.md §4, L13; R3): Your artefacts, each decided by the
 * one reading rule (`readYourArtefacts`), and Workspaces, held by the sites. Each reuses the read its page makes, so
 * who may see what is decided where it is today; a list panel then pages over what that read allowed.
 *
 * A workspace on a site that did not answer is left out and its site named in `unanswered`, never listed on trust.
 */
import { prisma } from 'wasp/server'
import { readYourArtefacts, type YourArtefact } from '../../artefacts/yourArtefacts'
import { getMyStorageQuery } from '../../storage/queries'
import { getWorkspace } from '../../storage/workspaceStore'
import { assertLocationAccess } from '../../storage/locationAccess'
import { workspaceAddress } from '../../projects/placeAddresses'
import { withViewer } from '../../storage/pages/viewer/viewerAddress'
import { projectLabel } from './placeLabel'
import { artefactLivesIn, findInRows, WORKSPACE_LIVES_IN, type ListedItem, type PlaceSource } from './listedItem'

function artefactItem(a: YourArtefact): ListedItem {
  const project = a.place.kind === 'project' && a.place.key ? a.place : null
  return {
    id: a.id, name: a.title, href: `/artefacts${withViewer('', { kind: 'artefact', id: a.id, from: { kind: 'page' } })}`,
    projectKey: project?.key ?? null, projectName: project?.name ?? null,
    ...(project ? {} : { livesIn: artefactLivesIn(a) }),
  }
}

async function yourArtefacts(viewerId: string, onlyIds?: string[]): Promise<ListedItem[]> {
  if (onlyIds && onlyIds.length === 0) return []
  return (await readYourArtefacts(viewerId, onlyIds)).map(r => artefactItem(r.artefact))
}

/** Your artefacts: one rule for opening and listing, the reading rule. */
const artefacts: PlaceSource = {
  pinsBy: 'see',
  see: async (viewerId, ids) => new Map((await yourArtefacts(viewerId, ids)).map(i => [i.id, i])),
  listed: async (viewerId, ids) => ({ items: new Map((await yourArtefacts(viewerId, ids)).map(i => [i.id, i])), unanswered: [] }),
  find: async (viewerId, text, after, limit) => ({ items: findInRows(await yourArtefacts(viewerId), text, after, limit), unanswered: [] }),
}

/** Every workspace the Workspaces page lists for the viewer, from every site, and the sites that did not answer. */
async function listedWorkspaces(viewerId: string) {
  const storage = await getMyStorageQuery(undefined, { user: { id: viewerId } })
  const items = storage.groups.flatMap(g => g.workspaces.map((w): ListedItem => ({
    id: w.id, name: w.name, href: workspaceAddress({ key: g.place?.key ?? null }, w.id),
    projectKey: g.place?.key ?? null, projectName: g.place?.name ?? null,
    ...(g.ownerType === 'user' ? { livesIn: WORKSPACE_LIVES_IN } : {}),
  })))
  return { items, unanswered: storage.unanswered }
}

/** One workspace, asked of the site that holds it, under the rule its own page reads by; refused as not there. */
async function oneWorkspace(viewerId: string, id: string): Promise<ListedItem | null> {
  try {
    const ws = await getWorkspace(id)
    if (!ws) return null
    await assertLocationAccess({ ownerType: ws.ownerType, ownerId: ws.ownerId, workspaceId: id }, viewerId, 'read')
    const project = ws.ownerType === 'project'
      ? await prisma.project.findUnique({ where: { id: ws.ownerId }, select: { key: true, name: true, personalSpace: true } })
      : null
    // Your space's own project's workspaces open under `/space`, where its project address would redirect.
    const href = project?.personalSpace ? `/space?tool=workspaces&workspace=${id}` : workspaceAddress({ key: project?.key ?? null }, id)
    return {
      id, name: ws.name, href, projectKey: project?.key ?? null, projectName: project ? projectLabel(project) : null,
      ...(ws.ownerType === 'user' ? { livesIn: WORKSPACE_LIVES_IN } : {}),
    }
  } catch {
    // Refused, or its site did not answer: either way it is not shown as there.
    return null
  }
}

const workspaces: PlaceSource = {
  pinsBy: 'listed',
  see: async (viewerId, ids) => {
    const found = await Promise.all(ids.map(id => oneWorkspace(viewerId, id)))
    return new Map(found.filter((w): w is ListedItem => w !== null).map(w => [w.id, w]))
  },
  listed: async (viewerId, ids) => {
    if (ids.length === 0) return { items: new Map(), unanswered: [] }
    const wanted = new Set(ids)
    const { items, unanswered } = await listedWorkspaces(viewerId)
    return { items: new Map(items.filter(i => wanted.has(i.id)).map(i => [i.id, i])), unanswered }
  },
  find: async (viewerId, text, after, limit) => {
    const { items, unanswered } = await listedWorkspaces(viewerId)
    return { items: findInRows(items, text, after, limit), unanswered }
  },
}

export const STORED_SOURCES = { ARTEFACT: artefacts, WORKSPACE: workspaces }
