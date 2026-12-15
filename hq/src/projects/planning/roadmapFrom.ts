/**
 * Whose milestones a roadmap shows (roadmap.md RD5c): projects by key, whole spaces, and those out of sight as one. A space is
 * its projects the reader sees at that moment and nothing else, so a key or a space that is nobody's and one they can't see
 * are alike: neither chooses anything.
 */
import { prisma } from 'wasp/server'
import { FROM_UNSEEN, FROM_YOURS, spaceNamed } from './paths'
import type { Reader } from './planCards'
import type { Sees } from './progress'
import type { RoadmapFilter } from './roadmapFilter'

/** `none`: whether No milestone is shown, for the projects chosen. */
export type Chosen = { /** Null: every project's. */ projects: Sees | null; unseen: boolean; none: boolean }
export const EVERY_PROJECT: Chosen = { projects: null, unseen: true, none: true }

export async function chosenFrom({ from = [], noMilestone = true }: RoadmapFilter, { projects, sees }: Pick<Reader, 'projects' | 'sees'>, readerId: string): Promise<Chosen> {
  if (from.length === 0) return { ...EVERY_PROJECT, none: noMilestone }
  const named = new Set(from), spaces = from.flatMap(f => spaceNamed(f) ?? [])
  const inSpaces = spaces.length === 0 && !named.has(FROM_YOURS) ? [] : await prisma.project.findMany({
    where: { id: { in: [...sees] }, space: { OR: [{ kind: 'TEAM', key: { in: spaces } }, ...(named.has(FROM_YOURS) ? [{ kind: 'PERSON' as const, personOwnerId: readerId }] : [])] } },
    select: { id: true },
  })
  return { projects: new Set([...[...projects.values()].filter(p => named.has(p.key)), ...inSpaces].map(p => p.id)), unseen: named.has(FROM_UNSEEN), none: noMilestone }
}
