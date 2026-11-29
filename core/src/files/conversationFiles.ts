/**
 * The conversation space (adr-0200): a file of a conversation, kept by hq in its conversation store and served by hq's
 * relay alone. Named by ids and one path inside an item's folder, never by a place:
 *
 *   conversation id / kind (`artefact`, `attachment`) / item id / path inside the item's folder
 *
 * A ticket in this space names one file (`path` given) or one item's folder (`path` absent), whose files a browser then
 * fetches under the ticket by their path (`/t/<ticket>/<path>`), so a page's relative files load (adr-0201).
 *
 * Kept apart from `FileRef` and `readFileRef`, which name what a site serves or hq's uploads: nothing that reads a
 * site's file name can be handed one of these.
 */

export const CONVERSATION_FILE_SPACE = 'conversation' as const

export const CONVERSATION_ITEM_KINDS = ['artefact', 'attachment'] as const
export type ConversationItemKind = (typeof CONVERSATION_ITEM_KINDS)[number]

/** The folder each kind's items are kept in, under a conversation's folder in hq's store. */
export const CONVERSATION_ITEM_FOLDERS: Readonly<Record<ConversationItemKind, string>> = {
  artefact: 'artefacts',
  attachment: 'attachments',
}

export type ConversationFileRef = {
  space: typeof CONVERSATION_FILE_SPACE
  conversation: string
  kind: ConversationItemKind
  item: string
  /** A path inside the item's folder; absent, the ticket names the whole folder. */
  path?: string
}

/** The most parts and characters a path inside an item's folder may have. */
export const CONVERSATION_ITEM_PATH_MAX_PARTS = 32
export const CONVERSATION_ITEM_PATH_MAX_LENGTH = 1024
const MAX_PART_LENGTH = 255

/**
 * An id hq's store builds a folder from: letters, digits, `-` and `_`, as a uuid or a cuid is, starting with a letter
 * or digit. Nothing that could be read as a path (`.`, `/`, `\`) gets through.
 */
export function isConversationStoreId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v)
}

export function isConversationItemKind(v: unknown): v is ConversationItemKind {
  return typeof v === 'string' && (CONVERSATION_ITEM_KINDS as readonly string[]).includes(v)
}

/**
 * A path inside an item's folder, as it was published: plain names joined by `/`, none empty, `.` or `..`, none with
 * a backslash, a control character or NUL. It is never joined into a path on disk; hq's store and hq's relay turn it
 * into a keyed name (sealedFiles), so this only keeps one file from having two spellings.
 */
export function isConversationItemPath(v: unknown): v is string {
  if (typeof v !== 'string' || v.length === 0 || v.length > CONVERSATION_ITEM_PATH_MAX_LENGTH) return false
  const parts = v.split('/')
  if (parts.length > CONVERSATION_ITEM_PATH_MAX_PARTS) return false
  return parts.every(p => p.length > 0 && p.length <= MAX_PART_LENGTH && p !== '.' && p !== '..'
    // eslint-disable-next-line no-control-regex
    && !/[\u0000-\u001f\u007f\\]/.test(p))
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The conversation file a value names, with only the fields this space has, or null when it is not one. */
export function readConversationFileRef(v: unknown): ConversationFileRef | null {
  if (!record(v) || v.space !== CONVERSATION_FILE_SPACE) return null
  if (!isConversationStoreId(v.conversation) || !isConversationItemKind(v.kind) || !isConversationStoreId(v.item)) return null
  const base = { space: CONVERSATION_FILE_SPACE, conversation: v.conversation, kind: v.kind, item: v.item }
  if (v.path === undefined || v.path === null) return base
  return isConversationItemPath(v.path) ? { ...base, path: v.path } : null
}

/**
 * The path a browser asked for under a folder ticket (what follows `/t/<ticket>/`), decoded once, part by part, or
 * null when it is not a path inside an item's folder. An encoded `/` (`%2F`) or `..` stays refused after decoding.
 */
export function conversationItemPathFromUrl(raw: string): string | null {
  if (raw.length === 0 || raw.length > CONVERSATION_ITEM_PATH_MAX_LENGTH * 3) return null
  const parts: string[] = []
  for (const part of raw.split('/')) {
    let decoded: string
    try {
      decoded = decodeURIComponent(part)
    } catch {
      return null
    }
    if (decoded.includes('/')) return null
    parts.push(decoded)
  }
  const path = parts.join('/')
  return isConversationItemPath(path) ? path : null
}

/** The name a person sees: the last part of its path, or the item's id for a folder. */
export function conversationFileName(ref: ConversationFileRef): string {
  return ref.path ? (ref.path.split('/').pop() as string) : ref.item
}
