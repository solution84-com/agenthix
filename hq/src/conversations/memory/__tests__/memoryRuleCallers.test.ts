/**
 * Every reader and writer of a person's memory goes through the one memory rule (collaboration security rules 8 and
 * 19): the probe before a turn (`turnPrincipal`), the memory tools of a turn and of a run (`memoryPrincipalOf`), and
 * the memory a worker's run starts with (`sessionMayUseMemory`, which dispatch asks). Each refuses in a part two people
 * read and in a conversation of one person whose turn carries a comment others see, and allows the person's own
 * Private channel.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { onSamsOwnFile, onStorefrontFile, resetWorld, sendWithTurn, world } from './memoryWorld'

vi.mock('wasp/server', async () => (await import('./memoryWorld')).waspServer)
vi.mock('../../members/reading', async () => (await import('./memoryWorld')).reading)
vi.mock('../../../projects/personalProject', async () => (await import('./memoryWorld')).personalProject)
vi.mock('../../../comments/readers', async () => (await import('./memoryWorld')).readers)
vi.mock('../../../server/controlplane/runOnBehalfOf', () => ({ personOfRun: async () => 'sam' }))

import { turnPrincipal } from '../turnPrincipal'
import { memoryPrincipalOf } from '../../../memory/principal'
import { sessionMayUseMemory } from '../memoryRule'

const conversation = { id: 'c1', home: 'PROJECT' as const, projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' }

/** Each caller, asked for Sam's memory in the part `channelId` of turn t1 (or, for a worker, the place it works in). */
const callers: [string, (channelId: string | null, workerPlace: { type: 'project' | 'user'; id: string }) => Promise<string | null>][] = [
  ['the probe before a turn', async channelId => (await turnPrincipal({ conversation, agentId: 'kernel', trigger: 'MESSAGE', actingUserId: 'sam', operationIds: [], turnId: 't1', channelId })).personId],
  ['a turn\'s memory tools', async channelId => (await memoryPrincipalOf({ kind: 'turn', turn: {
    conversationId: 'c1', turnId: 't1', agentId: 'kernel', home: 'PROJECT', projectId: 'storefront', taskId: null, actingUserId: 'sam', channelId,
    role: null, permissions: {} as never, expiresAt: Date.now() + 60_000,
  } }, 'recall')).personId],
  ['a worker run\'s memory tools', async (_c, place) => {
    world.sessions.set('w1', { conversationId: 'c1', primaryOwnerType: place.type, primaryOwnerId: place.id })
    return (await memoryPrincipalOf({ kind: 'run', claims: { agentId: 'kernel', sessionId: 'w1', startedBy: 'person', runner: { kind: 'person', userId: 'sam' } } } as never, 'recall')).personId
  }],
  ['the memory a worker\'s run starts with', async (_c, place) =>
    (await sessionMayUseMemory({ conversationId: 'c1', primaryOwnerType: place.type, primaryOwnerId: place.id }, 'sam')) ? 'sam' : null],
]

const turnPrincipalFor = async (turnId: string) =>
  (await turnPrincipal({ conversation, agentId: 'kernel', trigger: 'MESSAGE', actingUserId: 'sam', operationIds: [], turnId, channelId: null })).personId

const STOREFRONT = { type: 'project' as const, id: 'storefront' }
const SAMS_SPACE = { type: 'user' as const, id: 'sam' }

beforeEach(() => {
  resetWorld()
  world.channels = new Map([['ch-payments', 'project:payments'], ['ch-sam', 'person:sam'], ['ch-mia', 'person:mia']])
})

describe.each(callers)('%s, through the one memory rule', (_name, ask) => {
  it('gives Sam his memory in a conversation he alone is in', async () => {
    expect(await ask(null, STOREFRONT)).toBe('sam')
  })

  it('refuses it in a part two people read', async () => {
    world.people = ['sam', 'mia']
    expect(await ask(null, STOREFRONT)).toBeNull()
  })

  it('refuses it in a place\'s channel that only Sam can read today', async () => {
    world.people = ['sam', 'mia']
    expect(await ask('ch-payments', { type: 'project', id: 'payments' })).toBeNull()
  })

  it('refuses it in a conversation of one person whose turn carries a comment others see', async () => {
    sendWithTurn(onStorefrontFile())
    expect(await ask(null, STOREFRONT)).toBeNull()
  })

  it('refuses it to every later turn too, once such a comment was sent to the conversation', async () => {
    sendWithTurn(onStorefrontFile())
    world.messages.set('m2', 't2')
    expect(await turnPrincipalFor('t2')).toBeNull()
  })

  it('keeps it where the comment is on Sam\'s own file, which nobody else sees', async () => {
    sendWithTurn(onSamsOwnFile())
    expect(await ask(null, STOREFRONT)).toBe('sam')
  })
})

describe('the Private channel', () => {
  beforeEach(() => { world.people = ['sam', 'mia'] })

  it('gives Sam his memory in his own Private channel, to a turn and to its tools', async () => {
    expect(await callers[0]![1]('ch-sam', STOREFRONT)).toBe('sam')
    expect(await callers[1]![1]('ch-sam', STOREFRONT)).toBe('sam')
  })

  it('gives none to a worker of his, even in his own space: a worker only where he is alone (rule 8)', async () => {
    expect(await callers[2]![1](null, SAMS_SPACE)).toBeNull()
    expect(await callers[3]![1](null, SAMS_SPACE)).toBeNull()
  })

  it('never in someone else\'s Private channel, nor a channel the rule cannot find', async () => {
    expect(await callers[0]![1]('ch-mia', STOREFRONT)).toBeNull()
    expect(await callers[1]![1]('ch-gone', STOREFRONT)).toBeNull()
  })

  it('not even there when the turn carries a comment others see', async () => {
    sendWithTurn(onStorefrontFile())
    expect(await callers[0]![1]('ch-sam', STOREFRONT)).toBeNull()
  })
})
