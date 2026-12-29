/**
 * What the lead is told of its places every turn (agent knowledge spec, part 4, P6): the conversation's places by the
 * names the person sees, read from the same re-checked list the tools use (../places.ts), after the cached part of
 * the prompt. A place the person lost is no longer among them, so it is no longer named.
 *
 * A conversation keeps no places (adr-0207) to add to, and the block is given only to a
 * turn whose part one person reads: it names, for that person, the place work runs in when none is named (the home,
 * or their own space where they cannot act in it: members/home.ts) and the places the conversation already used that
 * they can open now (../placesUsed.ts), and says that work is asked for, not added.
 */
import { prisma } from 'wasp/server'
import type { PlaceSummary } from '../placesProtocol'
import { locateWorkspace } from '../../branches/workspaceLocation'
import { addedPlaces, ownPlace, placeKey, placesConversation, samePlace, summaries, type Place } from '../places'
import { asConversationPlace, placesAlreadyUsedBy } from '../placesUsed'
import { workPlaceFor } from '../members/home'
import { homePlace } from '../sourcePlaces'
import type { PartFilter } from '../members/parts'

export interface PlacesForLead {
  /** The conversation's own place; null when its project is gone. */
  own: PlaceSummary | null
  /** Those the person added, oldest first. */
  added: PlaceSummary[]
  /** The conversation's own open branches, one per code workspace its work changed; absent when none. */
  branches?: ConversationBranch[]
  /** Outside a task's conversation: `own` is where work runs when no place is named, and `added` the places already used. */
  asked?: boolean
}

export interface ConversationBranch { branch: string; workspace: string; workspaceId: string }

const named = (p: PlaceSummary) => `${p.name} (its pages are named ${p.level}:)`

export function placesTurnBlock({ own, added, branches = [], asked = false }: PlacesForLead): string {
  const lines = ["[This conversation's places, checked this turn]"]
  if (own) lines.push(`- ${named(own)}: ${asked ? 'where work runs when the person names no place' : "the conversation's own"}`)
  for (const p of added) lines.push(`- ${named(p)}: ${asked ? 'worked in earlier in this conversation' : 'added by the person'}`)
  if (!own && added.length === 0) lines.push('- none: its project is gone')
  for (const b of branches) {
    lines.push(
      `This conversation's own branch ${b.branch} is in the code workspace ${b.workspace} (workspaceId ${b.workspaceId}): ` +
        'work you start with that workspace works on it, and a person merges it into main. When the person asks to merge ' +
        'it into main, start work there at once, with a brief saying the person asks to merge the branch into main: the ' +
        'work shows them a confirmation with Merge. Never tell them you cannot merge, or to merge it themselves.',
    )
  }
  if (asked) {
    lines.push(
      "The organisation's knowledge (org:) and the platform guide (platform:) are always in reach.",
      'Knowledge is searched only in the places above. Work can start in any place start_work lists, for the person',
      'you answer: when they ask for work in another place, start it there. Finding nothing in a place you cannot',
      'search does not mean it is empty; never answer as if it were, and never use one of these places instead.',
    )
    return lines.join('\n')
  }
  lines.push(
    "The organisation's knowledge (org:) and the platform guide (platform:) are always in reach.",
    'Any other place, a project or the person\'s space, is out of reach in a task\'s conversation: you cannot search',
    'it or start work there, so finding nothing in it does not mean it is empty. When the person names one or needs',
    'one, say it is out of reach here; never answer as if it were empty, and never use one of these places instead.',
  )
  return lines.join('\n')
}

/** For a person: where their work runs by default, and the places already used they can open. */
async function askedPlacesFor(conversation: NonNullable<Awaited<ReturnType<typeof placesConversation>>>, personId: string): Promise<{ own: Place | null; others: Place[] }> {
  const at = conversation.home === 'TASK' ? null : await workPlaceFor(conversation, personId)
  // In the home, as the home reads (a project that is someone's own space is that space); else the person's own.
  const own = at === null || at === homePlace(conversation) ? await ownPlace(conversation) : asConversationPlace(at)
  return { own, others: await placesAlreadyUsedBy(conversation.id, personId, own) }
}

/**
 * The places as the turn's tools reach them, by their names; null for a conversation that is gone. `personId` is the
 * one person who reads the turn's part, for whom they are named; without one, nothing is named (a task's
 * conversation names its places for everyone).
 */
export async function placesForLead(conversationId: string, personId?: string | null): Promise<PlacesForLead | null> {
  const conversation = await placesConversation(conversationId)
  if (!conversation) return null
  if (conversation.home !== 'TASK') {
    if (!personId) return null
    const { own, others } = await askedPlacesFor(conversation, personId)
    return { ...(await namedPlaces(conversationId, own, others)), asked: true }
  }
  const [own, added] = await Promise.all([ownPlace(conversation), addedPlaces(conversation)])
  const others: Place[] = added.map(a => a.place).filter(p => !own || !samePlace(p, own))
  return namedPlaces(conversationId, own, others)
}

/** Whom the block names places for: the one person who reads the turn's part, where it is cut; none where several do. */
export function placesReaderOf(part: Pick<PartFilter, 'all' | 'readers'>): string | null | undefined {
  if (part.all) return undefined
  return part.readers.length === 1 ? part.readers[0] : null
}

async function namedPlaces(conversationId: string, own: Place | null, others: Place[]): Promise<PlacesForLead> {
  const names = await summaries(own ? [own, ...others] : others)
  const summaryOf = (p: Place) => names.get(placeKey(p)) ?? null
  const branches = await conversationBranches(conversationId, own ? [own, ...others] : others)
  return {
    own: own ? summaryOf(own) : null,
    added: others.map(summaryOf).filter((s): s is PlaceSummary => s !== null),
    ...(branches.length > 0 ? { branches } : {}),
  }
}

/** The conversation's open branches in its places, with their workspaces' names; one whose workspace cannot be found is left out. */
async function conversationBranches(conversationId: string, places: readonly Place[]): Promise<ConversationBranch[]> {
  const rows = await prisma.workspaceBranch.findMany({
    where: { conversationId, state: 'OPEN', fromComputer: false }, select: { name: true, workspaceId: true }, orderBy: { createdAt: 'asc' },
  })
  const found = await Promise.all(rows.map(async r => {
    const ws = await locateWorkspace(r.workspaceId).catch(() => null)
    const inPlace = ws && places.some(p => samePlace(p, { type: ws.ref.ownerType, id: ws.ref.ownerId }))
    return ws && inPlace ? { branch: r.name, workspace: ws.name, workspaceId: r.workspaceId } : null
  }))
  return found.filter((b): b is ConversationBranch => b !== null)
}
