/**
 * The words of Members, its confirms and Adding someone (the unit's collaboration members spec; collaboration,
 * sections 3 and 8), made from the server's data. No database, no React. A person is named from their id: the stored
 * records carry none, and someone no longer listed reads as a former member.
 */
import type { AddPersonFacts, ConversationMemberView, ConversationMembersView } from '@agenthix/core'
import { namesWords } from './headerWords'

export const FORMER_MEMBER = 'a former member'

/** A person's name from their id, among the members; "you" for the viewer. */
export function nameOf(members: readonly ConversationMemberView[], personId: string | null, me: string | null): string {
  if (personId === null) return FORMER_MEMBER
  if (personId === me) return 'you'
  return members.find(m => m.kind === 'person' && m.whoId === personId)?.name ?? FORMER_MEMBER
}

/** The one who started it: the person whose own row they added themselves. */
export function startedIt(member: ConversationMemberView): boolean {
  return member.kind === 'person' && member.addedById === member.whoId
}

/** Under an agent: "Added by Mia", "Added by you". */
export function addedByWords(members: readonly ConversationMemberView[], member: ConversationMemberView, me: string | null): string {
  return `Added by ${nameOf(members, member.addedById, me)}`
}

/** The line under the lists: what the viewer's role lets them do. */
export function roleWords(view: Pick<ConversationMembersView, 'members' | 'role'>, me: string | null): string {
  if (view.role === 'ADMIN') return 'Admins remove people, rename, change settings, archive and delete. Any member can add people and agents.'
  const admins = view.members.filter(m => m.kind === 'person' && m.role === 'ADMIN' && m.whoId !== me).map(m => m.name)
  const who = admins.length === 0 ? '' : admins.length === 1 ? ` ${admins[0]} is the admin.` : ` ${namesWords(admins)} are the admins.`
  return `You can read, write, add people and agents, and leave.${who}`
}

export type LeaveWords = { title: string; body: string[]; confirm: string; deletes: boolean }

/**
 * The confirm before leaving: the last person is told it deletes the conversation; the last admin who becomes admin;
 * the owner of a space home whose space it becomes.
 */
export function leaveWords(view: ConversationMembersView, title: string): LeaveWords {
  const named = `“${title || 'New conversation'}”`
  if (view.leavingDeletes) {
    return {
      title: `Leave and delete ${named}?`,
      body: ['You are the last person in it, so leaving deletes it: its messages, photos and files go at once.'],
      confirm: 'Leave and delete',
      deletes: true,
    }
  }
  const body = ['You stop seeing it, and work you started in it stops. What you wrote stays.']
  const name = (id: string) => view.members.find(m => m.kind === 'person' && m.whoId === id)?.name ?? FORMER_MEMBER
  if (view.leavingMakesAdmin) body.push(`You are its last admin: ${name(view.leavingMakesAdmin)} becomes admin.`)
  if (view.leavingPassesHomeTo) body.push(`Its home is your space: it becomes ${name(view.leavingPassesHomeTo)}'s space, the longest-standing admin.`)
  return { title: `Leave ${named}?`, body, confirm: 'Leave', deletes: false }
}

/** The confirm before removing someone: their work stops at once. */
export function removeWords(member: ConversationMemberView): { title: string; body: string } {
  if (member.kind === 'agent') return { title: `Remove ${member.name} from the conversation?`, body: `${member.name} stops answering here, and its work in this conversation stops.` }
  return {
    title: `Remove ${member.name} from the conversation?`,
    body: `${member.name} stops seeing it, and work they started in it stops. What they wrote stays.`,
  }
}

/** One place the newcomer won't see: "Leo can't access Storefront. Leo won't see 9 earlier messages from Storefront, …". */
function wontSeeWords(name: string, w: AddPersonFacts['wontSee'][number]): string {
  const place = w.kind === 'project' ? (w.name ?? 'a project') : 'your own space'
  const count = w.earlierMessages === 1 ? '1 earlier message' : `${w.earlierMessages} earlier messages`
  const earlier = w.earlierMessages > 0 ? ` ${name} won't see ${count} from ${place}, and new` : ' New'
  return `${name} can't access ${place}.${earlier} work there will be shown only to people who can access it.`
}

export type AddWords = {
  /** Why they cannot be added; the dialog offers no Add. */
  refused: string | null
  /** What the adder is told first, each a paragraph. */
  warnings: string[]
  /** The line under the warnings, when a place was counted. */
  counted: string | null
  /** The offer to move the conversation to a project. */
  offerHomeChange: string | null
}

/** What the Add dialog says about adding this person, from the server's facts. */
export function addWords(facts: AddPersonFacts, name: string, agentName: string | null): AddWords {
  if (facts.leftOrganisation) return { refused: `${name} is no longer in the organisation, so they can't be added.`, warnings: [], counted: null, offerHomeChange: null }
  if (facts.alreadyIn) return { refused: `${name} is already in this conversation.`, warnings: [], counted: null, offerHomeChange: null }
  const warnings = facts.wontSee.map(w => wontSeeWords(name, w))
  if (facts.onlyYouRead && facts.answersUsedYourMemory) {
    warnings.push(`${name} will see the earlier messages, including answers that used what ${agentName ?? 'an agent'} remembers about you.`)
  }
  return {
    refused: null,
    warnings,
    // Said only under a count: a home named before any work there counts nothing.
    counted: facts.wontSee.some(w => w.earlierMessages > 0) ? 'Only places you can access are counted.' : null,
    offerHomeChange: facts.offerHomeChange ? 'Work here stays private to whoever asks. Move this conversation to a project to share the work?' : null,
  }
}
