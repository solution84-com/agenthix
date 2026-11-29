/**
 * Every reader of a part of a conversation (the unit's comments spec, section 8; security rules 4, 5 and 9): the one
 * seam the send rule, a turn's expansion and an agent's reply's words are decided through. A part is the main
 * conversation (`channelId` null) or a place's channel.
 *
 * A conversation homed in a person's space or a project is read by its members (`conversations/members/reading.ts`,
 * the one rule); a task's thread by its task's project's members. A channel's readers are those of the conversation
 * who can access its place.
 */
import { prisma } from 'wasp/server'
import { canAccessPlace, memberReadersOfPart, peopleIn } from '../conversations/members/reading'

export interface PartReaderDeps {
  readers(conversationId: string, channelId: string | null): Promise<string[]>
  /**
   * The readers a place's channel has, opened or not: those of the conversation who can access the place now. None in
   * a task's thread, which has no channels.
   */
  placeReaders(conversationId: string, place: string): Promise<string[]>
}

/**
 * A part a message may go to: the main conversation (both null), an open channel, or a place's channel not opened yet
 * (`channelId` null, `place` set), which is opened with the message that needs it.
 */
export type PartTarget = { channelId: string | null; place: string | null }

export const MAIN_TARGET: PartTarget = { channelId: null, place: null }

export function readersOfTarget(conversationId: string, target: PartTarget, deps: PartReaderDeps): Promise<string[]> {
  return target.channelId === null && target.place !== null
    ? deps.placeReaders(conversationId, target.place)
    : deps.readers(conversationId, target.channelId)
}

/** Whether every reader of the part passes `test`; a part with no readers passes nothing. */
export async function everyReader(conversationId: string, part: string | null | PartTarget, test: (userId: string) => Promise<boolean>, deps: PartReaderDeps): Promise<boolean> {
  const target = part !== null && typeof part === 'object' ? part : { channelId: part, place: null }
  const readers = await readersOfTarget(conversationId, target, deps)
  if (readers.length === 0) return false
  for (const userId of readers) if (!(await test(userId))) return false
  return true
}

/** A task's thread's readers: its task's project's members. */
async function taskThreadReaders(row: { projectId: string | null; taskId: string | null }): Promise<string[]> {
  const task = row.taskId ? await prisma.task.findUnique({ where: { id: row.taskId }, select: { projectId: true } }) : null
  const projectId = task?.projectId ?? row.projectId
  if (!projectId) return []
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { personalOwnerId: true } })
  if (!project) return []
  if (project.personalOwnerId) return [project.personalOwnerId]
  const members = await prisma.projectMember.findMany({ where: { projectId }, select: { userId: true } })
  return members.map(m => m.userId)
}

export const partReaderDeps: PartReaderDeps = {
  async readers(conversationId, channelId) {
    const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { home: true, projectId: true, taskId: true } })
    if (!row) return []
    if (row.home !== 'TASK') return memberReadersOfPart(conversationId, channelId)
    const readers = await taskThreadReaders(row)
    if (!channelId) return readers
    const channel = await prisma.conversationChannel.findUnique({ where: { id: channelId }, select: { place: true, conversationId: true } })
    if (!channel || channel.conversationId !== conversationId) return []
    const kept = await Promise.all(readers.map(async r => ((await canAccessPlace(channel.place, r)) ? r : null)))
    return kept.filter((r): r is string => r !== null)
  },
  async placeReaders(conversationId, place) {
    const row = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { home: true } })
    if (!row || row.home === 'TASK') return []
    const people = await peopleIn(conversationId)
    const kept = await Promise.all(people.map(async p => ((await canAccessPlace(place, p)) ? p : null)))
    return kept.filter((p): p is string => p !== null)
  },
}
