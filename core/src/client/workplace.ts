/**
 * The rest of what a client reads of the workplace: the organisation before and after sign-in, Home's signals,
 * notifications, pins and the project cards.
 */
import type { SiteSilence } from '../protocol/combinedRead.js'
import { parseProtocolVersion } from '../protocol/connection.js'
import type { HqVersions } from './protocol.js'
import type { PictureRecipeView } from './pictures.js'

// ── The organisation ──

export type OrgCard = {
  name: string
  handle: string | null
  vision: string
  avatarUrl: string | null
  coverUrl: string | null
}

export type SignInShowsChoice = 'cover' | 'name' | 'nothing'

/** What the sign-in page may show: every field the admin's choice leaves out is null. */
export type PublicOrgIdentity = { shows: SignInShowsChoice } & { [K in keyof OrgCard]: OrgCard[K] | null }

/** `GET /api/org/public-identity`, with no session: the organisation as its admin chose to show it, and hq's versions. */
export type PublicIdentityAnswer = PublicOrgIdentity & HqVersions

/** `getOrgIdentity`: the whole identity, for a signed-in member. */
export type OrgIdentity = {
  id: string
  name: string
  handle: string | null
  vision: string
  mission: string
  avatarUrl: string | null
  coverUrl: string | null
  /** The recipes the avatar and the cover were drawn from; null for an upload. */
  avatarRecipe?: PictureRecipeView | null
  coverRecipe?: PictureRecipeView | null
  /** When the organisation began on Agenthix: "on Agenthix since March 2026". */
  since: Date | null
  /** How much of this the sign-in page shows to someone not signed in. */
  signInShows: SignInShowsChoice
}

// ── Home ──

export type HomeSignalsArgs = {
  /** The end of the caller's day, as their device keeps time (ISO). */
  until: string
}

export type HomeSignals = {
  notificationsNeedingYou: number
  agentsAtWork: number
  comingUpToday: number
}

// ── Notifications ──

/** A notification as the panel shows it: in two lines, with the task it is about when it is about one. */
export type NotificationItem = {
  id: string
  type: string
  title: string
  body: string
  actionLabel: string | null
  actionUrl: string | null
  status: string
  createdAt: Date
  /** False for a persistent notification only its subject being addressed clears: no Dismiss. */
  dismissible: boolean
  task: { key: string; title: string; agent: { name: string; avatarUrl: string | null } | null } | null
  /** Line 2: why it is here, in one line — after the command, when there is one. */
  detail: string
  /** A tool request's first command: line 2 reads "Wants to run <command> <detail>". */
  command: string | null
  /**
   * Since 1.9. The person whose act the notification is about (who asked for an agent to join a project), named by
   * hq's one naming rule when it is read. Null or absent when it names no one; erasing that person blanks it.
   */
  actor?: { id: string; name: string; avatarUrl: string | null } | null
}

// ── Pins ──

/**
 * `SPACE` since 1.10: a team space, pinned to the space switcher. `TASK`, `ARTEFACT`, `WORKSPACE`, `ROUTINE` and
 * `WORKROOM` (a project's Workroom, by the project's id) since 1.11, for the places' list panels. hq sends no pin of a
 * kind to a client on a version before the one that carries it (`clientKnowsPinKind`).
 */
export const PIN_KINDS = ['PROJECT', 'BOARD', 'AGENT', 'SPACE', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM'] as const
export type PinKindName = (typeof PIN_KINDS)[number]

/** The client protocol version that first carries each pin kind added after 1.0. */
export const PIN_KINDS_SINCE: { readonly [K in PinKindName]?: string } = {
  SPACE: '1.10', TASK: '1.11', ARTEFACT: '1.11', WORKSPACE: '1.11', ROUTINE: '1.11', WORKROOM: '1.11',
}

/** Whether a client that stated `clientVersion` knows `kind`. One that states none is hq's own, and does. */
export function clientKnowsPinKind(kind: PinKindName, clientVersion: string | null | undefined): boolean {
  const since = PIN_KINDS_SINCE[kind]
  if (!since || clientVersion == null || clientVersion.trim() === '') return true
  const stated = parseProtocolVersion(clientVersion.trim())
  const first = parseProtocolVersion(since)!
  if (!stated) return false
  return stated.major > first.major || (stated.major === first.major && stated.minor >= first.minor)
}

/** A pin as the navigation shows it: the item resolved to its name, its link and, for an agent, its avatar. */
export type PinnedItem = {
  id: string
  kind: PinKindName
  itemId: string
  name: string
  href: string
  avatarUrl: string | null
}

/** `pinItem` and `unpinItem`. */
export type PinArgs = { kind: PinKindName; itemId: string }

// ── The places' list panels (hq's own pages; navigation, places.md §4) ──

/** The kinds a place's list panel lists: Find, Pinned and Recent. A Workroom is its project's, by the project's id. */
export const LIST_PLACE_KINDS = ['PROJECT', 'BOARD', 'TASK', 'ARTEFACT', 'WORKSPACE', 'ROUTINE', 'WORKROOM'] as const
export type ListPlaceKind = (typeof LIST_PLACE_KINDS)[number]

/**
 * The kinds HQ keeps a record of opening, for Recent: each list panel's, and `SPACE`, a team space, for the space
 * switcher (Your space is never recorded). The space and project switchers show the first three of `getPanelList`.
 */
export const RECENT_KINDS = [...LIST_PLACE_KINDS, 'SPACE'] as const
export type RecentKindName = (typeof RECENT_KINDS)[number]

/** `recordOpen`: the item's own page was shown. An item the person cannot see is refused quietly, as if recorded. */
export type RecordOpenArgs = { kind: RecentKindName; itemId: string }

/**
 * A row of a list panel: the item's name, and its project's key and name (for its address and for the row's second
 * line, which tells two of one name apart); null where it is in no project (Chat's workspaces, an artefact of a chat
 * of one's own). `livesIn` is where an item in no project lives instead, for that line: "Chat" for a workspace, the
 * conversation it came from for an artefact; absent where `projectName` says it. `openedAt` is when the person last
 * opened it (ISO 8601), null where they never have. `taskKey` (`ABC-12`) is a task's, and `spaceKey` a space's.
 * `href` is the item's own page, built by hq.
 */
export type ListPlaceItem = {
  id: string
  name: string
  href: string
  projectKey: string | null
  projectName: string | null
  livesIn?: string
  openedAt: string | null
  taskKey?: string
  spaceKey?: string
}

/** `getPanelList`. `cursor` is the last page's `nextCursor`; `limit` is at most `LIST_PLACE_PAGE_MAX`. */
export type PanelListArgs = { kind: RecentKindName; cursor?: string | null; limit?: number }

/**
 * A page of a list panel: `pinned` on the first page only, in pin order; then `recent`, newest first, never a pinned
 * one. `nextCursor` is null at the end. Workspaces are held by the sites: one that did not answer is named in
 * `unanswered`, and its workspaces are not listed.
 */
export type PanelList = { pinned: ListPlaceItem[]; recent: ListPlaceItem[]; nextCursor: string | null; unanswered: SiteSilence[] }

/** `findInPlace`: the items whose name holds `text`, over what the place lists, A to Z. */
export type FindInPlaceArgs = { kind: RecentKindName; text: string; cursor?: string | null; limit?: number }
export type FindInPlaceResult = { items: ListPlaceItem[]; nextCursor: string | null; unanswered: SiteSilence[] }

export const LIST_PLACE_PAGE_DEFAULT = 30
export const LIST_PLACE_PAGE_MAX = 100

// ── Projects ──

export type ProjectCardLine = {
  projectId: string
  needsYouCount: number
  runningCount: number
  lastRunAt: string | null
  /** Its tasks not done and not archived. */
  openCount?: number
  /** When anything in it last changed: a task, the project itself, or a run. */
  lastActivityAt?: string | null
}

/** `isMember` is false for an open project the person has not joined: its card opens the preview. */
export type ProjectCard = ProjectCardLine & { isMember: boolean }

/** `getProjectCards`: each project's line, and the sites that did not answer for theirs. */
export type ProjectCardsView = { cards: ProjectCard[]; unanswered: SiteSilence[] }
