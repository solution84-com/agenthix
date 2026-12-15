import { useQuery, getTaskSession, getSessionPendingManifest } from 'wasp/client/operations'
import { Modal } from '@agenthix/ui/primitives'
import type { PendingManifestData } from '@agenthix/ui/sessions'
import { ReadFailed } from '../../../shared/siteRead'
import { TaskWaiting } from '../../components/TaskWaiting'

/**
 * What an agent asks an okay for, answered from the Overview (roadmap.md RD14): hq's own request card, with everything
 * it wants to do, as the task's page shows it. An answer that fails is said by the card, which stays open.
 */
export function AnswerRequest({ task, agentName, onClose, onAnswered }: {
  task: { id: string; title: string }
  agentName: string | null
  onClose: () => void
  onAnswered: () => void
}) {
  const sessionRead = useQuery(getTaskSession, { taskId: task.id })
  const session = sessionRead.data as { id: string } | null | undefined
  const requestRead = useQuery(getSessionPendingManifest, session ? { sessionId: session.id } : undefined, { enabled: !!session })
  const pending = requestRead.data as PendingManifestData | null | undefined
  const error = sessionRead.error ?? requestRead.error
  const gone = session === null || (session && pending === null)
  return (
    <Modal open onClose={onClose} title={task.title} maxWidth="max-w-xl" closeLabel="Close" bounded fullScreenBelow="sm">
      {pending ? (
        <TaskWaiting session={{ id: session!.id, agentName: agentName ?? 'The agent', runCount: 0 }} pending={pending} onSettled={() => { onAnswered(); onClose() }} />
      ) : error ? (
        <ReadFailed error={error} what="This request" retry={() => { void sessionRead.refetch(); if (session) void requestRead.refetch() }} />
      ) : (
        <p className="text-body text-text-muted" role="status">{gone ? 'This request has been answered, or the run has moved on.' : 'Loading…'}</p>
      )}
    </Modal>
  )
}
