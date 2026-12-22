import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ConversationAgentView, ConversationMessageView } from '../../shared/conversations/protocol'
import type { ConversationRunCard } from '../../workflows/conversationRuns'
import type { LiveSteps, StreamState } from '../hooks/threadState'
import { failedTurnOf, threadItems, type TurnBlock } from '../hooks/threadBlocks'
import { MessageItem, PersonBubble } from './MessageItem'
import { LivePersonBubble } from './PersonWords'
import { sentKey, useLiveWords } from '../hooks/useLiveWords'
import type { ReplyView } from './ReplyBody'
import { TurnBlockView } from './TurnBlock'
import type { SwitchOffer } from './FailedCard'
import { useThreadFollow } from '../hooks/useThreadFollow'
import { JumpToLatest } from './JumpToLatest'
import { WorkflowRunCard } from './WorkflowRunRow'
import { ThreadRequestCard } from './approvals/ThreadRequestCard'
import type { WorkContext } from './WorkContext'
import { openLinesOf, revealedText } from '../voiceClient/reveal'
import { cutLimit, useHeardCut } from '../voiceClient/heardCut'
import { Nudge, ReadNudgesHeld, isFinal } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'
import type { ThreadNudge } from '../hooks/useThreadNudges'
import { oldestSeq } from '../hooks/threadState'
import { END_KEY, LIVE_KEY, placeArtefactCards } from '../../artefacts/cardPlacement'
import type { ArtefactView } from '../../artefacts/rows'
import { InStreamPart, ThreadInParts } from './parts/ThreadInParts'

/** How close to the top of the thread counts as scrolling up to older messages, in pixels. */
const NEAR_TOP = 120
/** The key the open lines' bubble reveals under until a turn has them. */
const OPEN_LINES = 'open-lines'
const NO_WORDS: Pick<TurnBlock, 'cards' | 'words' | 'set'> = { cards: [], words: [], set: [] }

/**
 * The thread: messages oldest to newest, older pages loaded as the person scrolls up (their place kept), each
 * turn of the agent's one block, the running turn's last with its words streaming in, messages waiting behind
 * it, and the work bar as the last thing in it. Finished workflow runs sit where they ended, and requests for the
 * person's okay where they were asked.
 */
export function ThreadMessages({ messages, waiting, stream, running, turnId, turnSince, steps, agent, hasMore, loadingOlder, onLoadOlder, busy, onSendNow, onCancel, work, reply, listening, runs = [], bar, onTryAgain, offer, floatingHeight = 0, floating, nudges = [], onNudgeAction, stale, olderFailed = false, olderError, olderHeld = false, toEnd = false, artefacts }: {
  messages: ConversationMessageView[]
  waiting: ConversationMessageView[]
  stream: StreamState | null
  running: boolean
  /** The running turn, and when it began on this screen's clock. */
  turnId?: string | null
  turnSince?: number | null
  /** The running reply's steps, once it has taken one. */
  steps?: LiveSteps | null
  agent: ConversationAgentView | null
  hasMore: boolean
  loadingOlder: boolean
  /** `pressed` when it is the person's press on Show earlier messages, not the scroll or the fill. */
  onLoadOlder: (pressed?: boolean) => void
  busy: boolean
  onSendNow: (messageId: string) => void
  onCancel: (messageId: string) => void
  work?: WorkContext
  reply?: ReplyView
  /** What the person is saying now, in voice mode, before it is sent. */
  listening?: string
  /** The finished workflow runs this conversation started. */
  runs?: ConversationRunCard[]
  /** The work bar, drawn last. */
  bar?: ReactNode
  /** Sends again the person's message the newest turn answered, when it failed or was stopped. */
  onTryAgain?: (turnId: string) => void
  /** When the newest turn failed: the one access the person may switch to. */
  offer?: SwitchOffer | null
  /** The height of the box floating over the thread's foot: the thread keeps that much room at its end, and a gap over it. */
  floatingHeight?: number
  /** The box floating over the thread's foot, so the line being read is held above where it actually is. */
  floating?: () => HTMLElement | null
  /** The conversation's own failures, each a line after the last message (handler 9). */
  nudges?: ThreadNudge[]
  /** A line's action was pressed: its Try again, or its own action. */
  onNudgeAction?: (nudge: ThreadNudge) => void
  /** The conversation could not be read again for a while: "Not up to date", after the last message. */
  stale?: ReactNode
  /** Earlier messages could not be read through the retries: said at the top, with Try again, and not read on scroll. */
  olderFailed?: boolean
  /** What the failed read said, for its line. */
  olderError?: unknown
  /** A press of Show earlier messages failed and the dialog said so: not read on scroll until a press works. */
  olderHeld?: boolean
  /**
   * As it turns true, the thread goes to its end and keeps up with it, as the round ↓ does: the demo's scripted call as
   * it starts (ADR-0186), whose panel grows the box over the thread. Never set outside the demo.
   */
  toEnd?: boolean
  /** The conversation's artefacts: each card drawn under the reply that showed it. */
  artefacts?: { views: readonly ArtefactView[]; render: (views: ArtefactView[]) => ReactNode }
}) {
  const held = useContext(ReadNudgesHeld)
  const box = useRef<HTMLDivElement>(null)
  // While voice speaks it, the streamed text is laid out to the sentence being revealed and revealed ahead of the voice.
  // Since voice stopped it, only as far as it was heard, until the record holds the cut.
  const cut = useHeardCut()
  // Under the light model, the lines heard head the reply's bubble from the turn's start, before any of its text.
  const headedTurnId = turnId ?? steps?.turnId ?? null
  const headed = !stream && running && headedTurnId && reply?.textFor ? reply.textFor(headedTurnId, '') : ''
  const written = stream ?? (headed ? { turnId: headedTurnId!, text: '' } : null)
  const shownStream = written && { ...written, text: reply?.textFor?.(written.turnId, written.text) ?? written.text }
  const streamLimit = shownStream ? reply?.limitFor(shownStream.turnId, shownStream.text) ?? cutLimit(cut, shownStream.turnId, shownStream.text) : null
  const streamTarget = shownStream ? reply?.targetFor?.(shownStream.turnId, shownStream.text) ?? null : null
  const streamShown = shownStream ? revealedText(shownStream.text, streamLimit) : ''
  const liveTurnId = turnId ?? steps?.turnId ?? stream?.turnId ?? null
  // A run that ended before the oldest message loaded waits for its page, so it is never drawn out of order.
  const oldestAt = hasMore && messages[0] ? Date.parse(messages[0].createdAt) : -Infinity
  const shownRuns = runs.filter((r) => r.endedAt && new Date(r.endedAt).getTime() >= oldestAt)
  const { items, live: liveBlock } = threadItems(messages, { liveTurnId, runs: shownRuns })
  // A turn running before the screen knows its id is still drawn, as a block with only its pill.
  const live: Pick<TurnBlock, 'cards' | 'words' | 'set'> | null = liveBlock ?? (running || stream ? { cards: [], words: [], set: [] } : null)
  const liveSteps = steps && (!liveTurnId || steps.turnId === liveTurnId) ? steps : null
  const fallbackSince = useMemo(() => Date.now(), [liveTurnId, running])
  const liveSince = turnSince ?? fallbackSince
  // When each turn that ran here began, so a reply held for its voice after it ends keeps counting from it.
  const sinceOf = useRef(new Map<string, number>())
  if (live && liveTurnId && !sinceOf.current.has(liveTurnId)) sinceOf.current.set(liveTurnId, liveSince)
  const inner = useRef<HTMLDivElement>(null)
  const heightBefore = useRef<number | null>(null)
  // The newest message the person sent, waiting or not: once it is in the thread, it is held at the top for the reply to
  // be written under, even if they had scrolled away.
  const sent = [...messages, ...waiting].reverse().find((m) => m.role === 'PERSON')?.id ?? null
  const follow = useThreadFollow({ box, inner, floating, floatingHeight, replying: running || stream !== null, voice: !!reply?.inVoice, sent })
  // What the person is saying, in their bubble, kept once sent until their message lands in its place.
  const newestOfTheirs = [...messages, ...waiting].reverse().find((m) => m.role === 'PERSON' && m.kind === 'TEXT')
  const said = useLiveWords(listening, sentKey(newestOfTheirs && { id: newestOfTheirs.id, text: newestOfTheirs.kind === 'TEXT' ? newestOfTheirs.body.text : '' }))
  // Under the light model, the lines said while the person's turn is open, until the bubble of the turn they head is drawn:
  // a bubble of their own after the words said before the first of them. With no turn running it is the live block itself,
  // so it becomes the reply's bubble in place.
  const open = openLinesOf(reply?.heading, (id) => messages.some((m) => m.role === 'AGENT' && m.turnId === id) || (!!live && liveTurnId === id), said?.text)
  const openStream = open && { turnId: reply?.heading?.turnId ?? OPEN_LINES, text: open.lines, limit: null, target: null }
  const openAlone = open && !live

  // Not following: the round ↓ shows, with a dot once a new answer has arrived since.
  const [arrived, setArrived] = useState(false)
  const newestAnswer = messages.reduce((n, m) => (m.role === 'AGENT' && (m.kind === 'TEXT' || m.kind === 'FAILED') ? Math.max(n, m.seq) : n), 0)
  const seenAnswer = useRef(newestAnswer)
  useEffect(() => {
    if (newestAnswer === seenAnswer.current) return
    if (!follow.following) setArrived(true)
    else seenAnswer.current = newestAnswer
  }, [newestAnswer])
  useEffect(() => {
    if (!follow.following) return
    seenAnswer.current = newestAnswer
    setArrived(false)
  }, [follow.following])

  const onScroll = () => {
    const el = box.current
    if (!el) return
    follow.scrolled()
    if (el.scrollTop < NEAR_TOP && hasMore && !loadingOlder && !olderFailed && !olderHeld) {
      heightBefore.current = el.scrollHeight
      onLoadOlder()
    }
  }

  useEffect(() => { if (toEnd) follow.followAgain() }, [toEnd])

  // Older messages arrive above the ones being read: keep the same message under the eye. New ones are followed.
  const oldestId = messages[0]?.id
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (heightBefore.current !== null) {
      el.scrollTop += el.scrollHeight - heightBefore.current
      heightBefore.current = null
    }
    follow.wake()
  }, [oldestId, messages.length, waiting.length, streamShown, said?.text, open?.lines, running, steps?.steps.length, floatingHeight])

  // A thread that fits the screen has nothing to scroll: fetch further back until it fills.
  useEffect(() => {
    const el = box.current
    if (el && hasMore && !loadingOlder && !olderFailed && !olderHeld && el.scrollHeight <= el.clientHeight) onLoadOlder()
  }, [hasMore, loadingOlder, olderFailed, olderHeld, messages.length])

  const cardsAt = artefacts ? placeArtefactCards(artefacts.views, { items, live: !!live, oldestSeq: oldestSeq(messages) ?? null, hasMore }) : null
  const cards = (key: string) => {
    const views = cardsAt?.get(key)
    return views && artefacts ? <div className="mt-3 space-y-2">{artefacts.render(views)}</div> : null
  }
  const failedTurn = failedTurnOf(messages)
  const lastTurnKey = [...items].reverse().find((i) => i.kind === 'turn')?.key
  const noMoreBefore = !hasMore && messages.length > 0

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div ref={box} onScroll={onScroll} className="thread-scroll min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]" data-testid="thread-messages">
      {/* Its bottom padding, the room under the last line, is the follow's to write (useThreadFollow). */}
      <div ref={inner} data-testid="thread-end-space" className="mx-auto w-full max-w-[720px] space-y-5 px-4 pt-5">
        {hasMore && olderFailed && !loadingOlder ? (
          held ? null : <div className="text-center" data-testid="older-failed">
            <Nudge place="row" action={isFinal(olderError) ? undefined : { label: 'Try again', onClick: () => onLoadOlder() }}>Earlier messages could not be read: {pressFailureWords(olderError)}</Nudge>
          </div>
        ) : hasMore && (
          <div className="text-center">
            <button type="button" onClick={() => onLoadOlder(true)} disabled={loadingOlder} className="text-small text-text-secondary not-disabled:hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 max-lg:min-h-10">
              {loadingOlder ? 'Loading earlier messages…' : 'Show earlier messages'}
            </button>
          </div>
        )}
        {noMoreBefore && <p data-testid="conversation-start" className="text-center text-micro text-text-muted">Start of the conversation</p>}
        <ThreadInParts items={items} render={(item) => item.kind === 'message'
          ? <MessageItem key={item.message.id} message={item.message} agent={agent} work={work} reply={reply} />
          : item.kind === 'run'
          ? <WorkflowRunCard key={`run:${item.card.runId}`} card={item.card} />
          : item.kind === 'request'
          ? <ThreadRequestCard key={item.message.id} item={item} />
          : (
            <div key={item.key} data-turn>
              <TurnBlockView
                block={item} agent={agent} work={work} reply={reply} heldSince={item.turnId ? sinceOf.current.get(item.turnId) : undefined}
                onTryAgain={item.key === lastTurnKey && !live ? onTryAgain : undefined}
                offer={item.key === lastTurnKey && failedTurn !== null && !live ? offer : undefined}
              />
              {cards(item.key)}
            </div>
          )} />
        {openAlone && open.before && <LivePersonBubble text={open.before} since={said!.since} />}
        {(live || openAlone) && (
          <InStreamPart channelId={stream?.channelId}><div data-turn>
            <TurnBlockView
              block={live ?? NO_WORDS}
              agent={agent}
              work={work}
              reply={reply}
              live={live
                ? { thinking: liveSteps ?? { since: liveSince, steps: [] }, stream: shownStream ? { ...shownStream, limit: streamLimit, target: streamTarget } : null }
                : { thinking: null, stream: openStream }}
            />
            {cards(LIVE_KEY)}
          </div></InStreamPart>
        )}
        {open && !openAlone && <>
          {open.before && <LivePersonBubble text={open.before} since={said!.since} />}
          <div data-turn><TurnBlockView block={NO_WORDS} agent={agent} work={work} reply={reply} live={{ thinking: null, stream: openStream }} /></div>
        </>}
        {open ? open.after && <LivePersonBubble text={open.after} since={said!.since} />
          : said && <LivePersonBubble text={said.text} since={said.since} />}
        {waiting.map((m) => m.kind === 'TEXT' && (
          // Another person's message waiting its turn is theirs: named, without Send now or Cancel.
          work?.myId && m.authorId && m.authorId !== work.myId
            ? <MessageItem key={m.id} message={m} agent={agent} work={work} />
            : <PersonBubble key={m.id} message={m} waiting busy={busy} onSendNow={() => onSendNow(m.id)} onCancel={() => onCancel(m.id)} />
        ))}
        {cards(END_KEY)}
        {nudges.map((n) => (
          <Nudge key={n.key} place="thread" action={n.retry && { label: n.actionLabel ?? 'Try again', onClick: () => (onNudgeAction ? onNudgeAction(n) : n.retry?.()) }}>{n.text}</Nudge>
        ))}
        {stale}
        {bar}
      </div>
    </div>
    {(!follow.following || follow.below) && (
      <JumpToLatest arrived={arrived} onJump={follow.followAgain} lift={floatingHeight} writing={follow.below && (running || stream !== null)} />
    )}
    </div>
  )
}
