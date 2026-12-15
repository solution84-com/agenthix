/**
 * What a task points to that may be in another project, its parent or its milestone, as one reader is shown it
 * (access.md A14): its name and date always, since they say what the work is for; its id and its key only where the
 * reader sees the tasks of the project it is in. Of a milestone also whether it is released, and to nobody when. Every list, page and tool that names a parent or a milestone asks here.
 */
import { prisma } from 'wasp/server'
import type { TaskMilestonePointer, TaskPointer } from '@agenthix/core'
import { taskProjectsFilter } from '../taskAccess'

type Place = { id: string; number: number; projectId: string; project: { key: string } }

const PLACE = { id: true, number: true, projectId: true, project: { select: { key: true } } } as const

/** Where each of these is, to a reader who sees the tasks there; to anyone else, nothing. */
async function addresses(rows: Place[], readerId: string): Promise<(row: Place) => { id: string; key: string } | Record<never, never>> {
  const projectIds = [...new Set(rows.map(r => r.projectId))]
  const seen = projectIds.length === 0 ? [] : await prisma.project.findMany({
    where: { AND: [{ id: { in: projectIds } }, taskProjectsFilter(readerId)] }, select: { id: true },
  })
  const open = new Set(seen.map(p => p.id))
  return row => (open.has(row.projectId) ? { id: row.id, key: `${row.project.key}-${row.number}` } : {})
}

const distinct = (ids: Iterable<string | null>): string[] => [...new Set([...ids].filter((id): id is string => id !== null))]

/** Each of these tasks as `readerId` is shown it where another points to it; one that is gone has no entry. */
export async function taskPointers(ids: Iterable<string | null>, readerId: string): Promise<Map<string, TaskPointer>> {
  const wanted = distinct(ids)
  if (wanted.length === 0) return new Map()
  const rows = await prisma.task.findMany({ where: { id: { in: wanted } }, select: { ...PLACE, title: true, planFinish: true } })
  const addressOf = await addresses(rows, readerId)
  return new Map(rows.map(r => [r.id, { name: r.title, date: r.planFinish, ...addressOf(r) }]))
}

/** Each of these milestones as `readerId` is shown it where a task is due for it; one that is gone has no entry. */
export async function milestonePointers(ids: Iterable<string | null>, readerId: string): Promise<Map<string, TaskMilestonePointer>> {
  const wanted = distinct(ids)
  if (wanted.length === 0) return new Map()
  const rows = await prisma.milestone.findMany({ where: { id: { in: wanted } }, select: { ...PLACE, name: true, date: true, releasedAt: true } })
  const addressOf = await addresses(rows, readerId)
  return new Map(rows.map(r => [r.id, { name: r.name, date: r.date, released: r.releasedAt !== null, ...addressOf(r) }]))
}

/** Parents by their ids, as one reader is shown them. */
export type ParentPointers = ReadonlyMap<string, TaskPointer>

/** The parents of these rows, as `readerId` is shown them: read once, then handed to whatever draws each row. */
export const parentsOf = (rows: ReadonlyArray<{ parentId: string | null }>, readerId: string): Promise<ParentPointers> =>
  taskPointers(rows.map(r => r.parentId), readerId)

/** A row's parent; null when it has none. Its id is never sent by itself: it may be in a project the reader can't open. */
export const parentOf = (row: { parentId: string | null }, parents: ParentPointers): TaskPointer | null =>
  (row.parentId === null ? null : parents.get(row.parentId) ?? null)
