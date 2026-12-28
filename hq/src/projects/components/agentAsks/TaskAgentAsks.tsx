import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, getAgentAskCards } from 'wasp/client/operations'
import { useSocket, useSocketListener } from 'wasp/client/webSocket'
import type { AgentAskCard } from '@agenthix/core'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureAnd, pressFailureWords } from '../../../shared/failureWords'
import { useDock } from '../../../dock/DockContext'
import { threadPath } from '../../../conversations/threadPaths'
import { AgentAskCardView } from './AgentAskCardView'
import { WAITING_NO_CARDS, isOpenAsk, waitingForPerson } from './agentAskWords'
import { StopWaiting } from './StopWaiting'

const NOT_STOPPED = { title: 'The task is still waiting', fallback: 'It did not stop waiting.' }

/**
 * What a refused or failed *Stop waiting* says (handler 1). A final answer is hq's own words and settles the card: it
 * is read again, and there is no Try again. Anything else could be tried again, and nothing was changed.
 */
export function pressRefusal(e: unknown): { title: string; text: string; final: boolean } {
  const { title, fallback } = NOT_STOPPED
  if (isFinal(e)) return { title, text: pressFailureWords(e, fallback).replace(/\.?$/, '.'), final: true }
  return { title, text: pressFailureAnd(e, fallback), final: false }
}

/**
 * The asks of a task's runs, in its Now (the unit's agent conversations spec). The card shows exactly what hq gives
 * the viewer: the project only where `place`, the reason only where `failure`, the conversation only where
 * `conversationId`. After *Stop waiting* the cards are read again.
 */
export function TaskAgentAsks({ taskId, projectKey, version, waiting, onChanged, agentName = 'The agent', onStopWaiting }: {
  taskId: string
  projectKey: string
  /** Changes when the task's run state does, so the cards are read again with it. */
  version: string
  /** The task waits for an answer: Now says so even before a card is read. */
  waiting: 'agent' | 'person' | null
  onChanged: () => void
  /** The task's agent, which waits. */
  agentName?: string
  /** Dismiss as *stop waiting*, for someone who may change the task; absent for anyone else. */
  onStopWaiting?: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const attention = useAttention()
  const dock = useDock()
  const navigate = useNavigate()
  const query = useQuery(getAgentAskCards, { taskId })
  const read = useBackgroundRead(query, { what: 'The asks to other agents' })
  const { refetch } = query
  // Read again when the task's run state moves, when hq says one of its asks changed (`agentAskChanged`, to the
  // task's room the page has joined), and when the socket comes back, since an event may have been missed meanwhile.
  const { isConnected } = useSocket()
  useEffect(() => { void refetch() }, [version, isConnected, refetch])
  useSocketListener('agentAskChanged', useCallback((e: { taskId: string }) => { if (e.taskId === taskId) void refetch() }, [taskId, refetch]))

  // A final answer (the task is no longer theirs to see) drops every card at once: nothing read before stays.
  const final = query.error != null && isFinal(query.error)
  const cards: AgentAskCard[] = final ? [] : (query.data ?? [])
  const openConversation = (conversationId: string) => {
    if (dock) dock.openConversation(conversationId, null)
    else navigate(threadPath(`/projects/${encodeURIComponent(projectKey)}`, conversationId))
  }

  const stopWaiting = async () => {
    setBusy(true)
    try {
      await onStopWaiting?.()
      onChanged()
    } catch (e) {
      const said = pressRefusal(e)
      attention.show({ title: said.title, text: said.text, retry: said.final ? undefined : () => void stopWaiting() })
      if (said.final) onChanged()
    } finally {
      setBusy(false)
      // Read again outside the press: a re-read that fails is not the press failing.
      void refetch()
    }
  }

  const line = <p className="rounded-xl border border-border bg-card px-4 py-3 text-small text-text-secondary">{waiting === 'person' ? waitingForPerson(agentName) : WAITING_NO_CARDS}</p>
  const stop = waiting && onStopWaiting
    ? <StopWaiting agentName={agentName} asked={[...new Set(cards.filter(isOpenAsk).map(c => c.askedAgent))]} forPerson={waiting === 'person'} busy={busy} onStop={() => void stopWaiting()} />
    : null
  if (final) return <>{attention.dialog}</>
  if (read.failedWithoutData) return <>{waiting && line}{stop}{read.nudge}{attention.dialog}</>
  if (cards.length === 0) return <>{waiting && line}{stop}{attention.dialog}</>
  // Open asks first, then the rest; newest first within each (hq gives them oldest first).
  const newest = [...cards].reverse()
  const ordered = [...newest.filter(isOpenAsk), ...newest.filter(c => !isOpenAsk(c))]
  return (
    <section aria-label="Asks to other agents" data-testid="agent-asks" className="space-y-2">
      {ordered.map(card => (
        <AgentAskCardView key={card.id} card={card} presses={{ onOpenConversation: openConversation }} />
      ))}
      {waiting && !cards.some(isOpenAsk) && line}
      {stop}
      {read.nudge}
      {attention.dialog}
    </section>
  )
}
