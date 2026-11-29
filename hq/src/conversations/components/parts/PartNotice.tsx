import { useContext, useState, type ReactNode } from 'react'
import { Brain, Check } from 'lucide-react'
import { answerMemoryNote } from 'wasp/client/operations'
import type { MemoryNote, PlaceAnswerLineBody, PrivateAnswerLineBody } from '@agenthix/core'
import { Button } from '@agenthix/ui/primitives'
import { formatTime } from '@agenthix/ui/sessions'
import type { ConversationAgentView, ConversationMessageView } from '../../../shared/conversations/protocol'
import { actionErrorText } from '../../hooks/threadState'
import { ThreadNudgesContext, threadLine } from '../../hooks/useThreadNudges'
import { AgentFrame } from '../AgentFrame'
import { PartLine } from './ThreadInParts'
import { useParts } from './useConversationParts'
import { isPlaceAnswerLine, memoryNoteAnswered, privateAnswerWords } from './partsWords'

type Notice = Extract<ConversationMessageView, { kind: 'NOTICE' }>

/**
 * A memory note in the viewer's Only you block (spec section 9): the memory's own words with *Use it here* and *Not
 * now* while it is offered; once answered, what was chosen, and nothing more. A press that failed is a line in the
 * thread with Try again (handler 9); the note stays offered.
 */
export function MemoryNoteCard({ message, note, agent }: { message: Notice; note: MemoryNote; agent: ConversationAgentView | null }) {
  const parts = useParts()
  const nudges = useContext(ThreadNudgesContext)
  const [busy, setBusy] = useState(false)
  const answer = async (choice: 'use' | 'not_now') => {
    if (!parts) return
    const key = `memory-note:${message.id}`
    setBusy(true)
    try {
      await answerMemoryNote({ conversationId: parts.conversationId, messageId: message.id, answer: choice })
      nudges?.clear(key)
    } catch (err) {
      const title = choice === 'use' ? 'The note was not shared' : 'The note was not put away'
      nudges?.push({ key, text: threadLine(title, actionErrorText(err)), retry: () => void answer(choice) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <AgentFrame agent={agent} meta={formatTime(message.createdAt)}>
      {note.state === 'offered' ? (
        <div data-testid="memory-note" className="max-w-[720px] rounded-xl border border-border bg-card px-3 py-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-micro font-medium uppercase tracking-wide text-text-muted">
            <Brain size={12} aria-hidden className="shrink-0" />From your memory
          </p>
          <p className="text-reading text-text-primary">{note.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => void answer('use')}><Check size={14} aria-hidden />Use it here</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void answer('not_now')}>Not now</Button>
          </div>
        </div>
      ) : (
        <p data-testid="memory-note" className="max-w-[720px] text-small text-text-muted">{memoryNoteAnswered(note.state)}</p>
      )}
    </AgentFrame>
  )
}

/**
 * hq's line in place of an answer, for someone who cannot read where it was given (spec section 5, *Accepted
 * traces*). Someone who can read it there sees the answer in its block, so the line is not drawn for them: hq marks the
 * line with its project (`answeredInProject`) only for a viewer who can access it now, and the line is hidden while
 * the viewer reads that project's part. Nothing is read from its words. The private answer's line names the person it
 * was for from the id it carries.
 */
function AnswerLine({ message }: { message: Notice }) {
  const parts = useParts()
  const body = message.body as PrivateAnswerLineBody & PlaceAnswerLineBody
  const forId = body.answeredPrivatelyFor
  if (forId) {
    if (forId === parts?.myId) return null
    const name = parts ? parts.nameOf(forId) : null
    return <PartLine testId="answer-line">{name ? privateAnswerWords(body.text, name) : body.text}</PartLine>
  }
  const project = body.answeredInProject
  if (project && parts?.parts.some(p => p.kind === 'place' && p.place === `project:${project}`)) return null
  return <PartLine testId="answer-line">{body.text}</PartLine>
}

/** What a notice of the parts draws: a memory note, or a line in place of an answer. Null for any other notice. */
export function partNoticeOf(message: ConversationMessageView, agent: ConversationAgentView | null): ReactNode | null {
  if (message.kind !== 'NOTICE') return null
  const body = message.body as PrivateAnswerLineBody & PlaceAnswerLineBody & { memoryNote?: MemoryNote }
  if (body.memoryNote) return <MemoryNoteCard message={message} note={body.memoryNote} agent={agent} />
  // Drawn with the lock as a line about the parts; whether it is hidden is decided by its mark alone, above.
  if (body.answeredPrivatelyFor || body.answeredInProject || isPlaceAnswerLine(body.text)) return <AnswerLine message={message} />
  return null
}
