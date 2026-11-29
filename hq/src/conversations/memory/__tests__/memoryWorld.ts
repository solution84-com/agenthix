/**
 * A small world for the one memory rule's callers, read through the same queries the live rule makes: Sam and Mia in
 * a Storefront conversation, which only Sam can access Payments from. Each test file wires it with
 *
 *   vi.mock('wasp/server', async () => (await import('./memoryWorld')).waspServer)
 *   vi.mock('<path>/conversations/members/reading', async () => (await import('./memoryWorld')).reading)
 *   vi.mock('<path>/projects/personalProject', async () => (await import('./memoryWorld')).personalProject)
 *   vi.mock('<path>/comments/readers', async () => (await import('./memoryWorld')).readers)
 */
type Comment = { id: string; file: unknown; conversationId: string | null; channelId: string | null }

export const world = {
  home: 'PROJECT' as 'PERSON' | 'PROJECT' | 'TASK',
  people: ['sam'] as string[],
  /** Channel id → place, all of conversation c1. */
  channels: new Map<string, string>(),
  /** Message id → turn id, all of conversation c1. */
  messages: new Map<string, string>(),
  /** Comment sends: comment id and the message it went with. */
  sends: [] as { commentId: string; messageId: string }[],
  comments: [] as Comment[],
  /** Part readers of a comment's conversation part, by `conversationId|channelId`. */
  partReaders: new Map<string, string[]>(),
  personalOwners: new Map<string, string>(),
  sessions: new Map<string, { conversationId: string | null; primaryOwnerType: string | null; primaryOwnerId: string | null; userId?: string; metadata?: unknown }>(),
  left: new Set<string>(),
  /** Operations: the worker session, whether a run took it, and its channel's place. */
  operations: [] as { workerSessionId: string; ran: boolean; place: string | null }[],
  /** People who cannot act in the project home (tools/turnPlace.ts): their turn acts in their own space. */
  outsideHome: new Set<string>(),
}

export function resetWorld(): void {
  world.home = 'PROJECT'
  world.people = ['sam']
  world.channels = new Map()
  world.messages = new Map([['m1', 't1']])
  world.sends = []
  world.comments = []
  world.partReaders = new Map()
  world.personalOwners = new Map()
  world.sessions = new Map()
  world.left = new Set()
  world.operations = []
  world.outsideHome = new Set()
}
resetWorld()

/** A comment on a file of Storefront, which every member of the project sees. */
export const onStorefrontFile = (id = 'cm1'): Comment => ({ id, file: { loc: { ownerType: 'project', ownerId: 'storefront' }, path: 'plans/pricing.md' }, conversationId: null, channelId: null })
/** A comment on a file of Sam's own space. */
export const onSamsOwnFile = (id = 'cm2'): Comment => ({ id, file: { loc: { ownerType: 'user', ownerId: 'sam' }, path: 'notes.md' }, conversationId: null, channelId: null })
/** A comment on an artefact of conversation c1's main part. */
export const onArtefact = (id = 'cm3'): Comment => ({ id, file: { artefact: '20261126T120000000Z-0a1b2c3d', path: 'index.html' }, conversationId: 'c1', channelId: null })

/** Sends the comment with message m1, which turn t1 answers. */
export function sendWithTurn(comment: Comment): void {
  world.comments.push(comment)
  world.sends.push({ commentId: comment.id, messageId: 'm1' })
}

type Where = Record<string, unknown>
const inList = (v: unknown, list: unknown): boolean => !list || (list as { in: string[] }).in.includes(v as string)

export const waspServer = {
  HttpError: class HttpError extends Error {
    constructor(readonly statusCode: number, message?: string) { super(message) }
  },
  prisma: {
    conversation: { findUnique: async ({ where }: { where: Where }) => (where.id === 'c1' ? { home: world.home, title: null } : null) },
    conversationChannel: {
      findUnique: async ({ where }: { where: Where }) => {
        const place = world.channels.get(where.id as string)
        return place ? { place, conversationId: 'c1' } : null
      },
    },
    conversationMessage: {
      findMany: async ({ where }: { where: Where }) => [...world.messages].filter(([, turn]) => turn === where.turnId).map(([id]) => ({ id })),
    },
    commentSend: {
      findMany: async ({ where }: { where: Where }) => world.sends.filter(s => inList(s.messageId, where.messageId)).map(s => ({ commentId: s.commentId })),
    },
    comment: {
      findMany: async ({ where }: { where: Where }) => world.comments.filter(c => inList(c.id, where.id)).map(({ file, conversationId, channelId }) => ({ file, conversationId, channelId })),
    },
    user: { findUnique: async ({ where }: { where: Where }) => ({ deactivatedAt: world.left.has(where.id as string) ? new Date() : null }) },
    agentSession: { findUnique: async ({ where }: { where: Where }) => world.sessions.get(where.id as string) ?? null },
    operation: {
      findMany: async () => [],
      findFirst: async ({ where }: { where: { workerSessionId: string; runId?: unknown; channel: { place: string } } }) =>
        world.operations.find(o => o.workerSessionId === where.workerSessionId && o.ran && o.place === where.channel.place) ? { id: 'op' } : null,
    },
  },
}

export const reading = {
  peopleIn: async () => [...world.people],
  /** The head count the callers asked before the one memory rule. */
  othersRead: async () => world.people.length > 1,
  /** Whether the person has the home's own authority, as members/reading.ts decides it. */
  actsInHome: async (conversation: { home: string; openedById: string }, userId: string) => {
    if (conversation.home === 'TASK') return true
    if (conversation.home === 'PERSON') return conversation.openedById === userId
    return !world.outsideHome.has(userId)
  },
}

export const personalProject = {
  personalOwnerOf: async (projectId: string) => world.personalOwners.get(projectId) ?? null,
  taskRunOwner: async () => null,
}

export const readers = {
  partReaderDeps: { readers: async (conversationId: string, channelId: string | null) => world.partReaders.get(`${conversationId}|${channelId ?? ''}`) ?? [] },
}
