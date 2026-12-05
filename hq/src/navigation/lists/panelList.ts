/**
 * A place's list panel (navigation, places.md §4, L10–L13; panel-slot.md T11): Pinned, then Recent, newest first,
 * as far as the person scrolls; and Find. Built from access at every read (R3).
 *
 * Recent's rows hold a bare item id, so its access rule can't join them; instead the person's ids of that kind (at
 * most `RECENT_KEPT`) are put to the place's own rule first, and the page is then read from the database over only
 * the ids that rule allowed, by `(openedAt, itemId)`. The filter is inside the paging query, so a page is never short
 * for rows the viewer can't see, and a row they lose access to drops out and comes back with their access.
 */
import { prisma } from 'wasp/server'
import type { FindInPlaceResult, ListPlaceItem, PanelList, RecentKindName } from '@agenthix/core'
import { HELD_SOURCES } from './heldSources'
import { STORED_SOURCES } from './storedSources'
import { findCursor, recentCursor, type RecentAfter } from './listCursor'
import type { FindAfter, ListedItem, PlaceSource } from './listedItem'

/** The most opens of one kind kept for a person: the newest. */
export const RECENT_KEPT = 500

export const SOURCES: Record<RecentKindName, PlaceSource> = { ...HELD_SOURCES, ...STORED_SOURCES }

const RECENT_ORDER = [{ openedAt: 'desc' }, { itemId: 'desc' }] as const

function afterWhere(after: RecentAfter | null) {
  if (!after) return {}
  return { OR: [{ openedAt: { lt: after.openedAt } }, { openedAt: after.openedAt, itemId: { lt: after.itemId } }] }
}

const withOpened = (item: ListedItem, openedAt: Date | null): ListPlaceItem => ({ ...item, openedAt: openedAt?.toISOString() ?? null })

/** The person's pins of `kind` that they may see, in pin order (first page only). */
async function pinnedOf(source: PlaceSource, viewerId: string, pinIds: string[], listed: Map<string, ListedItem>) {
  const visible = source.pinsBy === 'listed' ? listed : await source.see(viewerId, pinIds)
  return pinIds.flatMap(id => (visible.has(id) ? [withOpened(visible.get(id)!, null)] : []))
}

export async function readPanelList(viewerId: string, kind: RecentKindName, after: RecentAfter | null, limit: number): Promise<PanelList> {
  const source = SOURCES[kind]
  const [opens, pins] = await Promise.all([
    prisma.recentOpen.findMany({ where: { userId: viewerId, kind }, select: { itemId: true } }),
    prisma.pin.findMany({ where: { userId: viewerId, kind }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { itemId: true } }),
  ])
  const pinIds = pins.map(p => p.itemId)
  const pinned = new Set(pinIds)
  const asked = opens.map(o => o.itemId).filter(id => !pinned.has(id))
  // Pins ride on the same listing where the place resolves pins by it, so a site is asked once.
  const listing = await source.listed(viewerId, source.pinsBy === 'listed' && !after ? [...asked, ...pinIds] : asked)
  const allowed = asked.filter(id => listing.items.has(id))

  const rows = allowed.length === 0 ? [] : await prisma.recentOpen.findMany({
    where: { userId: viewerId, kind, itemId: { in: allowed }, ...afterWhere(after) },
    orderBy: [...RECENT_ORDER], take: limit + 1, select: { itemId: true, openedAt: true },
  })
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    pinned: after ? [] : await pinnedOf(source, viewerId, pinIds, listing.items),
    recent: page.map(r => withOpened(listing.items.get(r.itemId)!, r.openedAt)),
    nextCursor: rows.length > limit && last ? recentCursor(last) : null,
    unanswered: listing.unanswered,
  }
}

/** Find: by name over what the place lists, A to Z, each row with when the person last opened it. */
export async function readFindInPlace(
  viewerId: string, kind: RecentKindName, text: string, after: FindAfter | null, limit: number,
): Promise<FindInPlaceResult> {
  const found = await SOURCES[kind].find(viewerId, text, after, limit + 1)
  const page = found.items.slice(0, limit)
  const opened = page.length === 0 ? [] : await prisma.recentOpen.findMany({
    where: { userId: viewerId, kind, itemId: { in: page.map(i => i.id) } }, select: { itemId: true, openedAt: true },
  })
  const openedAt = new Map(opened.map(o => [o.itemId, o.openedAt]))
  const last = page[page.length - 1]
  return {
    items: page.map(i => withOpened(i, openedAt.get(i.id) ?? null)),
    nextCursor: found.items.length > limit && last ? findCursor({ name: last.name, id: last.id }) : null,
    unanswered: found.unanswered,
  }
}

/** Whether the viewer may open the item, or the place lists it for them: what an open is recorded for. */
export async function mayRecord(viewerId: string, kind: RecentKindName, itemId: string): Promise<boolean> {
  const source = SOURCES[kind]
  if ((await source.see(viewerId, [itemId])).has(itemId)) return true
  return (await source.listed(viewerId, [itemId])).items.has(itemId)
}

/** Moves the item's open to now, making the row the first time; then keeps only the newest `RECENT_KEPT`. */
export async function noteOpen(viewerId: string, kind: RecentKindName, itemId: string, now = new Date()): Promise<void> {
  const where = { userId_kind_itemId: { userId: viewerId, kind, itemId } }
  try {
    await prisma.recentOpen.upsert({ where, create: { userId: viewerId, kind, itemId, openedAt: now }, update: { openedAt: now } })
  } catch (err) {
    // A second tab opening it at the same moment made the row first: move it on as an update.
    if ((err as { code?: string }).code !== 'P2002') throw err
    await prisma.recentOpen.update({ where, data: { openedAt: now } })
  }
  const stale = await prisma.recentOpen.findMany({
    where: { userId: viewerId, kind }, orderBy: [...RECENT_ORDER], skip: RECENT_KEPT, select: { id: true },
  })
  if (stale.length > 0) await prisma.recentOpen.deleteMany({ where: { id: { in: stale.map(s => s.id) } } })
}
