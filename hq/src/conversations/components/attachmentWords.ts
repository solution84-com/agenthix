/** How a photo or file of a conversation is named on screen: its size, and its kind with its size ("PDF · 2.1 MB"). */

export function sizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The kind a person reads, from the type read from its bytes. */
export function kindWords(kind: 'image' | 'file', type: string): string {
  if (kind === 'image') return 'Photo'
  if (type === 'application/pdf') return 'PDF'
  return 'Text'
}

export function kindAndSize(kind: 'image' | 'file', type: string, size: number): string {
  return `${kindWords(kind, type)} · ${sizeWords(size)}`
}

/** Under an attachment's menu: it has no Delete of its own. */
export const LIFETIME = 'Deleted with the conversation'

/** In place of one cleared under the organisation's retention setting (attachments spec section 8). */
export const REMOVED_BY_RETENTION = "Removed under the organisation's retention policy"
