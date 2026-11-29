import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { openConversationAttachment } from 'wasp/client/operations'
import { attachmentRefsOf, sharedFilesOf, type FileOpenAnswer } from '@agenthix/core'
import { ReadNudgesHeld, retryRead } from '@agenthix/ui/attention'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { ConversationFilesContext } from './conversationFiles'
import { useAttachmentTools, type AttachmentTools } from './attachmentToolsContext'
import { AttachmentMenu } from './AttachmentMenu'
import { kindAndSize } from './attachmentWords'

/** Under a person's message whose pictures the model could not see: which model, and that the agent had the files. */
export function unseenWords(model: string, agentName: string, pictures: number): string {
  return `${model} couldn't see the ${pictures === 1 ? 'image' : 'images'}. ${agentName} got the ${pictures === 1 ? 'file' : 'files'}, not what is in ${pictures === 1 ? 'it' : 'them'}.`
}

export const CANT_BE_REACHED = "Can't be reached right now"
export const NOT_THERE = 'Not in the conversation any more'

/** One of the message's photos and files, by id, with what its body recorded of it when it was sent. */
export type InMessage = { id: string; name: string; kind: 'image' | 'file'; type: string; size: number }

/** A message body's photos and files, in order; none for a body without ids, or one whose two lists disagree. */
export function inMessageOf(body: { attachments?: unknown; shared?: unknown }): InMessage[] {
  const refs = attachmentRefsOf(body.attachments)
  if (refs.length === 0) return []
  const shapes = Array.isArray(body.shared) ? sharedFilesOf(body.shared) : []
  if (shapes.length !== refs.length) return []
  return refs.map((r, i) => ({ id: r.id, name: shapes[i]!.name, kind: shapes[i]!.kind, type: shapes[i]!.mime, size: shapes[i]!.size }))
}

type Shown = { at: 'loading' } | { at: 'ready'; src: string } | { at: 'unreachable' } | { at: 'gone' } | { at: 'failed' }

/**
 * A picture's thumbnail, on a preview link signed for this reader. A read that throws is tried again quietly (the
 * retry policy), then says it can't be reached, with Try again, held back while the frame says HQ is not answering.
 * HQ's relay not answering is said at once, with Try again (HQ already waited); not there is final.
 */
export function Thumbnail({ conversationId, attachment, onOpen, tools }: {
  conversationId: string
  attachment: InMessage
  onOpen?: () => void
  tools: AttachmentTools | null
}) {
  const [shown, setShown] = useState<Shown>({ at: 'loading' })
  const held = useContext(ReadNudgesHeld)
  const live = useRef(true)
  // Set again on every mount: React's development mode mounts twice, and a flag left false would drop every answer.
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  const load = useCallback(() => {
    setShown({ at: 'loading' })
    retryRead(() => openConversationAttachment({ conversationId, attachmentId: attachment.id }) as Promise<FileOpenAnswer>)
      .then(a => {
        if (!live.current) return
        if (a.state === 'ready') setShown({ at: 'ready', src: a.previewLink })
        else if (a.state === 'not-found') setShown({ at: 'gone' })
        else setShown({ at: 'unreachable' })
      })
      .catch(() => { if (live.current) setShown({ at: 'failed' }) })
  }, [conversationId, attachment.id])
  useEffect(load, [load])

  if (shown.at !== 'loading' && shown.at !== 'ready') {
    const retry = shown.at !== 'gone'
    const words = shown.at === 'gone' ? NOT_THERE : CANT_BE_REACHED
    return (
      <span role="status" data-testid="attachment-unreachable"
        className="flex w-64 max-w-full items-center gap-3 rounded-xl border border-border bg-card py-2 pl-3 pr-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small font-medium text-text-primary">{attachment.name}</span>
          {!(shown.at === 'failed' && held) && <span className="block text-micro text-text-muted">{words}</span>}
        </span>
        {retry && !(shown.at === 'failed' && held) && (
          <button type="button" onClick={load} className={`shrink-0 rounded text-small text-link hover:underline ${FOCUS_RING}`}>Try again</button>
        )}
      </span>
    )
  }
  return (
    <span className="group relative block">
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={`Open ${attachment.name}`}
        className={`block overflow-hidden rounded-xl border border-border-subtle bg-surface-2 ${FOCUS_RING}`}>
        {shown.at === 'ready'
          ? <img src={shown.src} alt={attachment.name} className="max-h-40 max-w-60 object-cover" onError={() => setShown({ at: 'unreachable' })} />
          : <span className="block h-40 w-28 animate-pulse" aria-label={`Loading ${attachment.name}`} />}
      </button>
      {tools && (
        <span className="absolute right-1 top-1 rounded-lg bg-popover shadow-pop opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 max-lg:opacity-100">
          <AttachmentMenu attachment={attachment} tools={tools} onOpen={onOpen} failures="thread" size="sm" />
        </span>
      )}
    </span>
  )
}

/** Any other file: a card with its kind and size, opening in its view; ⋯ beside it in a conversation. */
function FileCard({ attachment, onOpen, tools }: { attachment: InMessage; onOpen?: () => void; tools: AttachmentTools | null }) {
  return (
    <span className="flex w-64 max-w-full items-center gap-1 rounded-xl border border-border bg-card py-1.5 pl-1.5 pr-1.5">
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={`Open ${attachment.name}`}
        className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-0.5 text-left not-disabled:hover:bg-card-hover ${FOCUS_RING}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-secondary">
          <FileText size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-small font-medium text-text-primary">{attachment.name}</span>
          <span className="block text-micro text-text-muted">{kindAndSize(attachment.kind, attachment.type, attachment.size)}</span>
        </span>
      </button>
      {tools && <AttachmentMenu attachment={attachment} tools={tools} onOpen={onOpen} failures="thread" />}
    </span>
  )
}

/**
 * The photos and files a person added to their message (adr-0203), each the conversation's attachment, by id, on the
 * person's side above their words: the photos as thumbnails, then any other file as a card with its kind and size,
 * each opening in the file viewer, each with ⋯ (Open, Copy to…, Download). Outside a conversation, their names.
 */
export function SharedInMessage({ body }: { body: { attachments?: unknown; shared?: unknown } }) {
  const files = useContext(ConversationFilesContext)
  const tools = useAttachmentTools()
  const attachments = inMessageOf(body)
  if (attachments.length === 0) return null
  const conversationId = files?.conversationId
  const photos = attachments.filter(a => a.kind === 'image')
  const others = attachments.filter(a => a.kind !== 'image')
  const opener = (a: InMessage) => (files?.onOpenAttachment ? () => files.onOpenAttachment!({ id: a.id, name: a.name }) : undefined)
  if (!conversationId) {
    return (
      <ul aria-label="Added to the message" data-testid="shared-in-message" className="mb-1.5 flex flex-wrap justify-end gap-1.5">
        {attachments.map(a => <li key={a.id} className="text-small text-text-secondary">{a.name}</li>)}
      </ul>
    )
  }
  return (
    <ul aria-label="Added to the message" data-testid="shared-in-message" className="mb-1.5 flex max-w-full flex-wrap justify-end gap-1.5">
      {photos.map(a => (
        <li key={a.id} className="max-w-full"><Thumbnail conversationId={conversationId} attachment={a} onOpen={opener(a)} tools={tools} /></li>
      ))}
      {photos.length > 0 && others.length > 0 && <li aria-hidden className="basis-full" />}
      {others.map(a => (
        <li key={a.id} className="max-w-full"><FileCard attachment={a} onOpen={opener(a)} tools={tools} /></li>
      ))}
    </ul>
  )
}
