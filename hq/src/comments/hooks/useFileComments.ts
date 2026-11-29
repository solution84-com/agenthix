import { useEffect, useMemo, useRef } from 'react'
import { useSocket } from 'wasp/client/webSocket'
import { getFileComments, useQuery } from 'wasp/client/operations'
import { CONVERSATION_SOCKET, type CommentTarget, type CommentView, type ConversationCommentEvent } from '@agenthix/core'
import { holdConversationRoom, joinConversationRoom, releaseConversationRoom } from '../../conversations/hooks/conversationRoom'
import type { FileCommentsResult } from '../reading'

type LooseSocket = {
  on: (event: string, handler: (...args: never[]) => void) => void
  off: (event: string, handler: (...args: never[]) => void) => void
  emit: (event: string, ...args: unknown[]) => void
}

/** The conversations whose rooms carry this file's comment events: its own (an artefact's), and each it was sent to. */
export function roomsOf(data: FileCommentsResult | undefined): string[] {
  if (!data) return []
  const ids = new Set<string>()
  if (data.seenBy?.kind === 'conversation') ids.add(data.seenBy.conversationId)
  for (const c of [...data.open, ...data.resolved] as CommentView[]) {
    for (const s of c.sends) if (s.conversation) ids.add(s.conversation.id)
    for (const r of c.replies) if (r.writtenIn) ids.add(r.writtenIn.id)
  }
  return [...ids].sort()
}

/**
 * The comments on what the view has open (lane 6a's `getFileComments`), read when Comments mode opens and again on
 * each `conversation:comment` event in the rooms that carry them. A place's file whose comments were never sent has
 * no room: the screen reads again after each of the person's own actions (`refetch`). `listen`: this one holds the
 * rooms; another reader of the same comments shares its answer.
 */
export function useFileComments(file: CommentTarget, listen: boolean) {
  const query = useQuery(getFileComments, { file })
  const data = query.data as FileCommentsResult | undefined
  const rooms = roomsOf(data)
  const roomsKey = rooms.join(' ')
  const { socket } = useSocket()
  const { refetch } = query
  const again = useRef(refetch)
  again.current = refetch

  useEffect(() => {
    if (!listen || !roomsKey) return
    const ids = roomsKey.split(' ')
    const s = socket as unknown as LooseSocket
    const onComment = (e: ConversationCommentEvent) => { if (ids.includes(e.conversationId)) void again.current() }
    const reconnect = () => { for (const id of ids) joinConversationRoom(s, id) }
    s.on(CONVERSATION_SOCKET.comment, onComment as never)
    s.on('connect', reconnect as never)
    for (const id of ids) holdConversationRoom(s, id)
    return () => {
      s.off(CONVERSATION_SOCKET.comment, onComment as never)
      s.off('connect', reconnect as never)
      for (const id of ids) releaseConversationRoom(s, id)
    }
  }, [socket, roomsKey, listen])

  const all = useMemo(() => (data ? [...data.open, ...data.resolved] : []), [data])
  return { query, data, all }
}
