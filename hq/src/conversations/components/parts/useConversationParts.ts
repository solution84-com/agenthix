import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getConversation, getConversationHeader, getConversationParts, getSharePreview, queryClientInitialized, useQuery } from 'wasp/client/operations'
import { useSocket } from 'wasp/client/webSocket'
import { CONVERSATION_PERSON_SOCKET, type ConversationPartView, type ConversationPartsChangedEvent } from '@agenthix/core'
import { CONVERSATION_SOCKET, type ConversationAgentView, type ConversationMessageView, type ConversationPersonView } from '../../../shared/conversations/protocol'
import { formatTime } from '@agenthix/ui/sessions'
import { readsOnItsOwn } from '../../../queryClient'
import { isRemoval } from '../../hooks/removal'
import { useFileViewer } from '../../../storage/pages/viewer/useFileViewer'
import type { LostPlace } from './partSegments'
import { SOMEONE, samePart, type NameOf, type Other } from './partsWords'

/**
 * How often the parts are read again while the conversation is open. The viewer's own access changing is told at once
 * (`conversations:partsChanged`); this keeps what a part says of *other* people current (who reads it, "· not Mia"),
 * since hq tells nobody else when someone else's access changes.
 */
export const PARTS_REREAD_MS = 30_000

const MAIN: ConversationPartView = { kind: 'main' }
const ROOM_EVENTS = [CONVERSATION_SOCKET.message, CONVERSATION_SOCKET.messageUpdated, CONVERSATION_SOCKET.turn, CONVERSATION_SOCKET.operation, 'connect']

type LooseSocket = { on: (e: string, fn: (...a: never[]) => void) => void; off: (e: string, fn: (...a: never[]) => void) => void }

/** One conversation's parts as one person reads them, for its blocks, its lines and its message box. */
export type PartsState = {
  conversationId: string
  myId: string | null
  /** The main conversation first, then each part the viewer reads now. */
  parts: ConversationPartView[]
  /** The message box offers *To:*. */
  choose: boolean
  /** More than one person is in the conversation: the box says who can read what is typed. */
  shared: boolean
  partOf: (channelId: string) => ConversationPartView | null
  nameOf: NameOf
  agentName: (agentId: string) => string | null
  others: Other[]
  /** Places lost while the conversation was open, where their blocks were. */
  lost: LostPlace[]
  /** Where the next message goes. */
  to: ConversationPartView
  setTo: (part: ConversationPartView) => void
  /** Changes when what was typed must go: it was meant for a part the viewer can no longer read. */
  draftKey: number
  /**
   * Send waits: the parts are not read yet, and the conversation may have more than one person in it, so where a message
   * goes is not known (a first read that is slow must never send to everyone). `failed`: the read failed, with `sendHeldError`.
   */
  sendHeld: null | 'reading' | 'failed'
  sendHeldError?: unknown
  /** Who wrote a message the screen holds, and when: for Share's preview. */
  sourceOf: (messageId: string) => { who: string; at: string } | null
  /** The agents that read a channel's part, by name. */
  agentsOf: (channelId: string) => string[]
}

export const PartsContext = createContext<PartsState | null>(null)
export const useParts = () => useContext(PartsContext)

/**
 * The parts of the conversation, read with `getConversationParts`, and read again on every event of its room, on a
 * reconnect, on focus and every 30 seconds. When a place's part is gone the viewer lost access to it: `onLost` drops
 * every record the screen holds and reads them again, the other reads of the conversation are read again, a share's
 * preview is forgotten, and a *To:* pointing there goes back to everyone with what was typed cleared.
 */
export function useConversationParts({ conversationId, myId, messages, agent, people, onLost, onRemoved, onChanged }: {
  conversationId: string
  myId: string | null
  messages: ConversationMessageView[]
  agent: ConversationAgentView | null
  people: ConversationPersonView[] | undefined
  /** Drops what the screen holds of these channels and reads the thread again; the earliest time it held of them. */
  onLost: (channelIds: string[]) => number | null
  /** The person is no longer in the conversation: drops every record the thread holds of it. */
  onRemoved?: () => void
  /** What they may read of it may have changed: reads the thread again. */
  onChanged?: () => void
}): PartsState {
  const { data, error, refetch } = useQuery(getConversationParts, { conversationId })
  const { data: header } = useQuery(getConversationHeader, { conversationId })
  // The thread's own read (one cache): its `named` people, whom hq's lines name by id.
  const { data: view, error: viewError } = useQuery(getConversation, { conversationId })
  const { socket } = useSocket()
  const viewer = useFileViewer()
  const changedRef = useRef(onChanged)
  changedRef.current = onChanged
  useEffect(() => {
    const s = socket as unknown as LooseSocket | null
    const again = () => { void refetch?.() }
    // hq says at once that the person's access changed: if this conversation is named, its parts and thread are read
    // again now; a part lost is then dropped, and a refusal means they were removed (below).
    const changed = (e: ConversationPartsChangedEvent) => {
      if (!e?.conversationIds?.includes(conversationId)) return
      again()
      changedRef.current?.()
      // Its other reads (artefacts, photos and files, activity, comments) drop what they held and are read again.
      void queryClientInitialized.then(client => {
        const own = (q: { queryKey: readonly unknown[] }) => JSON.stringify(q.queryKey).includes(JSON.stringify(conversationId))
        const kept = [getConversation, getConversationParts, getConversationHeader].map(op => op.queryCacheKey[0])
        void client.resetQueries({ predicate: q => readsOnItsOwn(q) && own(q) && !kept.includes(q.queryKey[0] as string) })
      })
    }
    for (const e of ROOM_EVENTS) s?.on(e, again)
    s?.on(CONVERSATION_PERSON_SOCKET.partsChanged, changed)
    const timer = setInterval(again, PARTS_REREAD_MS)
    return () => { for (const e of ROOM_EVENTS) s?.off(e, again); s?.off(CONVERSATION_PERSON_SOCKET.partsChanged, changed); clearInterval(timer) }
  }, [socket, refetch, conversationId])

  const parts = useMemo(() => data?.parts ?? [MAIN], [data])
  const [explicit, setExplicit] = useState<ConversationPartView | null>(null)
  const [lost, setLost] = useState<LostPlace[]>([])
  const [draftKey, setDraftKey] = useState(0)

  const partOf = useCallback((channelId: string) => parts.find(p => p.kind !== 'main' && p.channelId === channelId) ?? null, [parts])
  // Until the person picks, it stays where they last sent: their newest message's part.
  const lastSent = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!
      if (m.role === 'PERSON' && m.authorId === myId) return m.channelId ? partOf(m.channelId) : MAIN
    }
    return MAIN
  }, [messages, myId, partOf])
  const wanted = explicit ?? lastSent ?? MAIN
  const to = parts.find(p => samePart(p, wanted)) ?? MAIN
  // The channel the box sends to, held apart from the parts: once a part is gone, `to` already reads as everyone.
  const sentToChannel = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!
      if (m.role === 'PERSON' && m.authorId === myId) return m.channelId ?? null
    }
    return null
  }, [messages, myId])
  const wantedChannel = explicit ? (explicit.kind === 'main' ? null : explicit.channelId) : sentToChannel
  const wantedRef = useRef(wantedChannel)
  wantedRef.current = wantedChannel

  const held = useRef<ConversationPartView[] | null>(null)
  useEffect(() => {
    if (!data) return
    const before = held.current
    held.current = data.parts
    if (!before) return
    const gone = before.filter((p): p is Extract<ConversationPartView, { kind: 'place' }> =>
      p.kind === 'place' && !data.parts.some(n => n.kind === 'place' && n.channelId === p.channelId))
    if (gone.length === 0) return
    const at = onLost(gone.map(p => p.channelId))
    setLost(l => [...l.filter(x => !gone.some(g => g.name === x.name)), ...gone.map(g => ({ name: g.name, at }))])
    if (gone.some(g => g.channelId === wantedRef.current)) { setExplicit(MAIN); setDraftKey(k => k + 1) }
    // A file or artefact opened from this conversation may be of that part: it closes, and is opened again if wanted.
    if (viewer.target && (viewer.target.kind === 'attachment' ? viewer.target.conversationId === conversationId : viewer.target.from.kind === 'conversation')) viewer.close()
    void queryClientInitialized.then(client => {
      client.removeQueries({ queryKey: getSharePreview.queryCacheKey })
      // Every other read of this conversation drops what it held (artefacts, photos and files, activity, comments) and
      // is read again; its own view, parts and header are read again with what they hold kept, as they carry no part's content.
      const own = (q: { queryKey: readonly unknown[] }) => JSON.stringify(q.queryKey).includes(JSON.stringify(conversationId))
      const kept = [getConversation, getConversationParts, getConversationHeader].map(op => op.queryCacheKey[0])
      void client.resetQueries({ predicate: q => readsOnItsOwn(q) && own(q) && !kept.includes(q.queryKey[0] as string) })
      void client.invalidateQueries({ predicate: readsOnItsOwn })
    })
  }, [data, onLost]) // eslint-disable-line react-hooks/exhaustive-deps -- the viewer is read as it stands when a loss is seen

  // Removed from the conversation: a read of it that held data is now refused. Nothing of it may stay in the screen's
  // state: the thread's records, every read keyed by this conversation (its view, parts, header, files, comments…), a
  // share's preview, a file opened from it, and what was typed. Once only: the reads removed hold nothing to drop.
  const removed = useRef(false)
  const removedNow = (!!data && isRemoval(error)) || (!!view && isRemoval(viewError))
  useEffect(() => {
    if (!removedNow || removed.current) return
    removed.current = true
    held.current = null
    setLost([])
    setExplicit(MAIN)
    setDraftKey(k => k + 1)
    onRemoved?.()
    if (viewer.target && (viewer.target.kind === 'attachment' ? viewer.target.conversationId === conversationId : viewer.target.from.kind === 'conversation')) viewer.close()
    void queryClientInitialized.then(client => {
      const own = (q: { queryKey: readonly unknown[] }) => JSON.stringify(q.queryKey).includes(JSON.stringify(conversationId))
      client.removeQueries({ queryKey: getSharePreview.queryCacheKey })
      client.removeQueries({ predicate: own })
      void client.invalidateQueries({ predicate: readsOnItsOwn })
    })
  }, [removedNow]) // eslint-disable-line react-hooks/exhaustive-deps -- acted on once, as things stand when it is seen

  const others = useMemo<Other[]>(() => header?.others.map(o => ({ kind: o.kind, id: o.id, name: o.name })) ?? [], [header])
  const nameOf = useCallback<NameOf>((id) => {
    if (id === myId) return 'you'
    return others.find(o => o.kind === 'person' && o.id === id)?.name ?? people?.find(p => p.id === id)?.name
      ?? view?.named?.find(p => p.id === id)?.name ?? SOMEONE
  }, [myId, others, people, view?.named])
  const agentName = useCallback((id: string) => others.find(o => o.kind === 'agent' && o.id === id)?.name ?? (agent?.id === id ? agent.name : null), [others, agent])
  // Who reads what is typed is said only once the members are known: never a guess that names too few.
  const shared = !!header && header.others.some(o => o.kind === 'person')
  // Only a conversation known to be one person's sends before its parts are read.
  const sendHeld = data || (header && !shared) ? null : error ? 'failed' as const : 'reading' as const

  const sourceOf = useCallback((messageId: string) => {
    const m = messages.find(x => x.id === messageId)
    if (!m) return null
    const who = (m.agentId && agentName(m.agentId)) || (m.authorId ? nameOf(m.authorId) : null) || SOMEONE
    return { who: who === 'you' ? 'You' : who, at: formatTime(m.createdAt) }
  }, [messages, agentName, nameOf])

  // The agents that read a part, as hq names them (since 1.9); from an older hq, those seen answering there.
  const agentsOf = useCallback((channelId: string) => {
    const given = partOf(channelId)
    const ids = given?.kind === 'place' && given.agents
      ? given.agents
      : [...new Set(messages.flatMap(m => (m.channelId === channelId && m.role === 'AGENT' && m.agentId ? [m.agentId] : [])))]
    return ids.map(agentName).filter((n): n is string => !!n)
  }, [messages, agentName, partOf])

  return useMemo(() => ({
    conversationId, myId, parts, choose: !!data?.choose, shared, partOf, nameOf, agentName, others, lost,
    to, setTo: setExplicit, draftKey, sourceOf, agentsOf, sendHeld, sendHeldError: error,
  }), [conversationId, myId, parts, data?.choose, shared, partOf, nameOf, agentName, others, lost, to, draftKey, sourceOf, agentsOf, sendHeld, error])
}
