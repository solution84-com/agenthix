/**
 * The parts of a shared conversation one person may read and write to (the unit's collaboration spec, section 5): the
 * main conversation, each place's channel they can access now, and their own Private channel. What the message box's
 * *To:* offers is `getConversationParts`; where a message goes is `sendPartOf`, checked when it is admitted.
 *
 * A place's channel is never opened by a person: hq opens it the first time a record must go there, so a person writes
 * only to one that exists. Their own Private channel is opened by the first message they send to it. A part the person
 * cannot read, a channel of another conversation and one that does not exist are refused alike, as not found.
 */
import { HttpError, prisma } from 'wasp/server'
import type { ConversationPartRef, ConversationPartView, ConversationPartsView, GetConversationPartsArgs } from '@agenthix/core'
import type { ConversationHomeRef } from './contract'
import { canAccessPlace } from './members/placeAccess'
import { isPersonIn, memberReadersOfPart, peopleIn } from './members/reading'
import { requireConversationReader } from './readingRule'
import { parsePlace, personPlace } from './sourcePlaces'
import { openPrivateChannel } from './store/routing'

type Ctx = { user?: { id: string } | null }

export const PART_NOT_FOUND = 'That part of the conversation was not found. Nothing was sent.'

/** Where an admitted message goes: its channel (null for the main conversation) and that channel's place. */
export type SendPart = { channelId: string | null; place: string | null }

export const MAIN_PART: SendPart = { channelId: null, place: null }

function isPartRef(to: unknown): to is ConversationPartRef {
  if (!to || typeof to !== 'object') return false
  const kind = (to as { kind?: unknown }).kind
  if (kind === 'main' || kind === 'private') return true
  return kind === 'place' && typeof (to as { channelId?: unknown }).channelId === 'string'
}

/**
 * The part a person's message goes to, checked now. The main conversation carries nothing, so a message box that
 * always says where it sends still sends while shared conversations are off; any other part needs them on.
 */
export async function sendPartOf(ref: ConversationHomeRef, to: unknown, userId: string): Promise<SendPart> {
  if (to === undefined || to === null) return MAIN_PART
  if (!isPartRef(to)) throw new HttpError(400, 'Say which part of the conversation the message goes to. Nothing was sent.')
  if (to.kind === 'main') return MAIN_PART
  if (ref.home === 'TASK' || !(await isPersonIn(ref.id, userId))) throw new HttpError(404, PART_NOT_FOUND)
  if (to.kind === 'place') {
    const channel = await prisma.conversationChannel.findFirst({ where: { id: to.channelId, conversationId: ref.id }, select: { id: true, place: true } })
    // Of the Private channels only one's own may be named, as a record of it does (Try again); anyone else's is never one's to write in.
    if (!channel || (channel.place !== personPlace(userId) && (parsePlace(channel.place)?.kind !== 'project' || !(await canAccessPlace(channel.place, userId))))) {
      throw new HttpError(404, PART_NOT_FOUND)
    }
    return { channelId: channel.id, place: channel.place }
  }
  const place = personPlace(userId)
  const open = await prisma.conversationChannel.findUnique({ where: { conversationId_place: { conversationId: ref.id, place } }, select: { id: true } })
  if (open) return { channelId: open.id, place }
  // In a conversation only they read, the main conversation is already theirs alone: no Private channel is opened.
  if ((await peopleIn(ref.id)).length < 2) throw new HttpError(404, PART_NOT_FOUND)
  return { channelId: await openPrivateChannel(prisma, ref.id, userId), place }
}

/**
 * The agents that read a part: every agent of the conversation (its members that are agents, and its lead). A turn in
 * a place's channel is given that channel's records whichever of them answers there: what an agent reads is narrowed
 * by the part's people (safeguards, section 1), never by the agent's own assignment, which decides only where it may
 * start work. So the label names them all rather than fewer than can read it.
 */
async function conversationAgents(conversationId: string): Promise<string[]> {
  const [members, conversation] = await Promise.all([
    prisma.conversationMember.findMany({ where: { conversationId, agentId: { not: null } }, select: { agentId: true } }),
    prisma.conversation.findUnique({ where: { id: conversationId }, select: { agentId: true } }),
  ])
  return [...new Set([...members.map(m => m.agentId!), ...(conversation?.agentId ? [conversation.agentId] : [])])].sort()
}

/** Whether a channel holds anything but hq's own lines: a message a person wrote in it, or an agent's answer. */
async function talkedIn(conversationId: string, channelId: string): Promise<boolean> {
  const row = await prisma.conversationMessage.findFirst({ where: { conversationId, channelId, role: { in: ['PERSON', 'AGENT'] } }, select: { id: true } })
  return row !== null
}

/** What the message box's *To:* offers this person, and what each block of their timeline is. */
export const getConversationParts = async (args: GetConversationPartsArgs, context: Ctx): Promise<ConversationPartsView> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  const main: ConversationPartView = { kind: 'main' }
  if (ref.home === 'TASK' || !(await isPersonIn(ref.id, userId))) return { parts: [main], choose: false }
  const channels = await prisma.conversationChannel.findMany({ where: { conversationId: ref.id }, select: { id: true, place: true }, orderBy: { openedAt: 'asc' } })
  const places: Extract<ConversationPartView, { kind: 'place' }>[] = []
  const agents = await conversationAgents(ref.id)
  let own: string | null = null
  for (const channel of channels) {
    const place = parsePlace(channel.place)
    // A project's tasks mark records and are never a part (store/routing.ts).
    if (!place || place.kind === 'tasks') continue
    if (place.kind === 'person') {
      if (place.id === userId) own = channel.id
      continue
    }
    if (!(await canAccessPlace(channel.place, userId))) continue
    const project = await prisma.project.findUnique({ where: { id: place.id }, select: { name: true } })
    places.push({
      kind: 'place', channelId: channel.id, place: channel.place, name: project?.name ?? '',
      people: await memberReadersOfPart(ref.id, channel.id), agents,
    })
  }
  places.sort((a, b) => a.name.localeCompare(b.name))
  // Only you is offered beside the others: someone who reads only the main conversation is given no choice. Their own
  // channel existing is not enough, since hq opens it for its own lines (a newcomer's notice when they are added back,
  // a model pick's line, a memory note); only one they talked in, or were answered in, is a part they read.
  const offerOwn = (places.length > 0 && (await peopleIn(ref.id)).length > 1) || (own !== null && (await talkedIn(ref.id, own)))
  // Their own channel, once open, is always a part of their timeline, so its block is marked Only you whatever *To:*
  // offers; *To:* is drawn only with a choice to make.
  const parts: ConversationPartView[] = [main, ...places, ...(offerOwn || own !== null ? [{ kind: 'private' as const, channelId: own }] : [])]
  return { parts, choose: places.length > 0 || offerOwn }
}
