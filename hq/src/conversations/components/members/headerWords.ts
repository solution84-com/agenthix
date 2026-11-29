/**
 * The words and the picture of the header every conversation shares (the unit's collaboration members spec, *The
 * header*), made from `getConversationHeader`'s answer. No database, no React: the screens and their tests read these.
 */
import type { ConversationHeaderMember, ConversationHeaderView, ConversationHomeView } from '@agenthix/core'

/** The home as the second line names it: a project's name, "Your space", or "Sam's space". */
export function homeWords(home: ConversationHomeView): string {
  if (home.kind === 'project') return home.name
  return home.yours ? 'Your space' : `${home.name}'s space`
}

/** "Mia", "Mia and Kernel", "Mia, Kernel and Scout", "Mia, Kernel, Scout and 2 more": the first three, then a count. */
export function namesWords(names: readonly string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]!
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
}

/** The second line: where, then with whom ("Storefront · Mia, Kernel and Scout"); the home alone when nobody else is in it. */
export function whereAndWith(header: Pick<ConversationHeaderView, 'home' | 'others'>): string {
  const home = homeWords(header.home)
  const who = namesWords(header.others.map(o => o.name))
  return who ? `${home} · ${who}` : home
}

/**
 * The conversation's picture: the other member in a direct chat, the first two others (by when they joined) in a
 * group. Made by the product, never chosen, so it stays as it is until one of those two leaves.
 */
export function pictureOf(others: readonly ConversationHeaderMember[]): ConversationHeaderMember[] {
  return others.slice(0, 2)
}

/** The first agent among the others: the one a memory warning names ("what Kernel remembers about you"). */
export function firstAgentName(others: readonly ConversationHeaderMember[]): string | null {
  return others.find(o => o.kind === 'agent')?.name ?? null
}
