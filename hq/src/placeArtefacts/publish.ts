/**
 * Publishing a place's artefact or its status update: the files sent are added or replaced and the others stay, unless
 * all are replaced; a file goes only by its name. What was there before isn't kept, and no reader gets a mixture. Who may is decided before this is called (access.ts). A save names the version it
 * started from: one that isn't the current one is refused, and so is the second of two at the same moment.
 */
import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import { ARTEFACT_TITLE_MAX, artefactKindOf, chooseFileKind, makeArtefactId, type ArtefactFile } from '@agenthix/core'
import { checkManifest, publishSet, PublishRefused } from '../artefacts/publish'
import { conversationContentStore, filesOf, readPublished, sha256Hex, type ContentStore } from '../artefacts/content'
import { holderOf, placeOfOwner, type ArtefactOwner } from './holder'
import { findPlaceArtefact, findStatusUpdate, ownerWhere, type PlaceArtefactRow } from './rows'

export type PublishedFile = { path: string; bytes: Uint8Array }
/** Who publishes: a person themself or through a connection, or an agent for a person. */
export type PublishedBy = { userId: string | null; viaConnection?: string; agentId?: string }

export type PlacePublish = {
  owner: ArtefactOwner
  by: PublishedBy
  /** The artefact to publish again, `status` for the place's status update, or absent for a new artefact. */
  target?: { id: string } | 'status'
  /** The version it started from; absent for a new one. */
  version?: string
  /** Kept as it was when absent. */
  title?: string
  entry?: string
  files: readonly PublishedFile[]
  /** Files of the last publish to take away, by path. */
  remove?: readonly string[]
  /** What is sent is all of it; otherwise the files of the last publish that aren't sent or removed stay. */
  replaceAll?: boolean
}

const NOTHING = 'Nothing was published.'
export const STATUS_TITLE = 'Status update'
const DEFAULT_ENTRY = 'index.html'

function titleOf(given: string | undefined, before: string | undefined): string {
  const title = given === undefined ? before : given.trim()
  if (!title || title.length > ARTEFACT_TITLE_MAX) throw new PublishRefused(`It needs a title of at most ${ARTEFACT_TITLE_MAX} characters. ${NOTHING}`)
  return title
}

const changedSince = (row: PlaceArtefactRow) =>
  new PublishRefused(`It was published again since the version you started from. Read it again and start from version ${row.contentId}. ${NOTHING}`, 'conflict')
const MEANWHILE = `It was published at the same moment by someone else. Read it again and start from what is there now. ${NOTHING}`

/** The row this publish replaces, checked against the version it names; null for a new one. */
async function replacing(p: PlacePublish): Promise<PlaceArtefactRow | null> {
  if (p.target === undefined) return null
  const found = p.target === 'status' ? await findStatusUpdate(p.owner) : await findPlaceArtefact(p.target.id)
  if (p.target === 'status' && (!found || found.deletedAt)) {
    if (found?.removedAt) throw new PublishRefused(`The last one is being removed right now. Try again in a minute. ${NOTHING}`, 'unavailable')
    return found
  }
  const here = found && (p.owner.kind === 'project' ? found.projectId : found.personId) === p.owner.id && (p.target === 'status' || found.statusOf === null)
  if (!found || !here) throw new PublishRefused(`There is no artefact by that id here. ${NOTHING}`, 'not_found')
  if (found.deletedAt) throw new PublishRefused(`That artefact is deleted; a person can restore it. ${NOTHING}`)
  if (p.version === undefined) throw new PublishRefused(`There is one already: read it first and pass its version. ${NOTHING}`, 'conflict')
  if (p.version !== found.contentId) throw changedSince(found)
  return found
}

/** The last publish's files that stay: neither sent again nor removed. A deleted status update is started afresh. */
function staying(p: PlacePublish, before: PlaceArtefactRow | null): ArtefactFile[] {
  const removed = new Set(p.remove ?? [])
  const old = before && !before.deletedAt && !p.replaceAll ? filesOf(before.files) : null
  if (!old && removed.size > 0) throw new PublishRefused(`Files are removed only from what is already there, and not with replaceAll. ${NOTHING}`)
  for (const path of removed) {
    if (p.files.some(f => f.path === path)) throw new PublishRefused(`${path} is both sent and removed. ${NOTHING}`)
    if (!old!.some(f => f.path === path)) throw new PublishRefused(`It has no file ${path} to remove. ${NOTHING}`)
  }
  const sent = new Set(p.files.map(f => f.path))
  return (old ?? []).filter(f => !sent.has(f.path) && !removed.has(f.path))
}

async function bytesStaying(before: PlaceArtefactRow | null, files: ArtefactFile[], p: PlacePublish, store: ContentStore) {
  if (!before || files.length === 0) return []
  const read = await readPublished(store, holderOf(p.owner), before.contentId, files)
  if (read) return read
  // Published again since, the set it started from is gone.
  if ((await findPlaceArtefact(before.id))?.contentId !== before.contentId) throw new PublishRefused(MEANWHILE, 'conflict')
  throw new PublishRefused(`Files published before are missing from HQ's store. Send them all, with replaceAll. ${NOTHING}`, 'unavailable')
}

export async function publishToPlace(p: PlacePublish, store: ContentStore = conversationContentStore): Promise<PlaceArtefactRow> {
  const before = await replacing(p)
  const title = titleOf(p.title, before?.title ?? (p.target === 'status' ? STATUS_TITLE : undefined))
  const entry = p.entry?.trim() || before?.entry || (p.files.length === 1 ? p.files[0]!.path : DEFAULT_ENTRY)
  const kept = staying(p, before)
  const files: ArtefactFile[] = [...kept, ...p.files.map(f => ({ path: f.path, size: f.bytes.length, sha256: sha256Hex(f.bytes) }))]
    .sort((a, b) => a.path.localeCompare(b.path))
  checkManifest(files, entry, kept.length > 0 || p.remove?.length ? 'The artefact, as it would be,' : 'What was sent')
  const bytes = new Map([...await bytesStaying(before, kept, p, store), ...p.files].map(f => [f.path, f.bytes]))
  const at = new Date()
  const hex8 = () => randomBytes(4).toString('hex')
  const id = before?.id ?? makeArtefactId(at, hex8())
  const said = (contentId: string) => ({
    title, entry, kind: artefactKindOf(chooseFileKind(entry, true, { entry: true }).kind), contentId,
    files: files as unknown as Prisma.InputJsonValue, publishedAt: at,
    writtenById: p.by.userId, viaConnection: p.by.viaConnection ?? null, writtenByAgentId: p.by.agentId ?? null,
  })
  await publishSet({
    id, holder: holderOf(p.owner), previous: before?.contentId ?? null, files, store, randomHex: hex8,
    bytesOf: path => bytes.get(path) as Uint8Array,
    movedMeanwhile: MEANWHILE,
    commit: async ({ contentId }) => {
      if (before) {
        // A status update written again after it was deleted takes its place; an artefact deleted meanwhile stays so.
        const done = await prisma.placeArtefact.updateMany({
          where: { id, contentId: before.contentId, removedAt: null, ...(before.deletedAt ? {} : { deletedAt: null }) },
          data: { ...said(contentId), deletedAt: null, deletedById: null },
        })
        return done.count === 1
      }
      try {
        await prisma.placeArtefact.create({
          data: { id, ...ownerWhere(p.owner), statusOf: p.target === 'status' ? placeOfOwner(p.owner) : null, ...said(contentId) },
        })
        return true
      } catch (err) {
        if ((err as { code?: string } | null)?.code === 'P2002') return false
        throw err
      }
    },
  })
  return (await findPlaceArtefact(id)) as PlaceArtefactRow
}
