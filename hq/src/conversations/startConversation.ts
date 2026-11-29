/**
 * Starting a conversation (conversational experience spec, Who a person talks to): typing in a person's own
 * space or in a project starts a new conversation with the person's primary agent, or with another of the home's
 * agents chosen before the first message, on the talking model picked then if one was. The conversation and its
 * first message are stored together; the same
 * first message sent twice — a retry after a dropped connection — starts one conversation. Started for voice, from
 * the voice button of an empty box, it has no message yet: what the person says becomes its first.
 */
import { HttpError, prisma } from 'wasp/server'
import {
  MESSAGE_MAX_CHARS,
  type StartConversationArgs,
  type StartConversationResult,
} from '../shared/conversations/protocol'
import { agentChoicesFor } from './primaryAgent'
import { appendMessageIn } from './store/messages'
import { afterMessageAdmitted } from './afterAdmission'
import { requireOfferedModel } from './modelChoice'
import { requirePickedSkill } from './work/pickedSkill'
import { startWithOf, startingMembers } from './members/startWith'
import { announceCommentSend, bodyOf, prepareFirstMessageComments, recordCommentSendIn } from '../comments/sending'

type Ctx = { user?: { id: string } | null }

/** The longest client message id taken: a UUID, with room to spare. */
const CLIENT_ID_MAX = 100

function requireMessage(args: StartConversationArgs, withComments: boolean): { text: string; clientMessageId: string } {
  const text = typeof args?.text === 'string' ? args.text.trim() : ''
  if (text === '' && args?.voice !== true && !withComments) throw new HttpError(400, 'Write a message to start the conversation')
  if (text.length > MESSAGE_MAX_CHARS) throw new HttpError(400, `A message can be at most ${MESSAGE_MAX_CHARS} characters`)
  const clientMessageId = args.clientMessageId
  if (typeof clientMessageId !== 'string' || clientMessageId === '' || clientMessageId.length > CLIENT_ID_MAX) {
    throw new HttpError(400, 'A message needs the id its client gave it')
  }
  return { text, clientMessageId }
}

export const startConversation = async (args: StartConversationArgs, context: Ctx): Promise<StartConversationResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const withComments = Array.isArray(args?.comments) && args.comments.length > 0
  if (withComments && args.voice === true) throw new HttpError(400, 'Comments go with a written first message. Nothing was started.')
  if ((args as { replyTo?: unknown })?.replyTo !== undefined) throw new HttpError(400, 'A new conversation\'s first message is not a reply. Nothing was started.')
  const { text, clientMessageId } = requireMessage(args, withComments)
  const skill = requirePickedSkill(args?.skill)

  const sentBefore = (text || withComments) && await prisma.conversationMessage.findFirst({
    where: { clientMessageId, authorId: userId, seq: 1, conversation: { openedById: userId } },
    select: { id: true, conversationId: true },
  })
  if (sentBefore) return { conversationId: sentBefore.conversationId, messageId: sentBefore.id }

  // The people in *With*, and a conversation of people only, with no agent.
  const start = await startWithOf(args, userId)
  const choices = start.peopleOnly ? [] : await agentChoicesFor({ home: args.home, projectId: args.projectId }, userId)
  const agentId = start.peopleOnly ? null : args.agentId ?? choices[0]?.id
  if (!agentId && !start.peopleOnly) throw new HttpError(409, args.home === 'PROJECT' ? 'Add an agent to this project to talk to it' : 'There is no agent to talk to yet')
  if (agentId && !choices.some(a => a.id === agentId)) throw new HttpError(400, 'That agent cannot be talked to here')
  const projectId = args.home === 'PROJECT' ? args.projectId! : null
  // A model picked before the first message is checked against what the home offers now, as a later change is.
  const talking = args.model === undefined || !agentId ? null : (await requireOfferedModel(
    { id: '', home: args.home, projectId, taskId: null, openedById: userId, agentId }, args.model, userId,
  )).choice
  // The comments its first message carries, checked now against everyone it starts with (comments spec, section 8).
  const comments = withComments ? await prepareFirstMessageComments(args.comments, [userId, ...start.people], userId) : null

  const { conversationId, message } = await prisma.$transaction(async (tx) => {
    const conversation = await tx.conversation.create({
      data: {
        home: args.home,
        projectId,
        openedById: userId,
        agentId,
        // Its opener is its first admin (adr-0209).
        // A model picked before the first message is the opener's own pick, which is what answers them.
        members: { create: startingMembers(userId, start, talking) },
        ...(talking && { talkingModel: talking.model, talkingProviderId: talking.providerId }),
      },
      select: { id: true },
    })
    if (!text && !comments) return { conversationId: conversation.id, message: null }
    const { message } = await appendMessageIn(tx, {
      conversationId: conversation.id,
      role: 'PERSON',
      kind: 'TEXT',
      body: { text, ...(skill && { skill }), ...(comments && bodyOf(comments)) },
      ...(comments && comments.places.length > 0 && { alsoFrom: comments.places }),
      authorId: userId,
      clientMessageId,
    })
    if (comments) {
      // Its only part is the main conversation: a message the one rule would move is not started at all.
      if (message.channelId) throw new HttpError(409, 'Not everyone this conversation starts with can see these comments. Nothing was started.')
      await recordCommentSendIn(tx, comments, { conversationId: conversation.id, channelId: null, messageId: message.id, userId })
    }
    return { conversationId: conversation.id, message }
  })

  if (!message) return { conversationId, messageId: null }
  await afterMessageAdmitted(conversationId, message)
  if (comments) announceCommentSend(comments, conversationId)
  return { conversationId, messageId: message.id }
}
