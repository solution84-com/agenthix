import { useCallback, useEffect, useRef, useState } from 'react'
import {
  SHARED_FILE_MAX_BYTES, SHARED_FILES_PER_MESSAGE, SHARED_IMAGE_MIMES, SHARED_KINDS_WORDS, SHARED_PICKER_ACCEPT,
  type AttachmentView, type SharedFileKind,
} from '@agenthix/core'
import { actionErrorText } from './threadState'

/** One photo or file in the message box's tray: what was picked, and once kept, the attachment HQ kept it as. */
export type TrayItem = {
  id: string
  file: File
  kind: SharedFileKind
  /** A picture's preview in this browser, until it is sent or removed. */
  preview: string | null
  state: 'waiting' | 'keeping' | 'kept' | 'failed'
  /** While it is uploaded, the share sent so far, 0 to 1. */
  progress?: number
  kept?: AttachmentView
  error?: string
}

const IMAGES: readonly string[] = SHARED_IMAGE_MIMES
const EXTS = SHARED_PICKER_ACCEPT.split(',').filter(a => a.startsWith('.'))

/** Whether the browser's guess at a file is one HQ may keep; HQ checks the bytes again either way. */
export function mayBeShared(file: Pick<File, 'name' | 'type'>): SharedFileKind | null {
  if (IMAGES.includes(file.type)) return 'image'
  if (file.type === 'application/pdf' || file.type.startsWith('text/')) return 'file'
  const name = file.name.toLowerCase()
  return EXTS.some(e => name.endsWith(e)) || name.endsWith('.pdf') ? 'file' : null
}

const MAX_MB = SHARED_FILE_MAX_BYTES / (1024 * 1024)
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`

/** Why one picked can't go in the tray, naming the file: one line under it, with Allowed kinds beside (handler 12). */
export function refusedWords(file: Pick<File, 'name' | 'size'>, kind: SharedFileKind | null): string {
  const name = file.name || 'That file'
  if (!kind) return `${name} can't be added: it isn't a photo, a PDF or a text file.`
  if (file.size === 0) return `${name} is empty.`
  return `${name} is ${megabytes(file.size)}; files can be up to ${MAX_MB} MB.`
}
/** What Allowed kinds says. */
export const ALLOWED_KINDS = `${SHARED_KINDS_WORDS}, ${SHARED_FILES_PER_MESSAGE} to a message.`
export const TOO_MANY = `A message carries at most ${SHARED_FILES_PER_MESSAGE} photos or files.`

/** Streams one file into the conversation as an attachment (`shared/files/streamUpload.ts`). */
export type ShareOne = (conversationId: string, file: File, opts: { onProgress?: (share: number) => void }) => Promise<AttachmentView>

let next = 0

/**
 * The photos and files added to the message box before it is sent: picked, pasted or dropped, checked here for kind and
 * size, shown in the tray, uploaded to HQ as the conversation's attachments when Send is pressed (each once, so a retry
 * uploads none again), and
 * cleared once the message is sent. A refusal is said once, under the tray, until the next change.
 */
export function useSharedFiles(conversationId: string, share: ShareOne) {
  const [items, setItems] = useState<TrayItem[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const latest = useRef(items)
  latest.current = items

  // A preview is the browser's to let go once nothing shows it.
  useEffect(() => () => { for (const i of latest.current) if (i.preview) URL.revokeObjectURL(i.preview) }, [])

  const add = useCallback((files: File[]) => {
    const refused: string[] = []
    const added: TrayItem[] = []
    for (const file of files) {
      const kind = mayBeShared(file)
      if (!kind || file.size > SHARED_FILE_MAX_BYTES || file.size === 0) { refused.push(refusedWords(file, kind)); continue }
      added.push({ id: `shared-${next++}`, file, kind, preview: kind === 'image' ? URL.createObjectURL(file) : null, state: 'waiting' })
    }
    const room = SHARED_FILES_PER_MESSAGE - latest.current.length
    if (added.length > room) {
      for (const dropped of added.splice(Math.max(0, room))) if (dropped.preview) URL.revokeObjectURL(dropped.preview)
      refused.push(TOO_MANY)
    }
    setNotice(refused.length > 0 ? refused.join(' ') : null)
    if (added.length > 0) setItems(now => [...now, ...added])
  }, [])

  const remove = useCallback((id: string) => {
    setNotice(null)
    setItems(now => {
      const gone = now.find(i => i.id === id)
      if (gone?.preview) URL.revokeObjectURL(gone.preview)
      return now.filter(i => i.id !== id)
    })
  }, [])

  const update = (id: string, patch: Partial<TrayItem>) => setItems(now => now.map(i => (i.id === id ? { ...i, ...patch } : i)))

  /** Keeps each file not yet kept, in order; every one kept, or null when one could not be (it says why). */
  const keepAll = useCallback(async (): Promise<AttachmentView[] | null> => {
    const kept: AttachmentView[] = []
    for (const item of latest.current) {
      if (item.kept) { kept.push(item.kept); continue }
      update(item.id, { state: 'keeping', error: undefined, progress: 0 })
      try {
        const file = await share(conversationId, item.file, { onProgress: progress => update(item.id, { progress }) })
        update(item.id, { state: 'kept', kept: file, progress: undefined })
        kept.push(file)
      } catch (err) {
        update(item.id, { state: 'failed', progress: undefined, error: `${item.file.name || 'A file'} wasn't added: ${actionErrorText(err, "HQ didn't answer.")}` })
        return null
      }
    }
    return kept
  }, [conversationId, share])

  const clear = useCallback(() => {
    for (const i of latest.current) if (i.preview) URL.revokeObjectURL(i.preview)
    setItems([])
    setNotice(null)
  }, [])

  return {
    items, notice, add, remove, keepAll, clear,
    keeping: items.some(i => i.state === 'keeping'),
    hasImage: items.some(i => i.kind === 'image'),
  }
}

export type SharedFiles = ReturnType<typeof useSharedFiles>
