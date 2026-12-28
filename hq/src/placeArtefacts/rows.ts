/** A place's artefact (`PlaceArtefact`): how hq reads it, and how a screen is shown it. */
import { prisma } from 'wasp/server'
import { isArtefactKind, type ArtefactKind } from '@agenthix/core'
import { filesOf } from '../artefacts/content'
import { RECENTLY_DELETED_MS } from '../artefacts/rows'
import { usernames } from '../projects/onBehalfOfOperations'
import { personWords } from '../projects/personWords'
import { placeOfOwner, type ArtefactOwner } from './holder'

export const PLACE_ARTEFACT_SELECT = {
  id: true, projectId: true, personId: true, statusOf: true, title: true, kind: true, entry: true, contentId: true, files: true,
  writtenById: true, viaConnection: true, writtenByAgentId: true, publishedAt: true, deletedAt: true, removedAt: true,
} as const

export type PlaceArtefactRow = {
  id: string
  projectId: string | null
  personId: string | null
  statusOf: string | null
  title: string
  kind: string
  entry: string
  contentId: string
  files: unknown
  writtenById: string | null
  viaConnection: string | null
  writtenByAgentId: string | null
  publishedAt: Date
  deletedAt: Date | null
  removedAt: Date | null
}

export function findPlaceArtefact(id: unknown): Promise<PlaceArtefactRow | null> {
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return Promise.resolve(null)
  return prisma.placeArtefact.findUnique({ where: { id }, select: PLACE_ARTEFACT_SELECT })
}

export function findStatusUpdate(owner: ArtefactOwner): Promise<PlaceArtefactRow | null> {
  return prisma.placeArtefact.findUnique({ where: { statusOf: placeOfOwner(owner) }, select: PLACE_ARTEFACT_SELECT })
}

export const ownerWhere = (owner: ArtefactOwner) => (owner.kind === 'project' ? { projectId: owner.id } : { personId: owner.id })

export type PlaceArtefactView = {
  id: string
  title: string
  kind: ArtefactKind
  entry: string
  files: { path: string; size: number }[]
  state: 'shown' | 'deleted'
  /** Who last published it: "Claude Code, for Avery", an agent's name, or a person's. */
  writtenBy: string
  updatedAt: string
  /** What a save names as the one it started from. */
  version: string
  deletedAt: string | null
  goneAt: string | null
}

/** The rows as `readerId` is shown them, their writers named. */
export async function viewsOf(rows: readonly PlaceArtefactRow[], readerId: string | null): Promise<PlaceArtefactView[]> {
  const agentIds = [...new Set(rows.flatMap(r => r.writtenByAgentId ?? []))]
  const [names, agents] = await Promise.all([
    usernames([...new Set(rows.flatMap(r => r.writtenById ?? []))]),
    agentIds.length ? prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } }) : [],
  ])
  const agentName = new Map(agents.map((a): [string, string] => [a.id, a.name]))
  return rows.map(row => ({
    id: row.id, title: row.title, kind: isArtefactKind(row.kind) ? row.kind : 'other', entry: row.entry,
    files: filesOf(row.files).map(f => ({ path: f.path, size: f.size })),
    state: row.deletedAt ? 'deleted' : 'shown',
    writtenBy: row.writtenByAgentId
      ? agentName.get(row.writtenByAgentId) ?? 'A removed agent'
      : personWords({ userId: row.writtenById, viaConnection: row.viaConnection }, readerId, names),
    updatedAt: row.publishedAt.toISOString(), version: row.contentId,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    goneAt: row.deletedAt ? new Date(row.deletedAt.getTime() + RECENTLY_DELETED_MS).toISOString() : null,
  }))
}

export const lastUpdatedFirst = { publishedAt: 'desc' } as const
