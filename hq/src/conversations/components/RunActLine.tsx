import type { RunAct } from '@agenthix/core'
import { formatTime } from '@agenthix/ui/sessions'
import type { WorkContext } from './WorkContext'
import { personNamed, runActWords } from './runActWords'
import { useConversationNames } from '../hooks/useConversationNames'

/**
 * A stop, approval or denial of someone else's run, recorded in the conversation (collaboration, someone else's run):
 * one quiet line naming who did it, and when. The stored line holds no name, so until the reads that name people are
 * back it shows hq's own words.
 */
export function RunActLine({ act, text, work }: { act: RunAct; text: string; work?: WorkContext }) {
  const names = useConversationNames(work?.conversationId, work?.people)
  const who = personNamed(act.byUserId, work?.myId, names)
  return (
    <p className="text-center text-micro text-text-muted" data-testid="run-act-line" data-act={act.act}>
      {who ? runActWords(act, who) : text.replace(/\.$/, '')} · {formatTime(act.at)}
    </p>
  )
}
