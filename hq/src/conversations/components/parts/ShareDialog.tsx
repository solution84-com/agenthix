import { useRef, useState } from 'react'
import { Eye, Info, Share } from 'lucide-react'
import { getConversationHeader, getSharePreview, shareConversationMessage, useQuery } from 'wasp/client/operations'
import { Button, Modal, Textarea } from '@agenthix/ui/primitives'
import { ReadFailure, isFinal } from '@agenthix/ui/attention'
import { actionErrorText, clientIdFor } from '../../hooks/threadState'
import { MarkdownMessage } from '../../../shared/components/MarkdownMessage'
import { fromName, shareWarning } from './partsWords'

/** Who wrote the message being shared and when, as the thread already shows it. */
export type ShareSource = { who: string; at: string }

/**
 * Share's preview (spec section 5, *Share*): the words exactly as they will be posted, who will see them that cannot
 * now, and *Cancel*, *Edit first* and *Share*. An artefact has its own preview (artefacts/components/ShareArtefactDialog.tsx).
 * A share that failed keeps the dialog open with the reason and posts nothing; one refused because who can see it
 * changed reads the preview again, so what is shown is what will be shared.
 */
export function ShareDialog({ conversationId, messageId, source, onClose }: {
  conversationId: string
  messageId: string
  source: ShareSource
  onClose: () => void
}) {
  const { data: preview, error, refetch } = useQuery(getSharePreview, { conversationId, messageId })
  const { data: header } = useQuery(getConversationHeader, { conversationId })
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const attempt = useRef<{ text: string; id: string } | null>(null)
  const from = preview ? fromName(preview.from) : null
  const home = header?.home
  const into = !home ? 'this conversation' : home.kind === 'project' ? home.name : home.yours ? 'your space' : `${home.name}’s space`
  // A block of the home's own place shares into the same conversation for everyone: naming the home twice would say
  // nothing, so the source is named as its part and the destination as everyone in it.
  const sameAsHome = from !== null && preview?.from.kind === 'project' && home?.kind === 'project' && from === into
  const title = !from ? 'Share' : sameAsHome ? `Share from ${from} only to everyone` : `Share from ${from} to ${into}`
  const goesInto = sameAsHome ? 'the main conversation, for everyone in it,' : `${into},`

  const share = async () => {
    if (!preview) return
    const text = editing ?? preview.text
    attempt.current = clientIdFor(attempt.current, `${preview.previewKey}\n${text}`)
    setBusy(true)
    setProblem(null)
    try {
      await shareConversationMessage({
        conversationId, messageId, previewKey: preview.previewKey, clientMessageId: attempt.current.id,
        ...(editing !== null ? { text: editing } : {}),
      })
      onClose()
    } catch (err) {
      setProblem(actionErrorText(err, 'HQ did not answer.'))
      // Who can see it changed: the preview is read again, so the next Share is of what is shown.
      if ((err as { statusCode?: number } | null)?.statusCode === 409) void refetch()
    } finally {
      setBusy(false)
    }
  }

  const footer = preview && (
    <>
    {problem && (
      <p data-testid="share-problem" className="mb-3 flex items-start gap-1.5 text-small text-text-primary">
        <Info size={14} aria-hidden className="mt-[3px] shrink-0 text-text-muted" />
        <span>Nothing was shared: {problem}</span>
      </p>
    )}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
      {editing === null && <Button variant="secondary" onClick={() => setEditing(preview.text)} disabled={busy}>Edit first</Button>}
      <Button onClick={() => void share()} disabled={busy || (editing !== null && !editing.trim())}>
        <Share size={14} aria-hidden />Share
      </Button>
    </div>
    </>
  )

  return (
    <Modal open onClose={onClose} title={title} maxWidth="max-w-md" fullScreenBelow="sm" bounded footer={footer}>
      {!preview ? (
        error
          ? isFinal(error) ? <ReadFailure what="The preview" final={actionErrorText(error)} /> : <ReadFailure what="The preview" retry={() => void refetch()} />
          : <p className="text-small text-text-muted">Loading…</p>
      ) : (
        <div data-testid="share-preview">
          {editing === null ? (
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="mb-1 text-micro text-text-muted">{[source.who ? `${source.who} in ${from}` : `In ${from}`, source.at].filter(Boolean).join(' · ')}</p>
              <MarkdownMessage content={preview.text} className="break-words text-reading text-text-primary" />
            </div>
          ) : (
            <Textarea aria-label="What to share" autoFocus rows={5} value={editing} onChange={(e) => setEditing(e.target.value)} />
          )}
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
            <Eye size={15} aria-hidden className="mt-[3px] shrink-0 text-warning" />
            <p className="text-small text-text-primary">{shareWarning(preview.from, preview.cannotAccess.map(p => p.name))}</p>
          </div>
          <p className="mt-3 text-small text-text-muted">
            {editing === null ? 'Edit first to share fewer words. ' : ''}A copy goes into {goesInto} marked “from {from}”.
            {preview.filesLeftOut > 0 && ` ${preview.filesLeftOut === 1 ? 'Its picture or file stays' : `Its ${preview.filesLeftOut} pictures and files stay`} where it is.`}
          </p>
        </div>
      )}
    </Modal>
  )
}
