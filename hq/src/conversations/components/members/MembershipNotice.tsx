import type { ReactNode } from 'react'
import { EyeOff } from 'lucide-react'
import type { MembershipLine } from '@agenthix/core'
import { formatTime } from '@agenthix/ui/sessions'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'
import type { WorkContext } from '../WorkContext'
import { personNamed } from '../runActWords'
import { useConversationNames } from '../../hooks/useConversationNames'
import { useParts } from '../parts/useConversationParts'
import { membershipOf, membershipWords, newcomerOf } from './membershipLineWords'

/**
 * A membership line (collaboration members spec): "You added Leo · 10:52", "Leo was removed by Sam · 11:20. Their work
 * in this conversation stopped." Its people named from their ids as everywhere else; until those reads are back, or
 * for an agent the screen cannot name, hq's own words.
 */
function MembershipLineView({ line, text, work }: { line: MembershipLine; text: string; work?: WorkContext }) {
  const names = useConversationNames(work?.conversationId, work?.people)
  const parts = useParts()
  const words = names
    ? membershipWords(line, (id) => personNamed(id, work?.myId, names) ?? text, (id) => parts?.agentName(id) ?? null)
    : null
  return (
    <p className="text-center text-micro text-text-muted" data-testid="membership-line" data-change={line.change}>
      {words ? <>{words.main} · {formatTime(line.at)}{words.tail ? `. ${words.tail}` : ''}</> : <>{text.replace(/\.$/, '')} · {formatTime(line.at)}</>}
    </p>
  )
}

/** The newcomer's line, where the earlier messages they cannot read were: hq's own sentence. */
function NewcomerLineView({ text }: { text: string }) {
  return (
    <div data-testid="newcomer-line" className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-2 text-small text-text-muted">
      <EyeOff size={14} aria-hidden className="shrink-0" />
      <span>{text.replace(/\.$/, '')}</span>
    </div>
  )
}

/** What a membership notice draws; null for any other notice. */
export function membershipNoticeOf(message: ConversationMessageView, work?: WorkContext): ReactNode | null {
  if (message.kind !== 'NOTICE') return null
  const line = membershipOf(message.body)
  if (line) return <MembershipLineView line={line} text={message.body.text} work={work} />
  return newcomerOf(message.body) ? <NewcomerLineView text={message.body.text} /> : null
}
