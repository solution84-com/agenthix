/**
 * Every entry point of a shared conversation stands on the reading rule by itself (collaboration security rule 12):
 * someone signed out is refused 401, and someone who is not a member is told the conversation does not exist, with
 * nothing read but the conversation and whether they have a member row. These entry points were once also behind a
 * feature flag; the reading rule was always the check, and these tests show it holds alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { reads, prisma, HttpError } = vi.hoisted(() => {
  class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  }
  const reads: string[] = []
  const allowed: Record<string, Record<string, (...args: never[]) => unknown>> = {
    conversation: {
      findUnique: async () => ({ id: 'c1', home: 'PERSON', projectId: null, taskId: null, openedById: 'sam', agentId: 'kernel', status: 'ACTIVE', closedReason: null }),
    },
    conversationMember: { findFirst: async () => null },
  }
  const prisma = new Proxy({}, {
    get: (_t, model: string) => new Proxy({}, {
      get: (_m, method: string) => {
        reads.push(`${model}.${method}`)
        const fn = allowed[model]?.[method]
        if (!fn) throw new Error(`read ${model}.${method} past the reading rule`)
        return fn
      },
    }),
  })
  return { reads, prisma, HttpError }
})
vi.mock('wasp/server', () => ({ prisma, HttpError }))
vi.mock('../../../server/roomAccess', () => ({ leaveRoomsNoLongerAllowed: async () => {} }))

import {
  addConversationMember, getAddPersonFacts, getConversationMembers, leaveConversation, removeConversationMember, setConversationMemberRole,
} from '../operations'
import { getConversationHeader } from '../header'
import { changeConversationHome, getHomeChoices } from '../homeChange'
import { setAgentsAnswerOnlyWhenMentioned } from '../../answering/settings'
import { answerMemoryNote } from '../../memory/memoryNote'
import { getConversationParts } from '../../parts'
import { getCopyPlaces } from '../../copyPlaces'
import { listConversationSkillsQuery } from '../../listConversationSkills'
import { findConversationFilesQuery } from '../../findConversationFiles'
import { getSharePreview, shareConversationMessage } from '../../sharing/operations'
import { getArtefactSharePreview, shareConversationArtefact } from '../../sharing/artefactOperations'
import { answerWayIn, getWayInFacts } from '../../wayIn/operations'
import { dismissFilesNotice, getFilesNotice } from '../../filesNotice'
import { getCommentSendWhere } from '../../../comments/sendWhere'
import { summariseConversationNow } from '../../long/segmentOperations'
import { getConversation, getConversationMessages } from '../../conversationQueries'

type Op = (args: never, context: { user?: { id: string } | null }) => Promise<unknown>
const args = { conversationId: 'c1', personId: 'mia', agentId: undefined, memberId: 'm1', role: 'ADMIN', to: { kind: 'space' }, on: true, answer: 'use', messageId: 'n1', fragment: 'q3' }

const ops: [string, Op][] = [
  ['getConversationMembers', getConversationMembers as Op], ['getAddPersonFacts', getAddPersonFacts as Op],
  ['addConversationMember', addConversationMember as Op], ['setConversationMemberRole', setConversationMemberRole as Op],
  ['removeConversationMember', removeConversationMember as Op], ['leaveConversation', leaveConversation as Op],
  ['getConversationHeader', getConversationHeader as Op], ['getHomeChoices', getHomeChoices as Op],
  ['changeConversationHome', changeConversationHome as Op], ['setAgentsAnswerOnlyWhenMentioned', setAgentsAnswerOnlyWhenMentioned as Op],
  ['answerMemoryNote', answerMemoryNote as Op], ['getConversationParts', getConversationParts as Op],
  // Copy to…'s places, and the pickers that answer any member, for where their own turn acts.
  ['getCopyPlaces', getCopyPlaces as Op], ['listConversationSkillsQuery', listConversationSkillsQuery as Op],
  ['findConversationFilesQuery', findConversationFilesQuery as Op],
  ['getSharePreview', getSharePreview as Op], ['shareConversationMessage', shareConversationMessage as Op],
  ['getArtefactSharePreview', getArtefactSharePreview as Op], ['shareConversationArtefact', shareConversationArtefact as Op],
  ['getWayInFacts', getWayInFacts as Op], ['answerWayIn', answerWayIn as Op],
  ['getFilesNotice', getFilesNotice as Op], ['dismissFilesNotice', dismissFilesNotice as Op],
  ['getCommentSendWhere', getCommentSendWhere as Op],
  // The view (an agent conversation's marker) and its messages (each one's run): the reading rule before either.
  ['getConversation', getConversation as Op], ['getConversationMessages', getConversationMessages as Op],
  // *Summarise now* for a part: the reading rule first, before the channel is looked at.
  ['summariseConversationNow (a channel)', ((a: object, c: { user?: { id: string } | null }) => summariseConversationNow({ ...a, channelId: 'ch1' } as never, c as never)) as Op],
]

beforeEach(() => { reads.length = 0 })

describe('a shared conversation’s entry points, for someone outside it @SC-2275', () => {
  it.each(ops)('%s refuses someone signed out with 401, reading nothing', async (_name, op) => {
    await expect(op(args as never, {})).rejects.toMatchObject({ statusCode: 401 })
    expect(reads).toEqual([])
  })

  it.each(ops)('%s tells someone who is not a member it does not exist, reading nothing past the reading rule', async (_name, op) => {
    await expect(op(args as never, { user: { id: 'leo' } })).rejects.toMatchObject({ statusCode: 404 })
    expect(new Set(reads)).toEqual(new Set(['conversation.findUnique', 'conversationMember.findFirst']))
  })
})
