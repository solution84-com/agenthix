import { createElement, useEffect, useMemo, type ReactNode } from 'react'
import { ReadFailure, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { useQuery, getProjectConversations } from 'wasp/client/operations'
import { useConversationInbox } from '../../dock/useConversationInbox'
import { homedIn, withLiveState, type ProjectConversationRow } from './projectConversationRows'

/**
 * A project's conversations for the person (`getProjectConversations`), those homed in it (polish round 1, g2-future
 * z3: the same list as the Conversations panel's place, by home), each with its live state. A final answer
 * (the person can no longer access the project: 404) empties the list at once and says so in place of it, so no row
 * read before stays on screen; any other failure keeps what was read, as every read does. The list is read again
 * whenever the person's conversations list is (it follows the socket), so a list left open follows access and new
 * conversations too.
 */
export function useProjectConversations(projectId: string | null): {
  rows: ProjectConversationRow[]
  loaded: boolean
  /** In place of the list: it could not be read, or the answer is final. */
  failed: ReactNode
  /** In the list's meta line: what is shown is not up to date. */
  stale: ReactNode
} {
  const query = useQuery(getProjectConversations, projectId ? { projectId } : undefined, { enabled: !!projectId })
  const read = useBackgroundRead(query, { what: 'The conversations' })
  const { inbox } = useConversationInbox()
  const refetch = query.refetch
  useEffect(() => { if (projectId) void refetch() }, [inbox.conversations, projectId, refetch])
  const final = query.error != null && isFinal(query.error)
  const data = final ? undefined : (query.data as ProjectConversationRow[] | undefined)
  const rows = useMemo(
    () => (data && projectId ? withLiveState(data, inbox.conversations).filter((c) => homedIn(c, projectId)) : []),
    [data, inbox.conversations, projectId],
  )
  return {
    rows,
    loaded: data !== undefined,
    failed: final
      ? createElement(ReadFailure, { what: 'The conversations', final: finalWords(query.error) })
      : read.failedWithoutData ? read.nudge : null,
    stale: final || read.failedWithoutData ? null : read.nudge,
  }
}

/** The server's own words for a final answer, else the plain one. */
function finalWords(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  return message && !/^Request failed/i.test(message) ? message : 'This project is not available to you.'
}
