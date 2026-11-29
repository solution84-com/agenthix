import { useCallback } from 'react'
import { getConversationArtefacts, useQuery } from 'wasp/client/operations'
import type { ConversationArtefacts } from '../operations'
import { useArtefactEvents } from './useArtefactEvents'

/**
 * A conversation's artefacts as its screens show them (the cards, "Artefacts · n" and its list), read again whenever
 * one is shown, published again, deleted or restored.
 */
export function useConversationArtefacts(conversationId: string | null) {
  const enabled = !!conversationId
  const query = useQuery(getConversationArtefacts, { conversationId: conversationId ?? '' }, { enabled })
  const { refetch } = query
  const reread = useCallback(() => { void refetch() }, [refetch])
  useArtefactEvents(enabled ? conversationId : null, reread)
  return { query, data: query.data as ConversationArtefacts | undefined }
}
