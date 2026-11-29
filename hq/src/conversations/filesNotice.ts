/**
 * The one-time notice in a project conversation's tray (the unit's collaboration spec, section 2, *How a person is
 * told*): what stays in the conversation, and that a copy an agent makes into the project is read by the project's
 * agents. Said once per person per project, until *Got it* (`ConversationFilesNoticeSeen`).
 *
 * Said only where it is true and only to someone it concerns: a conversation homed in a shared project, with an agent,
 * to a member of the conversation who can access that project (work for anyone else runs in their own space).
 */
import { HttpError, prisma } from 'wasp/server'
import { filesNoticeText, type DismissFilesNoticeArgs, type FilesNotice, type GetFilesNoticeArgs } from '@agenthix/core'
import type { ConversationHomeRef } from './contract'
import { requireConversationReader } from './readingRule'
import { canAccessPlace, isPersonIn } from './members/reading'
import { projectPlace } from './sourcePlaces'

type Ctx = { user?: { id: string } | null }

const NONE: FilesNotice = { show: false, text: null }

/** The project and agent the notice names, when it concerns this reader at all. */
async function concerns(ref: ConversationHomeRef, userId: string): Promise<{ projectId: string; text: string } | null> {
  if (ref.home !== 'PROJECT' || !ref.projectId || !ref.agentId) return null
  const [project, agent] = await Promise.all([
    prisma.project.findUnique({ where: { id: ref.projectId }, select: { name: true, personalOwnerId: true } }),
    prisma.agent.findUnique({ where: { id: ref.agentId }, select: { name: true } }),
  ])
  if (!project || project.personalOwnerId || !agent) return null
  if (!(await isPersonIn(ref.id, userId)) || !(await canAccessPlace(projectPlace(ref.projectId), userId))) return null
  return { projectId: ref.projectId, text: filesNoticeText(agent.name, project.name) }
}

export const getFilesNotice = async (args: GetFilesNoticeArgs, context: Ctx): Promise<FilesNotice> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  const about = await concerns(ref, userId)
  if (!about) return NONE
  const seen = await prisma.conversationFilesNoticeSeen.findUnique({ where: { userId_projectId: { userId, projectId: about.projectId } }, select: { userId: true } })
  return seen ? NONE : { show: true, text: about.text }
}

/** *Got it*: not said to this person in this project again. Nothing to do where it does not concern them. */
export const dismissFilesNotice = async (args: DismissFilesNoticeArgs, context: Ctx): Promise<void> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  const about = await concerns(ref, userId)
  if (!about) return
  await prisma.conversationFilesNoticeSeen.upsert({
    where: { userId_projectId: { userId, projectId: about.projectId } }, create: { userId, projectId: about.projectId }, update: {},
  })
}
