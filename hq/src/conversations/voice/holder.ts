/**
 * Who holds voice in a conversation (conversational experience spec, Voice; data model `voiceHolderId`): one
 * person at a time, taken and given back under the conversation's row lock, each change written into the record
 * as a quiet line — "Voice", and "Voice ended" with how long it was on.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { appendMessageIn } from '../store/messages'
import { projectStanding } from '../../projects/membership'

export const HQ_RESTARTED_VOICE = 'Voice ended because HQ restarted.'

export type TakeResult =
  | { taken: true; started: ConversationMessageView | null }
  | { taken: false; holderId: string }
  | { taken: false; severalPeople: true }

type PeopleDb = Pick<Prisma.TransactionClient, 'conversation' | 'conversationMember' | 'task' | 'project' | 'projectMember'>

/**
 * Whether more than one person is in the conversation, for live voice (security rule 24): its person members; for a
 * task's conversation, which has no members of its own, the people who may read it, which is whoever may read its
 * project by the thread's own reading rule (readingRule.ts `readableTaskThread`, `projectStanding`).
 */
export async function severalPeopleIn(db: PeopleDb, conversationId: string): Promise<boolean> {
  const row = await db.conversation.findUnique({ where: { id: conversationId }, select: { home: true, projectId: true, taskId: true } })
  if (!row) return false
  if (row.home !== 'TASK') return (await db.conversationMember.count({ where: { conversationId, personId: { not: null } } })) > 1
  const task = row.taskId ? await db.task.findUnique({ where: { id: row.taskId }, select: { projectId: true } }) : null
  const projectId = task?.projectId ?? row.projectId
  return projectId !== null && (await projectReadersUpTo(db, projectId, 2)) > 1
}

/** The people who may read a project (`projectStanding` is not 'none'), counted up to `upTo`. */
async function projectReadersUpTo(db: PeopleDb, projectId: string, upTo: number): Promise<number> {
  const project = await db.project.findUnique({ where: { id: projectId }, select: { personalOwnerId: true } })
  if (!project) return 0
  // A personal project is its owner's alone, whatever its member rows say (projectStanding).
  const candidates = project.personalOwnerId
    ? [project.personalOwnerId]
    : (await db.projectMember.findMany({ where: { projectId }, select: { userId: true } })).map(m => m.userId)
  let readers = 0
  for (const userId of candidates) {
    if ((await projectStanding(projectId, userId)) !== 'none' && ++readers >= upTo) break
  }
  return readers
}

/**
 * Takes voice for the person. Taking it again while holding it writes nothing; anyone else holding it refuses; more
 * than one person in the conversation refuses (security rule 24). The count is read under the row lock a member's
 * addition takes (members/membership.ts), so a person is added either before, and voice is refused, or after, and
 * the addition ends it (peopleJoined.ts). A person joining a task's project takes no such lock: the holder's next
 * action or the room sweep ends that voice (service.ts `speakingRefusal`).
 */
export async function takeVoice(conversationId: string, userId: string): Promise<TakeResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
    const row = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { voiceHolderId: true } })
    if (await severalPeopleIn(tx, conversationId)) return { taken: false as const, severalPeople: true as const }
    if (row.voiceHolderId && row.voiceHolderId !== userId) return { taken: false as const, holderId: row.voiceHolderId }
    if (row.voiceHolderId === userId) return { taken: true as const, started: null }
    await tx.conversation.update({ where: { id: conversationId }, data: { voiceHolderId: userId } })
    const { message } = await appendMessageIn(tx, { conversationId, role: 'PLATFORM', kind: 'VOICE_STARTED', body: { byUserId: userId } })
    return { taken: true as const, started: message }
  })
}

/**
 * Gives voice back when this person holds it: the quiet line says how long it was on, and why it ended when the
 * person did not end it. Null when they did not hold it.
 */
export async function releaseVoice(conversationId: string, userId: string, reason: string | null, now = new Date()): Promise<ConversationMessageView | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`
    const row = await tx.conversation.findUnique({ where: { id: conversationId }, select: { voiceHolderId: true } })
    if (!row || row.voiceHolderId !== userId) return null
    await tx.conversation.update({ where: { id: conversationId }, data: { voiceHolderId: null } })
    const started = await tx.conversationMessage.findFirst({
      where: { conversationId, kind: 'VOICE_STARTED' }, orderBy: { seq: 'desc' }, select: { createdAt: true },
    })
    const durationSec = started ? Math.max(0, Math.round((now.getTime() - started.createdAt.getTime()) / 1000)) : undefined
    const { message } = await appendMessageIn(tx, {
      conversationId, role: 'PLATFORM', kind: 'VOICE_ENDED',
      body: { byUserId: userId, ...(durationSec !== undefined ? { durationSec } : {}), ...(reason ? { reason } : {}) },
    })
    return message
  })
}

/** At hq's start no browser is connected, so nobody can be holding voice: each holder is let go, with its line. */
export async function clearVoiceHolders(): Promise<{ conversationId: string; message: ConversationMessageView }[]> {
  const held = await prisma.conversation.findMany({ where: { voiceHolderId: { not: null } }, select: { id: true, voiceHolderId: true } })
  const ended: { conversationId: string; message: ConversationMessageView }[] = []
  for (const c of held) {
    const message = await releaseVoice(c.id, c.voiceHolderId!, HQ_RESTARTED_VOICE)
    if (message) ended.push({ conversationId: c.id, message })
  }
  return ended
}
