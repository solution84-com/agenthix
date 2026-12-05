/**
 * What every place's source answers with (navigation, places.md §4), and the two rules each kind holds: who may open
 * an item (`see`: what `recordOpen` and a pin check) and what the place's own page lists for the viewer (`listed`:
 * what Recent and Find show). Client-safe: no server imports.
 */
import type { ListPlaceItem, SiteSilence } from '@agenthix/core'

/** A row before it is known when the person opened it. */
export type ListedItem = Omit<ListPlaceItem, 'openedAt'>

/** Where a name search stands: the last row of the page before, A to Z by name, then id. */
export type FindAfter = { name: string; id: string }

export type Resolved = { items: Map<string, ListedItem>; unanswered: SiteSilence[] }
export type Found = { items: ListedItem[]; unanswered: SiteSilence[] }

export type PlaceSource = {
  /** Of `ids`, those the viewer may open, each resolved. */
  see(viewerId: string, ids: string[]): Promise<Map<string, ListedItem>>
  /** Of `ids`, those the place's page lists for the viewer. */
  listed(viewerId: string, ids: string[]): Promise<Resolved>
  /** The rows the place lists whose name holds `text`, A to Z, after `after`, at most `limit`. */
  find(viewerId: string, text: string, after: FindAfter | null, limit: number): Promise<Found>
  /**
   * Which rule the Pinned group is resolved by. `listed` where asking `see` costs a call per pin to a site
   * (workspaces): the listing already answers for every one.
   */
  pinsBy: 'see' | 'listed'
}

/** The order Find lists in, in memory: by name, then id, so a cursor names one place in it. */
export function byNameThenId(a: { name: string; id: string }, b: { name: string; id: string }): number {
  return a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** A name search over rows already read: what the cursor has not passed, matching, A to Z. */
export function findInRows(rows: ListedItem[], text: string, after: FindAfter | null, limit: number): ListedItem[] {
  const needle = text.toLocaleLowerCase()
  return rows
    .filter(r => r.name.toLocaleLowerCase().includes(needle))
    .sort(byNameThenId)
    .filter(r => !after || byNameThenId(r, after) > 0)
    .slice(0, limit)
}

/**
 * Find over a place whose rows are read A to Z by stored name, with a few (`labelled`) shown by a label instead: the
 * labelled ones are matched by the words they show, past the cursor, and set among the stored rows in order, whose own
 * order is kept; at most `limit`.
 */
export function mergeLabelled(named: ListedItem[], labelled: ListedItem[], text: string, after: FindAfter | null, limit: number): ListedItem[] {
  const merged = [...named]
  for (const r of findInRows(labelled, text, after, limit)) {
    const at = merged.findIndex(n => byNameThenId(r, n) < 0)
    merged.splice(at === -1 ? merged.length : at, 0, r)
  }
  return merged.slice(0, limit)
}

/** The page a project-held item opens under: Your space's own address, or the project's. */
export function placeBase(project: { key: string; personalSpace: boolean }): string {
  return project.personalSpace ? '/space' : `/projects/${encodeURIComponent(project.key)}`
}

/** Where a workspace in no project lives, said on its row's second line: one of a person's own is Chat's. */
export const WORKSPACE_LIVES_IN = 'Chat'

/**
 * Where an artefact in no project lives, said on its row's second line: the conversation it came from; with no title,
 * the place Your artefacts names for it (Your space, or a project the person left).
 */
export function artefactLivesIn(a: { conversationTitle: string | null; place: { kind: 'space' } | { kind: 'project'; name: string } }): string {
  return a.conversationTitle?.trim() || (a.place.kind === 'space' ? 'Your space' : a.place.name)
}
