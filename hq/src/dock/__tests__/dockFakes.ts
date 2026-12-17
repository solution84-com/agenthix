/**
 * Stand-ins for the dock's reads of the person's conversations, for the dock's tests. Wire them in a test file with
 *   vi.mock('../useConversationInbox', async () => (await import('./dockFakes')).inboxModule)
 *   vi.mock('../useMarkShownRead', async () => (await import('./dockFakes')).markModule)
 * and set `fake` in `beforeEach` (`resetFake()`).
 */
import type { ConversationInbox, InboxConversation } from '../../shared/conversations/inbox'
import { inboxTotals } from '../../shared/conversations/inbox'

export const fake = {
  inbox: { conversations: [], waiting: 0, needsYou: 0, unread: 0 } as ConversationInbox,
  /** The archived ones, which `useConversationInbox(true)` reads. */
  archived: { conversations: [], waiting: 0, needsYou: 0, unread: 0 } as ConversationInbox,
  /** Each conversation the panel had in sight, as it reported it. */
  inSight: [] as string[],
}

export function resetFake() {
  setInbox([])
  setArchived([])
  fake.inSight = []
}

export function setInbox(conversations: InboxConversation[]) {
  fake.inbox = { conversations, ...inboxTotals(conversations) }
}

export function setArchived(conversations: InboxConversation[]) {
  fake.archived = { conversations, ...inboxTotals(conversations) }
}

export function row(id: string, more: Partial<InboxConversation> = {}): InboxConversation {
  return {
    id, title: `Talk ${id}`, place: { kind: 'space' }, agent: null, lastMessageAt: '2026-11-05T08:00:00Z', lastSeq: 1,
    lastLine: null, needsYou: 0, unread: 0, working: false, ...more,
  }
}

export const inboxModule = { useConversationInbox: (archived = false) => ({ inbox: archived ? fake.archived : fake.inbox, loaded: true }) }

export const markModule = {
  useMarkShownRead: (id: string | null) => { if (id && fake.inSight.at(-1) !== id) fake.inSight.push(id) },
  useMarkSeen: () => () => undefined,
}

/**
 * A project's list (`useProjectConversations`), from the fake conversations: those homed in the project. The
 * project's own reads (by where conversations worked) are tested with the hook.
 */
export const projectConversationsModule = {
  useProjectConversations: (projectId: string | null) => ({
    rows: projectId ? fake.inbox.conversations.filter((c) => c.place.kind === 'project' && c.place.id === projectId).map((c) => ({ ...c, openedByMe: true })) : [],
    loaded: true, failed: null, stale: null,
  }),
}
