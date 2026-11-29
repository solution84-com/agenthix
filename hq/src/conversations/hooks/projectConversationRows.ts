/**
 * The rows of a project's conversations (collaboration, *Screens*: the chat's right nav and the Conversations tab),
 * client-safe and pure. The list is `getProjectConversations`'s: every conversation the person is in that worked in the
 * project, its home or not. Each row's state (unread, needs you, working, its last line) is taken from the person's
 * live conversations list when it holds the row, since that list follows the socket and the project's list is read
 * once.
 */
import { newestFirst, type InboxConversation } from '../../shared/conversations/inbox'

export type ProjectConversationRow = InboxConversation & { openedByMe: boolean }

/** The project's rows with the live state of each one the person's list holds, newest first. */
export function withLiveState(rows: readonly ProjectConversationRow[], live: readonly InboxConversation[]): ProjectConversationRow[] {
  const byId = new Map(live.map((c) => [c.id, c]))
  return newestFirst(rows.map((r) => {
    const now = byId.get(r.id)
    return now ? { ...now, openedByMe: r.openedByMe } : r
  }))
}

const placeName = (c: Pick<InboxConversation, 'place'>) => (c.place.kind === 'space' ? 'Your space' : c.place.name)

/** Whether the conversation lives in the project, or only worked in it. */
export const homedIn = (c: Pick<InboxConversation, 'place'>, projectId: string) => c.place.kind === 'project' && c.place.id === projectId

/** "Mia, Kernel and Scout", "Mia, Kernel, Scout and 2 more": who is in it besides the viewer, as hq lists them. */
export function membersWords(members: NonNullable<InboxConversation['members']>): string {
  const names = members.others.map((o) => o.name)
  if (names.length === 0) return ''
  if (members.more > 0) return `${names.join(', ')} and ${members.more} more`
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Where a row says the conversation is, for a project's list, and with whom (never the viewer): its home and its members
 * ("Storefront · Mia, Kernel and Scout"), or its agent where hq names no members; a conversation homed elsewhere says it
 * worked here ("Your space · Leo · worked in Storefront"), as its records' places (`workedIn`) put it in this list.
 */
export function whereLine(c: InboxConversation, project: { id: string; name: string }): string {
  const withWhom = c.members ? membersWords(c.members) : c.agent?.name ?? ''
  const worked = !homedIn(c, project.id) ? `worked in ${project.name}` : null
  return [placeName(c), withWhom, worked].filter(Boolean).join(' · ')
}

/** The last thing said, and who said it: "You: …", "Leo: …", "Kernel: …"; null before anything is. */
export function lastLineWords(c: InboxConversation, myId: string | null = null): string | null {
  if (!c.lastLine) return null
  const who = c.lastLine.who
    ? (c.lastLine.who.kind === 'person' && c.lastLine.who.id === myId ? 'You' : c.lastLine.who.name)
    : c.lastLine.by === 'you' ? 'You' : c.agent?.name ?? 'Agent'
  return `${who}: ${c.lastLine.text}`
}
