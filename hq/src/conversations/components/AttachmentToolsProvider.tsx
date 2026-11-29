import { useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from 'wasp/client/auth'
import { getAttachmentLink, getCopyPlaces, useQuery } from 'wasp/client/operations'
import { useAttention } from '@agenthix/ui/primitives'
import { actionErrorText } from '../hooks/threadState'
import { ThreadNudgesContext, threadLine } from '../hooks/useThreadNudges'
import { AttachmentToolsContext, type AttachmentTools, type ShownAttachment } from './attachmentToolsContext'
import { CopyAttachmentDialog } from './CopyAttachmentDialog'

/** Hands a link to the browser to save, as every download is: the browser shows it (handler 16). */
function saveFrom(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  a.download = ''
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function AttachmentToolsProvider({ conversationId, children }: {
  conversationId: string
  /** No longer read: the server says where to copy. Kept so callers need not change. */
  openedById?: string | undefined
  children: ReactNode
}) {
  // The places to offer are the server's to say (conversations/copyPlaces.ts): only where this person may work.
  const { data: placesRead } = useQuery(getCopyPlaces, { conversationId })
  const places = useMemo(() => placesRead?.places ?? [], [placesRead])
  const nudges = useContext(ThreadNudgesContext)
  const attention = useAttention()
  const [copying, setCopying] = useState<ShownAttachment | null>(null)

  const download = useCallback((attachment: ShownAttachment, failures: 'thread' | 'dialog') => {
    const key = `attachment-download-${attachment.id}`
    const title = `${attachment.name} was not downloaded`
    const run = () => {
      nudges?.clear(key)
      getAttachmentLink({ conversationId, attachmentId: attachment.id, download: true })
        .then(link => saveFrom(link.url))
        .catch((err: unknown) => {
          const why = actionErrorText(err, "HQ didn't answer.")
          // In the thread a failed press is a line after its last message (handler 9); in the list, the dialog (1).
          if (failures === 'thread' && nudges) nudges.push({ key, text: threadLine(title, why), retry: run })
          else attention.show({ title, text: why, retry: run })
        })
    }
    run()
  }, [conversationId, nudges, attention])

  const tools = useMemo<AttachmentTools>(() => ({
    conversationId, places,
    copy: setCopying,
    download,
  }), [conversationId, places, download])

  return (
    <AttachmentToolsContext.Provider value={tools}>
      {children}
      {copying && places.length > 0 && (
        <CopyAttachmentDialog conversationId={conversationId} attachment={copying} places={places} onClose={() => setCopying(null)} />
      )}
      {attention.dialog}
    </AttachmentToolsContext.Provider>
  )
}
