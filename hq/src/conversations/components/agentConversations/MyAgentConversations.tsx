import { CircleAlert } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useQuery, getMyAgentConversations } from 'wasp/client/operations'
import { ReadFailure, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { rowTime } from '../../../places/conversationGroups'
import { useConversationInbox } from '../../../dock/useConversationInbox'

/** One row of *My agent conversations*, as hq gives it (`getMyAgentConversations`). */
export type MyAgentConversationRow = {
  conversationId: string
  title: string | null
  taskKey: string | null
  exchanges: number
  cap: number
  stopped: boolean
  lastMessageAt: string
  ask: { state: string; askingAgent: string; askedAgent: string } | null
  lastBy: { kind: 'agent'; name: string } | { kind: 'person'; personId: string; name: string; you: boolean } | null
}

export const AGENT_CONVERSATIONS_WORDS = 'Agents talking to each other for you, from your tasks. The count is the ones that need a look; they are marked and listed first.'
export const NO_AGENT_CONVERSATIONS = {
  title: 'No agent conversations yet',
  hint: 'When an agent working for you asks another agent something, from a task or a routine, the conversation shows here.',
}
export const STOPPED_AT_LIMIT = 'Needs a look: stopped at the limit'

/** "Kernel asked Architect · from QR-14": the newest ask's agents and the task it is from. */
export function askedLine(row: Pick<MyAgentConversationRow, 'taskKey' | 'ask'>): string {
  return [row.ask ? `${row.ask.askingAgent} asked ${row.ask.askedAgent}` : null, row.taskKey ? `from ${row.taskKey}` : null].filter(Boolean).join(' · ')
}

/**
 * "Kernel wrote last · 4 of 20 exchanges". Who wrote the last line hq lets the viewer read in the main conversation;
 * the line itself is not on the row (hq gives its author only).
 */
export function agentRowLine(row: Pick<MyAgentConversationRow, 'exchanges' | 'cap' | 'lastBy'>): string {
  const by = row.lastBy ? `${row.lastBy.kind === 'person' && row.lastBy.you ? 'You' : row.lastBy.name} wrote last` : null
  return [by, `${row.exchanges} of ${row.cap} exchanges`].filter(Boolean).join(' · ')
}

/** How the newest ask stands: "Answered", "Waiting for Architect". */
export function askStateWords(ask: NonNullable<MyAgentConversationRow['ask']>): string {
  switch (ask.state) {
    case 'ASKED': return `Waiting for ${ask.askedAgent}`
    case 'ANSWERED': return 'Answered'
    case 'FAILED': return `${ask.askedAgent} did not answer`
    default: return 'Cancelled'
  }
}

/** Those stopped at the limit first, as the count says; otherwise newest first, as hq gives them. */
export function inShownOrder(rows: readonly MyAgentConversationRow[]): MyAgentConversationRow[] {
  return [...rows.filter(r => r.stopped), ...rows.filter(r => !r.stopped)]
}

/**
 * The agent conversations of a project on the viewer's behalf (`getMyAgentConversations`), with how many need a
 * look, read again as the person's conversations change. A final answer (the project is no longer theirs to see) drops every row at once and says so.
 */
export function useMyAgentConversations(projectId: string): {
  rows: MyAgentConversationRow[] | null
  needLook: number
  failed: ReactNode
  stale: ReactNode
} {
  const query = useQuery(getMyAgentConversations, { projectId })
  const read = useBackgroundRead(query, { what: 'The agent conversations' })
  // Read again whenever the person's conversations are (they follow the socket), as the tab's other list is.
  const { inbox } = useConversationInbox()
  const { refetch } = query
  useEffect(() => { void refetch() }, [inbox.conversations, refetch])
  const final = query.error != null && isFinal(query.error)
  const rows = final ? null : ((query.data as MyAgentConversationRow[] | undefined) ?? null)
  return {
    rows,
    needLook: rows?.filter(r => r.stopped).length ?? 0,
    failed: final ? <ReadFailure what="The agent conversations" final="This project is not available to you." /> : read.failedWithoutData ? read.nudge : null,
    stale: final || read.failedWithoutData ? null : read.nudge,
  }
}

export function MyAgentConversations({ list, openId, onOpen }: {
  list: ReturnType<typeof useMyAgentConversations>
  openId: string | null
  onOpen: (conversationId: string) => void
}) {
  const { rows, failed, stale } = list
  if (failed) return <div className="mt-3">{failed}</div>
  if (!rows) return <p className="px-3 py-6 text-small text-text-muted">Loading…</p>
  if (rows.length === 0) {
    return (
      <div data-testid="agent-conversations-empty" className="px-1 py-8">
        <p className="text-body font-medium text-text-primary">{NO_AGENT_CONVERSATIONS.title}</p>
        <p className="mt-1 text-small text-text-muted">{NO_AGENT_CONVERSATIONS.hint}</p>
      </div>
    )
  }
  return (
    <>
      <p className="mt-3 text-small text-text-secondary">{AGENT_CONVERSATIONS_WORDS}</p>
      <ul aria-label="My agent conversations" className="mt-2 divide-y divide-border-subtle">
        {inShownOrder(rows).map(r => (
          <li key={r.conversationId}>
            <button
              type="button"
              onClick={() => onOpen(r.conversationId)}
              data-testid="agent-conversation-row"
              data-id={r.conversationId}
              aria-current={r.conversationId === openId ? 'page' : undefined}
              className={`flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left ${FOCUS_RING_INSET} ${r.conversationId === openId ? ROW_CHOSEN : ROW_ITEM}`}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-body font-medium text-text-primary">{r.title || 'Agent conversation'}</span>
                  <span className="shrink-0 text-micro text-text-muted">{rowTime(r.lastMessageAt)}</span>
                </span>
                {askedLine(r) && <span className="mt-0.5 block truncate text-small text-text-secondary">{askedLine(r)}</span>}
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 text-small text-text-secondary">{agentRowLine(r)}</span>
                  {r.ask && !r.stopped && <span className="text-small text-text-muted"><span aria-hidden>· </span>{askStateWords(r.ask)}</span>}
                  {r.stopped && (
                    <span className="inline-flex items-center gap-1 text-small font-medium text-text-primary">
                      <CircleAlert size={14} aria-hidden className="shrink-0 text-warning" />
                      {STOPPED_AT_LIMIT}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {stale}
    </>
  )
}
