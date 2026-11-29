import { useContext, useEffect, useState, type ReactNode } from 'react'
import { FileText, Image as ImageIcon, X } from 'lucide-react'
import { getConversationAttachments, useQuery } from 'wasp/client/operations'
import type { AttachmentView } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { FOCUS_RING, FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { ConversationFilesContext } from './conversationFiles'
import { useAttachmentTools } from './attachmentToolsContext'
import { AttachmentMenu, copyLabel } from './AttachmentMenu'
import { REMOVED_BY_RETENTION, kindAndSize } from './attachmentWords'

type Person = { id: string; name: string }

const clock = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** "added by Mia · 24 Nov, 10:52": who added it, and when; a person since erased reads as a former member. */
export function addedWords(view: Pick<AttachmentView, 'addedBy' | 'addedAt'>, people: readonly Person[], me: string | null): string {
  const who = view.addedBy === null ? 'a former member' : view.addedBy === me ? 'you' : people.find(p => p.id === view.addedBy)?.name ?? 'a former member'
  return `added by ${who} · ${clock(view.addedAt)}`
}

/** The photos and files the list shows: those on a sent message, newest first. */
export function sentNewestFirst(views: readonly AttachmentView[] | undefined): AttachmentView[] {
  return (views ?? []).filter(v => v.messageId !== null).sort((a, b) => b.addedAt.localeCompare(a.addedAt))
}

/** The conversation's photos and files: how many, for the ⋯ menu's item. */
export function usePhotosAndFiles(conversationId: string) {
  const query = useQuery(getConversationAttachments, { conversationId })
  return { query, rows: sentNewestFirst(query.data as AttachmentView[] | undefined) }
}

/**
 * Photos and files (attachments spec, *Screens*; drawn after the conversation's artefacts list, the reference drawing
 * only its menu item): every photo and file added to the conversation's sent messages that the person may see, newest
 * first, each with what it is, who added it and when, opening in the file viewer, with ⋯ (Open, Copy to…, Download).
 * Over the thread under its header on a wide screen; a sheet from the foot of the screen on a phone. A read that did
 * not come back says so in place of the list, with Try again; one cleared under the retention setting says so and does
 * not open.
 */
export function PhotosAndFilesPanel({ conversationId, people, me, onClose }: {
  conversationId: string
  people: readonly Person[]
  me: string | null
  onClose: () => void
}) {
  const { query, rows } = usePhotosAndFiles(conversationId)
  const files = useContext(ConversationFilesContext)
  const tools = useAttachmentTools()
  const read = useBackgroundRead(query, { what: 'The photos and files' })
  // Opened, it reads again: a message sent since the count was read may have added one.
  const { refetch } = query
  useEffect(() => { void refetch() }, [refetch])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  let body: ReactNode
  if (read.failedWithoutData) body = read.nudge
  else if (!query.data) body = <p className="px-2 py-3 text-small text-text-muted">Loading…</p>
  else if (rows.length === 0) body = <p className="px-2 py-3 text-small text-text-muted">No photos or files yet. Add one with ＋ in the message box.</p>
  else {
    body = (
      <>
        {read.nudge && <div className="px-2 pb-1">{read.nudge}</div>}
        <ul aria-label="Photos and files" className="max-h-[60vh] space-y-0.5 overflow-y-auto">
          {rows.map(v => {
            const open = !v.removed && files?.onOpenAttachment ? () => { onClose(); files.onOpenAttachment!({ id: v.id, name: v.name }) } : undefined
            const Icon = v.kind === 'image' ? ImageIcon : FileText
            return (
              <li key={v.id} className="flex items-center gap-1 rounded-lg">
                <button type="button" onClick={open} disabled={!open} aria-label={`Open ${v.name}`}
                  className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left max-sm:py-2.5 ${open ? ROW_ITEM : ''} ${FOCUS_RING_INSET}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-secondary ${v.removed ? 'border border-dashed border-border-strong' : 'bg-surface-2'}`}>
                    <Icon size={16} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-small font-medium ${v.removed ? 'text-text-secondary' : 'text-text-primary'}`}>{v.name}</span>
                    <span className="block truncate text-micro text-text-muted">
                      {v.removed ? REMOVED_BY_RETENTION : `${kindAndSize(v.kind, v.type, v.size)} · ${addedWords(v, people, me)}`}
                    </span>
                  </span>
                </button>
                {tools && !v.removed && <AttachmentMenu attachment={v} tools={tools} onOpen={open} failures="dialog" />}
              </li>
            )
          })}
        </ul>
      </>
    )
  }

  const foot = tools && tools.places.length > 0
    ? `They go with the conversation. ${copyLabel(tools.places).label} makes a lasting copy in Files.`
    : 'They go with the conversation.'
  return (
    <>
      <div className="fixed inset-0 z-30 bg-scrim sm:hidden" onClick={onClose} />
      <section role="dialog" aria-label="Photos and files in this conversation" data-testid="photos-and-files"
        className="z-40 border border-border bg-popover shadow-pop max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-xl max-sm:p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:absolute sm:right-3 sm:top-[60px] sm:w-[372px] sm:max-w-[calc(100%-1.5rem)] sm:rounded-xl sm:p-3">
        <span aria-hidden className="mx-auto mb-1 mt-0.5 block h-1 w-9 rounded-full bg-border sm:hidden" />
        <div className="flex items-center gap-2 px-2 pb-2">
          <h2 className="min-w-0 flex-1 text-small font-medium text-text-primary">Photos and files in this conversation</h2>
          <span className="shrink-0 text-micro text-text-muted">Newest first</span>
          <button type="button" aria-label="Close" title="Close" onClick={onClose}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING} max-sm:h-10 max-sm:w-10`}>
            <X size={16} aria-hidden />
          </button>
        </div>
        {body}
        <p className="px-2 pt-2 text-micro text-text-muted">{foot}</p>
      </section>
    </>
  )
}

/**
 * The ⋯ menu's "Photos and files · n" and the list it opens, for a conversation.
 */
export function usePhotosAndFilesEntry(conversationId: string, people: readonly Person[] | undefined, me: string | null) {
  const { rows } = usePhotosAndFiles(conversationId)
  const [open, setOpen] = useState(false)
  return {
    item: { count: rows.length, onOpen: () => setOpen(true) },
    panel: open ? <PhotosAndFilesPanel conversationId={conversationId} people={people ?? []} me={me} onClose={() => setOpen(false)} /> : null,
  }
}
