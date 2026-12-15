/**
 * The newcomer's line (the unit's collaboration spec, section 8; safeguards, section 5): when a person is added and
 * earlier messages are hidden from them, hq says so to them alone, once, in their own Private channel: "Earlier
 * messages from Storefront aren't shown to you".
 *
 * What it reveals, and no more:
 * - **That earlier messages from a project they cannot access exist**, named only when the project is one whose name
 *   they may know anyway (an open project, which everyone in the organisation may see listed). Any other such
 *   project is folded into one plain sentence, "Some earlier messages aren't shown to you", with no name.
 * - **No number**: neither how many messages nor how many places.
 * - **Nothing of anyone's own space**: a record of someone's Private channel or own space leaves no sign
 *   (safeguards, section 7), so it never counts here, and nor does a record they can read.
 * - Only records written before they joined: what is hidden later is the channels' own business.
 */
import { prisma } from 'wasp/server'
import type { NewcomerLine, NewcomerLineBody } from '@agenthix/core'
import { appendMessage } from '../store/messages'
import { openPrivateChannel } from '../store/routing'
import { conversationEvents } from '../coordinator/events'
import { parsePlace, personPlace } from '../sourcePlaces'
import { canAccessPlace } from './placeAccess'
import { isProjectVisibleTo } from '../../projects/membership'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('ConversationNewcomer')

export type EarlierRecord = { sourcePlaces: readonly string[]; channelPlace: string | null }

/**
 * The projects whose earlier records the newcomer is not shown: each project place of a record they cannot read for
 * it, leaving out every record in someone's own Private channel and every place of someone's own space.
 */
export async function hiddenProjectsAmong(records: readonly EarlierRecord[], canAccess: (place: string) => Promise<boolean>): Promise<string[]> {
  const access = new Map<string, Promise<boolean>>()
  const may = (place: string) => {
    if (!access.has(place)) access.set(place, canAccess(place))
    return access.get(place)!
  }
  const hidden = new Set<string>()
  for (const record of records) {
    if (record.channelPlace !== null && parsePlace(record.channelPlace)?.kind !== 'project') continue
    const places = new Set([...record.sourcePlaces, ...(record.channelPlace ? [record.channelPlace] : [])])
    for (const place of places) {
      const parsed = parsePlace(place)
      if ((parsed?.kind === 'project' || parsed?.kind === 'tasks') && !(await may(place))) hidden.add(parsed.id)
    }
  }
  return [...hidden].sort()
}

/** The line, from each hidden project's name when the newcomer may know it (null otherwise); null when nothing is hidden. */
export function newcomerLineOf(hidden: ReadonlyArray<{ projectId: string; name: string | null }>): NewcomerLine | null {
  if (hidden.length === 0) return null
  const places = hidden.flatMap(h => (h.name ? [{ projectId: h.projectId, name: h.name }] : [])).sort((a, b) => a.name.localeCompare(b.name))
  return { places, others: places.length < hidden.length }
}

const listed = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

export function newcomerLineText(line: NewcomerLine): string {
  const names = line.places.map(p => p.name)
  if (names.length === 0) return "Some earlier messages aren't shown to you."
  if (line.others) return `Some earlier messages aren't shown to you, among them those from ${listed(names)}.`
  return `Earlier messages from ${listed(names)} aren't shown to you.`
}

export interface NewcomerDeps {
  /** The person's member row, when they are in the conversation. */
  joined(conversationId: string, personId: string): Promise<{ memberId: string; joinedAt: Date } | null>
  /** The records written before then: their places, and their channel's place. */
  earlier(conversationId: string, before: Date): Promise<EarlierRecord[]>
  canAccess(place: string, personId: string): Promise<boolean>
  /** The project's name when the person may know it exists; null otherwise. */
  nameIfVisible(projectId: string, personId: string): Promise<string | null>
  write(conversationId: string, personId: string, memberId: string, body: NewcomerLineBody): Promise<void>
}

/** Writes the newcomer's line for a person just added, when anything earlier is hidden from them. Never throws: the add stands. */
export async function tellNewcomer(conversationId: string, personId: string, deps: NewcomerDeps = liveDeps): Promise<NewcomerLine | null> {
  try {
    const joined = await deps.joined(conversationId, personId)
    if (!joined) return null
    const hidden = await hiddenProjectsAmong(await deps.earlier(conversationId, joined.joinedAt), place => deps.canAccess(place, personId))
    const line = newcomerLineOf(await Promise.all(hidden.map(async projectId => ({ projectId, name: await deps.nameIfVisible(projectId, personId) }))))
    if (!line) return null
    await deps.write(conversationId, personId, joined.memberId, { text: newcomerLineText(line), newcomer: line })
    return line
  } catch (err) {
    logger.error(`could not write the newcomer's line for ${personId} in ${conversationId}`, err)
    return null
  }
}

const liveDeps: NewcomerDeps = {
  async joined(conversationId, personId) {
    const row = await prisma.conversationMember.findFirst({ where: { conversationId, personId }, select: { id: true, joinedAt: true } })
    return row && { memberId: row.id, joinedAt: row.joinedAt }
  },
  async earlier(conversationId, before) {
    const [rows, channels] = await Promise.all([
      prisma.conversationMessage.findMany({
        where: { conversationId, createdAt: { lt: before } }, distinct: ['sourcePlaces', 'channelId'], select: { sourcePlaces: true, channelId: true },
      }),
      prisma.conversationChannel.findMany({ where: { conversationId }, select: { id: true, place: true } }),
    ])
    const placeOf = new Map(channels.map(c => [c.id, c.place]))
    // A channel this read does not know of is never one to name: it is treated as someone's own.
    return rows.map(r => ({ sourcePlaces: r.sourcePlaces, channelPlace: r.channelId ? placeOf.get(r.channelId) ?? 'person:' : null }))
  },
  canAccess: canAccessPlace,
  async nameIfVisible(projectId, personId) {
    if (!(await isProjectVisibleTo(projectId, personId))) return null
    return (await prisma.project.findUnique({ where: { id: projectId }, select: { name: true } }))?.name ?? null
  },
  async write(conversationId, personId, memberId, body) {
    const channelId = await openPrivateChannel(prisma, conversationId, personId)
    const { message, duplicate } = await appendMessage({
      conversationId, role: 'PLATFORM', kind: 'NOTICE', body,
      alsoFrom: [personPlace(personId)], onlyFrom: true, channelId,
      // Once for each time they are added: a member row is new each time.
      clientMessageId: `newcomer:${memberId}`,
    })
    if (!duplicate) conversationEvents.message(conversationId, message)
  },
}
