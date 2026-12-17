import { worksInProject, type ProjectRole } from '@agenthix/core'
import { CHAT_PATH } from '../chat/chatComposer'
import { inPlace, type InboxConversation, type InboxPlace } from '../shared/conversations/inbox'
import type { PlaceRef } from './startPlace'

/**
 * What the Conversations list shows (polish round 1, g2-future z1–z3): all the person's conversations, or one place's,
 * by home (one home per conversation), so the list is the shortcut to each place's own Conversations.
 */
export type ListPlace =
  | { kind: 'all' }
  | { kind: 'space' }
  | { kind: 'project'; id: string; key: string; name: string }

export const ALL_PLACES: ListPlace = { kind: 'all' }
export const YOUR_SPACE: ListPlace = { kind: 'space' }

export function listPlaceName(place: ListPlace): string {
  if (place.kind === 'all') return 'All conversations'
  return place.kind === 'space' ? 'Your space' : place.name
}

/** The conversations homed in the place, or every one for All. */
export function inListPlace(c: Pick<InboxConversation, 'place'>, place: ListPlace): boolean {
  if (place.kind === 'all') return true
  return inPlace(c, place.kind === 'space' ? null : place.id)
}

/** Where *New conversation here* starts one. */
export function placeRefOf(place: ListPlace): PlaceRef {
  return place.kind === 'project' ? { kind: 'project', key: place.key } : { kind: 'space' }
}

export function sameListPlace(a: ListPlace, b: ListPlace): boolean {
  if (a.kind !== b.kind) return false
  return a.kind !== 'project' || (b.kind === 'project' && a.id === b.id)
}

export interface ProjectToTalkIn { id: string; key: string; name: string; isMember: boolean; myRole?: ProjectRole | null; personalSpace?: boolean }

/** The projects a conversation can live in for the person: those they do the work of (never their space's own project). */
export function projectsToTalkIn<P extends ProjectToTalkIn>(projects: readonly P[]): P[] {
  return projects.filter((p) => worksInProject(p) && !p.personalSpace)
}

const KEY = 'dock-list-place'

/** The place chosen last on this device, so the list opens where it was left. */
export function readListPlace(): ListPlace {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ListPlace | null
    if (stored?.kind === 'space') return YOUR_SPACE
    if (stored?.kind === 'project' && typeof stored.id === 'string' && typeof stored.key === 'string' && typeof stored.name === 'string') {
      return { kind: 'project', id: stored.id, key: stored.key, name: stored.name }
    }
  } catch { /* the default below */ }
  return ALL_PLACES
}

export function rememberListPlace(place: ListPlace): void {
  try { localStorage.setItem(KEY, JSON.stringify(place)) } catch { /* not kept: still applied */ }
}

/** Where a conversation's row opens it from: its home place's list. */
export function basePathOf(place: InboxPlace): string {
  return place.kind === 'space' ? CHAT_PATH : `/projects/${encodeURIComponent(place.key)}`
}

/** The agents in a conversation, by id: its lead and the agents among the members its row names. */
export function agentsIn(c: Pick<InboxConversation, 'agent' | 'members'>): { id: string; name: string }[] {
  const out = new Map<string, string>()
  if (c.agent) out.set(c.agent.id, c.agent.name)
  for (const m of c.members?.others ?? []) if (m.kind === 'agent') out.set(m.id, m.name)
  return [...out].map(([id, name]) => ({ id, name }))
}

/** With no agent chosen, every conversation; with some, those that have any of them in them. */
export function withAnyAgent(c: Pick<InboxConversation, 'agent' | 'members'>, agentIds: readonly string[]): boolean {
  return agentIds.length === 0 || agentsIn(c).some((a) => agentIds.includes(a.id))
}

export interface AgentChoice { id: string; name: string; /** Conversations in the chosen place that have it in them. */ here: number }

/**
 * The agents the list's ⋯ offers: those in the chosen place's conversations first, with how many, most first, then the
 * rest of the person's conversations' agents, A–Z. An agent in none of their conversations has nothing to show.
 */
export function agentChoices(conversations: readonly InboxConversation[], place: ListPlace): { inPlace: AgentChoice[]; rest: AgentChoice[] } {
  const all = new Map<string, AgentChoice>()
  for (const c of conversations) {
    for (const a of agentsIn(c)) {
      const was = all.get(a.id) ?? { id: a.id, name: a.name, here: 0 }
      if (inListPlace(c, place)) was.here += 1
      all.set(a.id, was)
    }
  }
  const list = [...all.values()]
  return {
    inPlace: list.filter((a) => a.here > 0).sort((a, b) => b.here - a.here || a.name.localeCompare(b.name)),
    rest: list.filter((a) => a.here === 0).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** "Juniper", "Juniper and Scout", "Juniper, Scout and Kernel". */
export function namesWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const AGENTS_KEY = 'dock-list-agents'

/** The agents chosen last on this browser, as the place is kept. */
export function readListAgents(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(AGENTS_KEY) ?? '[]') as unknown
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function rememberListAgents(ids: readonly string[]): void {
  try { localStorage.setItem(AGENTS_KEY, JSON.stringify(ids)) } catch { /* not kept: still applied */ }
}
