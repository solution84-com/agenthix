import { Navigate, useParams } from 'react-router'
import { useQuery, getSession } from 'wasp/client/operations'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { PanelChatView } from '../../shared/components/ChatPanel/PanelChatView'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { RecordNotFoundPage } from '../../notFound/RecordNotFoundPage'
import { saysNotFound } from '../../notFound/notFoundWords'

type SessionRow = {
  taskId: string | null
  agent: { name: string } | null
  primaryLocation: { ownerName: string; href: string | null } | null
}

/**
 * A run's session by its id: only a task's session shows here. Any other — a conversation's worker —
 * goes to Chat.
 */
export function ChatSessionPage() {
  const { id } = useParams<{ id: string }>()
  const sessionQuery = useQuery(getSession, { id: id! }, { enabled: !!id })
  const read = useBackgroundRead(sessionQuery, { what: 'The session' })
  const session = sessionQuery.data as SessionRow | undefined

  if (session && !session.taskId) return <Navigate to="/chat" replace />

  if (saysNotFound(sessionQuery.error) && !session) return <RecordNotFoundPage kind="session" />

  const agentName = session?.agent?.name ?? 'Chat'
  const ctx = session?.primaryLocation

  return (
    <AppLayout
      breadcrumbs={[
        { label: 'Chat', href: '/chat' },
        ...(ctx?.href ? [{ label: ctx.ownerName, href: ctx.href }] : []),
        { label: agentName },
      ]}
    >
      <div className="h-full overflow-hidden">
        {id && session && (
          <PanelChatView sessionId={id} mode="full" />
        )}
        {read.failedWithoutData && read.nudge}
      </div>
    </AppLayout>
  )
}
