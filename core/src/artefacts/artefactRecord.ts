/**
 * An artefact (adr-0201, artefacts spec section 3): what an agent makes to show people in a conversation, a record hq
 * owns and the files last published for it, kept in hq's conversation store. What hq, the site and the screens agree
 * on about one: its id, its kind and how a person sees it listed.
 *
 * - **The id** is the time it was made, then a random part (`20261123T101500123Z-9c8d7e6f`): it sorts by creation, is
 *   never reused, and is an id the conversation store accepts (`isConversationStoreId`).
 * - **Its published files** are kept under a content id of their own, `<artefact id>_<random>`, one per publish
 *   (`artefactContentId`). Each publish writes the whole set new under a fresh content id and the record is then
 *   pointed at it in one write, so a failed publish leaves the last one untouched and a viewer never sees a mixture.
 */
import type { FileKind } from '../files/kind.js'

const ARTEFACT_ID = /^\d{8}T\d{9}Z-[0-9a-f]{8}$/
const CONTENT_ID = /^(\d{8}T\d{9}Z-[0-9a-f]{8})_[0-9a-f]{8}$/

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** A new artefact's id, from the time it is made and eight random hex digits. */
export function makeArtefactId(at: Date, randomHex: string): string {
  if (!/^[0-9a-f]{8}$/.test(randomHex)) throw new Error('An artefact id needs eight random hex digits')
  const stamp = `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1, 2)}${pad(at.getUTCDate(), 2)}T` +
    `${pad(at.getUTCHours(), 2)}${pad(at.getUTCMinutes(), 2)}${pad(at.getUTCSeconds(), 2)}${pad(at.getUTCMilliseconds(), 3)}Z`
  return `${stamp}-${randomHex}`
}

export function isArtefactId(v: unknown): v is string {
  return typeof v === 'string' && ARTEFACT_ID.test(v)
}

/** One publish's content id: the artefact's id and eight random hex digits. */
export function artefactContentId(artefactId: string, randomHex: string): string {
  if (!isArtefactId(artefactId) || !/^[0-9a-f]{8}$/.test(randomHex)) throw new Error('Not an artefact and a random part')
  return `${artefactId}_${randomHex}`
}

/** The artefact a content id belongs to, or null when it is not one. */
export function artefactOfContentId(v: unknown): string | null {
  if (typeof v !== 'string') return null
  return CONTENT_ID.exec(v)?.[1] ?? null
}

/** The kinds a card names (section 2), decided from the entry file's kind; the agent never chooses it. */
export const ARTEFACT_KINDS = ['page', 'diagram', 'document', 'code', 'data', 'image', 'pdf', 'other'] as const
export type ArtefactKind = (typeof ARTEFACT_KINDS)[number]

export const ARTEFACT_KIND_WORDS: Readonly<Record<ArtefactKind, string>> = {
  page: 'Page', diagram: 'Diagram', document: 'Document', code: 'Code', data: 'Data', image: 'Image', pdf: 'PDF',
  other: 'Other',
}

const FROM_FILE_KIND: Readonly<Record<FileKind, ArtefactKind>> = {
  page: 'page', diagram: 'diagram', markdown: 'document', code: 'code', json: 'data', csv: 'data', image: 'image',
  pdf: 'pdf', text: 'other', none: 'other',
}

export function artefactKindOf(entryKind: FileKind): ArtefactKind {
  return FROM_FILE_KIND[entryKind]
}

export function isArtefactKind(v: unknown): v is ArtefactKind {
  return typeof v === 'string' && (ARTEFACT_KINDS as readonly string[]).includes(v)
}

/** The longest title an artefact may have. */
export const ARTEFACT_TITLE_MAX = 200

/** How long a deleted artefact stays in Recently deleted, with Restore, before hq's daily job removes it. */
export const ARTEFACT_RECENTLY_DELETED_DAYS = 30

/** A published file, as the record keeps it: its path inside the artefact, its size and its SHA-256 in hex. */
export type ArtefactFile = { path: string; size: number; sha256: string }

export const isSha256Hex = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
