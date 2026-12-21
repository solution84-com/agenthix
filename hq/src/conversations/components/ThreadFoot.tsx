import type { useConversationThread } from '../hooks/useConversationThread'
import type { useFailureControls } from '../hooks/useFailureControls'
import type { useSummariseNow } from '../hooks/useSummariseNow'
import type { useVoiceCall } from '../../shared/providers/VoiceCallProvider'
import type { OperationActivityView } from '../../shared/conversations/protocol'
import type { VoiceLineState } from '../voiceClient/voiceUi'
import { ThreadFailure } from './ThreadFailure'
import { closedRefusal } from './ClosedNotice'
import { AccessRefusal } from './AccessLine'
import { ConversationComposer } from './ConversationComposer'
import { WaitingStrip } from './approvals/WaitingStrip'
import { LiveLine } from './LiveLine'
import { VoiceLine } from './VoiceLine'

type Thread = ReturnType<typeof useConversationThread>

/** The foot of a conversation, under its thread: the line above the box, and the box — or, where the person cannot write, the reason. */
export function ThreadFoot({ conversationId, view, closed, t, voiceCall, summary, failure, waiting, voiceLine, liveSteps, floatingRef, showRequest, onNewConversation }: {
  conversationId: string
  view: NonNullable<Thread['view']>
  closed: boolean
  t: Thread
  voiceCall: ReturnType<typeof useVoiceCall>
  summary: ReturnType<typeof useSummariseNow>
  failure: ReturnType<typeof useFailureControls>
  /** The requests waiting for the person's okay, for the strip. */
  waiting: OperationActivityView[]
  voiceLine: VoiceLineState | null
  liveSteps: Thread['steps'] | null
  floatingRef: (el: HTMLElement | null) => void
  showRequest: (operationId: string) => void
  onNewConversation: () => void
}) {
  const agent = view.agent
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10" data-testid="floating-box">
    <div aria-hidden className="absolute inset-x-0 -top-8 bottom-0 bg-gradient-to-t from-surface-1 from-70% to-transparent" />
    <div ref={floatingRef} className="pointer-events-auto relative mx-auto w-full max-w-[720px] [&_[data-testid=message-pill]]:shadow-pop">
      <ThreadFailure text={summary.failure} title="The conversation was not summarised" retry={() => void summary.summarise()} />
      {/* The strip, while a request waits, takes the live line's place: one line above the box. */}
      {/* The demo's scripted call says its state in its own panel, under this; only its thinking is said here. */}
      {!(view.canSpeak && !closed && waiting.length > 0) && (voiceLine ? (voiceCall.say && voiceLine !== 'thinking' ? null : (
        <VoiceLine
          state={voiceLine}
          agentName={agent?.name ?? 'The agent'}
          run={{ since: liveSteps?.since ?? t.turnSince, steps: liveSteps?.steps ?? [], writing: !!t.stream?.text }}
          scripted={!!voiceCall.say}
        />
      )) : (t.running || t.stream) && (
        <LiveLine
          agentName={agent?.name ?? 'The agent'}
          run={{ since: liveSteps?.since ?? t.turnSince, steps: liveSteps?.steps ?? [], writing: !!t.stream?.text }}
          quietWhileWriting
        />
      ))}
      {closed ? (
        <ConversationComposer
          conversationId={conversationId}
          view={view}
          running={false}
          sending={false}
          onSend={async () => false}
          onStop={t.stop}
          refusal={closedRefusal(view.status, view.closedReason, onNewConversation) ?? undefined}
        />
      ) : view.canSpeak ? (
        <>
        <WaitingStrip
          requests={waiting}
          agentName={agent?.name ?? 'The agent'}
          onShow={showRequest}
        />
        {failure.accessLine && view.accessProblem ? (
          <AccessRefusal problem={view.accessProblem} offer={view.accessOffer} onSwitch={() => void t.switchAccess()}>
            {(refusal) => (
              <ConversationComposer
                conversationId={conversationId}
                view={view}
                running={false}
                sending={false}
                onSend={async () => false}
                onStop={t.stop}
                refusal={refusal}
              />
            )}
          </AccessRefusal>
        ) : (
          <ConversationComposer
            conversationId={conversationId}
            view={view}
            running={t.running}
            sending={t.sending}
            onSend={t.send}
            onStop={t.stop}
            notSent={t.sendError}
          />
        )}
        </>
      ) : (
        <p className="px-4 pb-4 pt-2 text-small text-text-muted">You can read this conversation but not write in it.</p>
      )}
    </div>
    </div>
  )
}
