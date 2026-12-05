/**
 * The cursors of a list panel's two endless lists, and what a caller may ask for. A cursor is opaque to the browser:
 * Recent's names the last row by when it was opened and its item's id; Find's, by name and id. One that can't be read
 * is refused rather than read as the start, so a page is never repeated silently.
 */
import { LIST_PLACE_PAGE_DEFAULT, LIST_PLACE_PAGE_MAX, RECENT_KINDS, type RecentKindName } from '@agenthix/core'
import type { FindAfter } from './listedItem'

export class BadListArgs extends Error {}

/** The longest search text Find takes. */
export const FIND_TEXT_MAX = 200

export type RecentAfter = { openedAt: Date; itemId: string }

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
}

function decode(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch {
    throw new BadListArgs('That cursor is not one this list gave')
  }
}

const isText = (v: unknown, max = 512): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

export const recentCursor = (after: RecentAfter): string => encode([after.openedAt.toISOString(), after.itemId])

export function readRecentCursor(cursor: string | null | undefined): RecentAfter | null {
  if (cursor == null) return null
  const v = decode(cursor)
  if (!Array.isArray(v) || v.length !== 2 || !isText(v[0]) || !isText(v[1])) throw new BadListArgs('That cursor is not one this list gave')
  const openedAt = new Date(v[0])
  if (Number.isNaN(openedAt.getTime())) throw new BadListArgs('That cursor is not one this list gave')
  return { openedAt, itemId: v[1] }
}

export const findCursor = (after: FindAfter): string => encode([after.name, after.id])

export function readFindCursor(cursor: string | null | undefined): FindAfter | null {
  if (cursor == null) return null
  const v = decode(cursor)
  if (!Array.isArray(v) || v.length !== 2 || !isText(v[0]) || !isText(v[1])) throw new BadListArgs('That cursor is not one this list gave')
  return { name: v[0], id: v[1] }
}

export function readKind(kind: unknown): RecentKindName {
  if (typeof kind !== 'string' || !(RECENT_KINDS as readonly string[]).includes(kind)) throw new BadListArgs('That is not a kind of item a place lists')
  return kind as RecentKindName
}

export function readItemId(itemId: unknown): string {
  if (!isText(itemId, 128)) throw new BadListArgs('An item id is required')
  return itemId
}

export function readLimit(limit: unknown): number {
  if (limit == null) return LIST_PLACE_PAGE_DEFAULT
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1) throw new BadListArgs('A limit is a whole number of rows')
  return Math.min(limit, LIST_PLACE_PAGE_MAX)
}

export function readFindText(text: unknown): string {
  if (typeof text !== 'string') throw new BadListArgs('Find needs text to search for')
  const trimmed = text.trim()
  if (trimmed === '' || trimmed.length > FIND_TEXT_MAX) throw new BadListArgs(`Find takes 1 to ${FIND_TEXT_MAX} characters`)
  return trimmed
}
