/**
 * The presses on a way-in card (wayIn/card.ts; the unit's collaboration spec, section 3). Each checks the presser's own
 * authority now, never the card's: the card is the same for every viewer, and only says what was offered.
 *
 * - *Add to Storefront* (`add`): someone who may add agents to the project, as assigning an agent anywhere asks
 *   (`requireMayAssignAgents`). The agent joins the project; that gives the asker nothing (admission runs for them, as
 *   for any work, the next time it is asked for).
 * - *Ask a Storefront admin* (`ask`): the person whose request was refused, once. The project's admins are notified
 *   with fixed words naming the agent and the project, and nothing of the conversation: no link, no title, no
 *   conversation id, since an admin who is not in it must learn nothing of it. Who asked is the notification's actor,
 *   an id named when it is read. They answer from the notification
 *   (`answerAgentJoinRequest`), and *Not now* tells the asker in the conversation.
 * - *Bring Ledger in* (`bring_in`): a member of the conversation; only an agent the card named, still in the project.
 *
 * A card the presser cannot see (it is labelled with the project) is answered as one that is not there.
 */
import { HttpError, prisma } from 'wasp/server'
import type {
  AnswerAgentJoinRequestArgs, AnswerWayInArgs, AnswerWayInResult, GetWayInFactsArgs, WayIn, WayInFacts,
} from '@agenthix/core'
import { requireConversationReader } from '../readingRule'
import { isPersonIn, maySeeRecord } from '../members/reading'
import { addAgent } from '../members/membership'
import { appendMessage, toMessageView } from '../store/messages'
import { conversationEvents } from '../coordinator/events'
import { openJson, sealJson } from '../sealing'
import { projectPlace } from '../sourcePlaces'
import { requireMayAssignAgents } from '../../projects/membership'
import { addAgentToProject } from '../../projects/agentAssignment'
import { notificationsChanged } from '../../server/personEvents'
import { AGENT_JOIN_REQUEST_TYPE } from '../../notifications/notificationKinds'
import { storedWayInOf } from './card'

type Ctx = { user?: { id: string } | null }

export const WAY_IN_NOT_FOUND = 'That card was not found. Nothing was changed.'
export const REQUEST_NOT_FOUND = 'That request was not found. Nothing was changed.'

type Card = { id: string; conversationId: string; channelId: string | null; body: Record<string, unknown>; wayIn: WayIn }

const subjectOf = (cardId: string) => `agent-join:${cardId}`

async function cardRow(where: { id: string; conversationId?: string }): Promise<(Card & { sourcePlaces: string[] }) | null> {
  const row = await prisma.conversationMessage.findFirst({
    where: { ...where, role: 'PLATFORM', kind: 'NOTICE' }, select: { id: true, conversationId: true, channelId: true, sourcePlaces: true, body: true },
  })
  if (!row) return null
  const body = openJson<Record<string, unknown>>(row.body)
  const wayIn = storedWayInOf(body)
  return wayIn ? { ...row, body, wayIn } : null
}

/** The card, when this reader of the conversation may see it now. */
async function visibleCard(conversationId: unknown, messageId: unknown, userId: string): Promise<Card> {
  const ref = await requireConversationReader(conversationId as string, userId)
  if (typeof messageId !== 'string' || messageId === '') throw new HttpError(404, WAY_IN_NOT_FOUND)
  const card = await cardRow({ id: messageId, conversationId: ref.id })
  if (!card || !(await maySeeRecord(ref.id, card, userId))) throw new HttpError(404, WAY_IN_NOT_FOUND)
  return card
}

async function mayAssign(projectId: string, userId: string): Promise<boolean> {
  try {
    await requireMayAssignAgents(projectId, userId)
    return true
  } catch (err) {
    if (err instanceof HttpError) return false
    throw err
  }
}

async function mark(card: Card, next: WayIn): Promise<WayIn> {
  const row = await prisma.conversationMessage.update({ where: { id: card.id }, data: { body: sealJson({ ...card.body, wayIn: next }) } })
  conversationEvents.messageUpdated(card.conversationId, toMessageView(row))
  return next
}

/** hq's line beside the card, in its part and with its label: only people who can access the project read it. */
async function lineBeside(card: Card, text: string): Promise<void> {
  const { message } = await appendMessage({
    conversationId: card.conversationId, role: 'PLATFORM', kind: 'NOTICE', body: { text },
    alsoFrom: [projectPlace(card.wayIn.projectId)], onlyFrom: true, channelId: card.channelId,
  })
  conversationEvents.message(card.conversationId, message)
}

async function handleRequests(cardId: string): Promise<void> {
  const open = await prisma.notification.findMany({ where: { type: AGENT_JOIN_REQUEST_TYPE, subjectKey: subjectOf(cardId), status: { in: ['unread', 'read'] } }, select: { userId: true } })
  await prisma.notification.updateMany({ where: { type: AGENT_JOIN_REQUEST_TYPE, subjectKey: subjectOf(cardId) }, data: { status: 'handled' } })
  if (open.length > 0) notificationsChanged(open.map(n => n.userId))
}

async function add(card: Card, userId: string): Promise<WayIn> {
  const w = card.wayIn
  if (w.state === 'added' || w.state === 'declined') return w
  await requireMayAssignAgents(w.projectId, userId)
  await addAgentToProject({ projectId: w.projectId, agentId: w.agentId })
  const next = await mark(card, { ...w, state: 'added' })
  await handleRequests(card.id)
  await lineBeside(card, `${w.agentName} was added to ${w.projectName}. Ask again to start the work there.`)
  return next
}

export const getWayInFacts = async (args: GetWayInFactsArgs, context: Ctx): Promise<WayInFacts> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const card = await visibleCard(args?.conversationId, args?.messageId, userId)
  const w = card.wayIn
  const open = w.state === 'offered' || w.state === 'asked'
  const mayAdd = open && (await mayAssign(w.projectId, userId))
  const mayAsk = w.state === 'offered' && !mayAdd && w.askerId === userId
  const mayBringIn = w.state !== 'added' && w.bringIn.length > 0 && (await isPersonIn(card.conversationId, userId))
  let reason: string | null = null
  if (!mayAdd && !mayAsk) {
    reason = w.state === 'asked' ? `Waiting for a ${w.projectName} admin.`
      : w.state === 'added' ? `${w.agentName} is in ${w.projectName}.`
        : w.state === 'declined' ? `A ${w.projectName} admin chose Not now.`
          : `Only someone who may add agents to ${w.projectName}, or the person who asked, acts on this.`
  }
  return { mayAdd, mayAsk, mayBringIn, reason }
}

export const answerWayIn = async (args: AnswerWayInArgs, context: Ctx): Promise<AnswerWayInResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const card = await visibleCard(args?.conversationId, args?.messageId, userId)
  const w = card.wayIn
  if (args?.answer === 'add') return { state: (await add(card, userId)).state }
  if (args?.answer === 'ask') {
    if (w.askerId !== userId) throw new HttpError(403, 'Only the person who asked for this work asks an admin. Nothing was changed.')
    if (w.state !== 'offered') return { state: w.state }
    const admins = await prisma.projectMember.findMany({
      where: { projectId: w.projectId, role: 'ADMIN', user: { deactivatedAt: null } }, select: { userId: true },
    })
    if (admins.length === 0) throw new HttpError(409, `${w.projectName} has no admin to ask. An organisation admin can add ${w.agentName} there. Nothing was changed.`)
    // Fixed words, no conversation content: the admin may not be in the conversation. No person is named in the words
    // either: a notification is stored text, kept for its admin after the asker may have been erased (adr-0100). Who
    // asked is the actor's id, named when the notification is read, and blanked when the asker is erased.
    await prisma.notification.createMany({
      data: admins.map(a => ({
        userId: a.userId, type: AGENT_JOIN_REQUEST_TYPE, title: `Add ${w.agentName} to ${w.projectName}?`,
        body: `Someone in a conversation asked for ${w.agentName} to work in ${w.projectName}.`, actionLabel: `Add to ${w.projectName}`,
        subjectKey: subjectOf(card.id), actorId: userId,
      })),
    })
    notificationsChanged(admins.map(a => a.userId))
    return { state: (await mark(card, { ...w, state: 'asked' })).state }
  }
  if (args?.answer === 'bring_in') {
    if (!(await isPersonIn(card.conversationId, userId))) throw new HttpError(403, 'Only people in this conversation bring an agent in. Nothing was changed.')
    const candidate = w.bringIn.find(c => c.agentId === args.bringInAgentId)
    const still = candidate && await prisma.projectAgent.findUnique({ where: { projectId_agentId: { projectId: w.projectId, agentId: candidate.agentId } }, select: { agentId: true } })
    if (!candidate || !still) throw new HttpError(409, `That agent is not one to bring in for ${w.projectName} now. Nothing was changed.`)
    await addAgent(card.conversationId, userId, candidate.agentId)
    if (!(w.broughtIn ?? []).includes(candidate.agentId)) {
      await mark(card, { ...w, broughtIn: [...(w.broughtIn ?? []), candidate.agentId] })
      await lineBeside(card, `${candidate.name} was brought in to work in ${w.projectName}.`)
    }
    return { state: w.state }
  }
  throw new HttpError(400, 'Answer the card with add, ask or bring_in. Nothing was changed.')
}

export const answerAgentJoinRequest = async (args: AnswerAgentJoinRequestArgs, context: Ctx): Promise<AnswerWayInResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  if (args?.answer !== 'add' && args?.answer !== 'not_now') throw new HttpError(400, 'Answer the request with add or not_now. Nothing was changed.')
  const notification = typeof args?.notificationId === 'string'
    ? await prisma.notification.findFirst({ where: { id: args.notificationId, userId, type: AGENT_JOIN_REQUEST_TYPE }, select: { subjectKey: true } })
    : null
  const cardId = notification?.subjectKey?.startsWith('agent-join:') ? notification.subjectKey.slice('agent-join:'.length) : null
  const card = cardId ? await cardRow({ id: cardId }) : null
  if (!card) {
    // The card went with its conversation: the request asks nothing of anyone any more.
    if (cardId) await handleRequests(cardId)
    throw new HttpError(404, REQUEST_NOT_FOUND)
  }
  if (args.answer === 'add') return { state: (await add(card, userId)).state }
  const w = card.wayIn
  await requireMayAssignAgents(w.projectId, userId)
  if (w.state !== 'asked') return { state: w.state }
  const next = await mark(card, { ...w, state: 'declined' })
  await handleRequests(card.id)
  await lineBeside(card, `A ${w.projectName} admin chose Not now, so ${w.agentName} isn't in ${w.projectName}.`)
  return { state: next.state }
}
