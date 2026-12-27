/**
 * Where a place's artefacts are kept: hq's conversation store (adr-0200), in a folder of the place's own beside the
 * conversations' (`project-<id>`, `person-<id>`), sealed and served as theirs are. A conversation's id is a uuid, so
 * the two never meet.
 */
import { prisma } from 'wasp/server'
import type { ConversationItemKind } from '@agenthix/core'

/** The place an artefact is of: a project, or a person for their own status update. */
export type ArtefactOwner = { kind: 'project' | 'person'; id: string }

export const placeOfOwner = (o: ArtefactOwner) => `${o.kind}:${o.id}` as const
export const holderOf = (o: ArtefactOwner): string => `${o.kind}-${o.id}`

export function ownerOfHolder(folder: string): ArtefactOwner | null {
  const m = /^(project|person)-(.+)$/.exec(folder)
  return m ? { kind: m[1] as ArtefactOwner['kind'], id: m[2]! } : null
}

export const ownerOfRow = (row: { projectId: string | null; personId: string | null }): ArtefactOwner =>
  row.projectId ? { kind: 'project', id: row.projectId } : { kind: 'person', id: row.personId as string }

/**
 * Of these folders of the store, the ones whose place is still there, for the store's sweep. A place's folder goes
 * with the place and never for being empty, so a sweep can't take it from under a publish.
 */
export async function holdersRecorded(folders: readonly string[]): Promise<Set<string>> {
  const owners = folders.map(ownerOfHolder).filter((o): o is ArtefactOwner => o !== null)
  const ids = (kind: ArtefactOwner['kind']) => owners.filter(o => o.kind === kind).map(o => o.id)
  const [projects, people] = await Promise.all([
    ids('project').length ? prisma.project.findMany({ where: { id: { in: ids('project') } }, select: { id: true } }) : [],
    ids('person').length ? prisma.user.findMany({ where: { id: { in: ids('person') } }, select: { id: true } }) : [],
  ])
  return new Set([
    ...projects.map(p => holderOf({ kind: 'project', id: p.id })), ...people.map(p => holderOf({ kind: 'person', id: p.id })),
  ])
}

/** Which of a place's folders in the store have a record: a set an artefact names now, or an upload under way. */
export async function placeItemsRecorded(folder: string, kind: ConversationItemKind, ids: string[]): Promise<Set<string>> {
  // A place has no attachments: nothing is ever kept there, so nothing found there has a record.
  if (kind !== 'artefact') return new Set()
  const [sets, uploads] = await Promise.all([
    prisma.placeArtefact.findMany({ where: { contentId: { in: ids } }, select: { contentId: true } }),
    prisma.placeArtefactUpload.findMany({ where: { holder: folder, id: { in: ids } }, select: { id: true } }),
  ])
  return new Set([...sets.map(s => s.contentId), ...uploads.map(u => u.id)])
}
