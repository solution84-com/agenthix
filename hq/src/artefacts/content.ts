/**
 * An artefact's published files in hq's conversation store (adr-0200, adr-0201). Each publish is written whole, new,
 * under a content id of its own (`conversations/<conversation>/artefacts/<content id>/`), and only then does the record
 * point at it; the store never overwrites a file, so a set once written never changes, and a folder ticket for it (whose
 * version is its item key's fingerprint) never serves a mixture of two publishes.
 */
import { createHash } from 'node:crypto'
import type { ArtefactFile } from '@agenthix/core'
import {
  readConversationFile, removeConversationItems, writeConversationFile, type ConversationItem,
} from '../storage/conversationStore'

export const contentItem = (conversationId: string, contentId: string): ConversationItem =>
  ({ conversationId, kind: 'artefact', itemId: contentId })

export const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export type ContentStore = {
  write(item: ConversationItem, path: string, bytes: Uint8Array): Promise<void>
  read(item: ConversationItem, path: string): Promise<Uint8Array | null>
  remove(item: ConversationItem): Promise<void>
}

export const conversationContentStore: ContentStore = {
  async write(item, path, bytes) {
    await writeConversationFile(item, path, bytes)
  },
  read: readConversationFile,
  async remove(item) {
    await removeConversationItems([item])
  },
}

/** Every published file's bytes, each checked against the hash the record keeps; null when any is missing or changed. */
export async function readPublished(
  store: ContentStore, conversationId: string, contentId: string, files: readonly ArtefactFile[],
): Promise<{ path: string; bytes: Uint8Array }[] | null> {
  const item = contentItem(conversationId, contentId)
  const out: { path: string; bytes: Uint8Array }[] = []
  for (const f of files) {
    const bytes = await store.read(item, f.path)
    if (!bytes || bytes.length !== f.size || sha256Hex(bytes) !== f.sha256) return null
    out.push({ path: f.path, bytes })
  }
  return out
}

/** The record's `files`, read defensively: only well-formed entries. */
export function filesOf(raw: unknown): ArtefactFile[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((f): f is ArtefactFile =>
    typeof f === 'object' && f !== null && typeof (f as ArtefactFile).path === 'string'
    && typeof (f as ArtefactFile).size === 'number' && typeof (f as ArtefactFile).sha256 === 'string')
}
