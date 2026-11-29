import { useRef, useState } from 'react'
import { Eye, Files, Info, Share } from 'lucide-react'
import { getArtefactSharePreview, getConversationHeader, shareConversationArtefact, useQuery } from 'wasp/client/operations'
import { formatTime } from '@agenthix/ui/sessions'
import { Button, Modal } from '@agenthix/ui/primitives'
import { ReadFailure, isFinal } from '@agenthix/ui/attention'
import { isArtefactKind } from '@agenthix/core'
import { actionErrorText, clientIdFor } from '../../conversations/hooks/threadState'
import { fromName, shareWarning } from '../../conversations/components/parts/partsWords'
import { kindWords } from '../artefactWords'
import { copyLine, filesLine, notShownLine, previewMeta } from '../shareWords'
import { ArtefactKindIcon } from './ArtefactCard'

/**
 * Share's preview for an artefact (artefacts spec section 9; collaboration spec section 5, *Share*; mock-up 04, its
 * artefact state): the artefact as it will be copied, **every file in one line**, the files its page does not show,
 * who will see it that cannot now, and *Cancel* and *Share*. There is no *Edit first*: an artefact is shared whole.
 * A share that failed keeps the dialog open with the reason and posts nothing (handler 6, the refusal in place); one
 * refused because the artefact or who can see it changed reads the preview again, so what is shown is what is shared.
 */
export function ShareArtefactDialog({ conversationId, artefactId, onClose }: {
  conversationId: string
  artefactId: string
  onClose: () => void
}) {
  const { data: preview, error, refetch } = useQuery(getArtefactSharePreview, { conversationId, artefactId })
  const { data: header } = useQuery(getConversationHeader, { conversationId })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const attempt = useRef<{ text: string; id: string } | null>(null)
  const from = preview ? fromName(preview.from) : null
  const home = header?.home
  const into = !home ? 'this conversation' : home.kind === 'project' ? home.name : home.yours ? 'your space' : `${home.name}’s space`
  const agent = preview?.madeByAgentId ? header?.others.find(o => o.kind === 'agent' && o.id === preview.madeByAgentId)?.name ?? null : null

  const share = async () => {
    if (!preview) return
    attempt.current = clientIdFor(attempt.current, preview.previewKey)
    setBusy(true)
    setProblem(null)
    try {
      await shareConversationArtefact({ conversationId, artefactId, previewKey: preview.previewKey, clientMessageId: attempt.current.id })
      onClose()
    } catch (err) {
      setProblem(actionErrorText(err, 'HQ did not answer.'))
      if ((err as { statusCode?: number } | null)?.statusCode === 409) void refetch()
    } finally {
      setBusy(false)
    }
  }

  const files = preview ? filesLine(preview.files) : null
  const notShown = preview ? notShownLine(preview.notShown) : null
  const kind = preview && isArtefactKind(preview.kind) ? preview.kind : 'other'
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
        <Button onClick={() => void share()} disabled={busy}><Share size={14} aria-hidden />Share</Button>
      </div>
    </>
  )

  return (
    <Modal open onClose={onClose} title={from ? `Share from ${from} to ${into}` : 'Share'} maxWidth="max-w-md" fullScreenBelow="sm" bounded footer={footer}>
      {!preview ? (
        error
          ? isFinal(error) ? <ReadFailure what="The preview" final={actionErrorText(error)} /> : <ReadFailure what="The preview" retry={() => void refetch()} />
          : <p className="text-small text-text-muted">Loading…</p>
      ) : (
        <div data-testid="artefact-share-preview">
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-secondary">
              <ArtefactKindIcon kind={kind} size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-body font-medium text-text-primary">{preview.title}</p>
              <p className="text-small text-text-muted">{previewMeta(kindWords(kind), preview.updatedAt ? formatTime(preview.updatedAt) : null, agent, from!)}</p>
            </div>
          </div>
          <p className="mt-3 flex items-start gap-2 text-small text-text-secondary" data-testid="artefact-share-files">
            <Files size={15} aria-hidden className="mt-[3px] shrink-0 text-text-muted" />
            <span className="min-w-0 break-words"><span className="font-medium text-text-primary">{files!.lead}</span> {files!.names}</span>
          </p>
          {notShown && (
            <p className="mt-2 flex items-start gap-2 text-small text-text-primary" data-testid="artefact-share-not-shown">
              <Info size={15} aria-hidden className="mt-[3px] shrink-0 text-warning" />
              <span className="min-w-0 break-words">{notShown}</span>
            </p>
          )}
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
            <Eye size={15} aria-hidden className="mt-[3px] shrink-0 text-warning" />
            <p className="text-small text-text-primary">{shareWarning(preview.from, preview.cannotAccess.map(p => p.name))}</p>
          </div>
          <p className="mt-3 text-small text-text-muted">{copyLine(into, from!)}</p>
        </div>
      )}
    </Modal>
  )
}
