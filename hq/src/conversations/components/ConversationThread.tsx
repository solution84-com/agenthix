import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useAuth } from 'wasp/client/auth'
import { archiveConversation, getReplyVoice, useQuery } from 'wasp/client/operations'
import type { ConversationAgentView, ConversationMessageView } from '../../shared/conversations/protocol'
import { splitShownParts, type ShownPart } from '../../shared/conversations/shownParts'
import { useVoiceCall } from '../../shared/providers/VoiceCallProvider'
import { useFloatingRoom } from '../hooks/useFloatingRoom'
import { headShown, replyTextOf, spokenReveal } from '../voiceClient/reveal'
import { REVEAL } from '../../shared/components/reveal/pace'
import { useConversationThread } from '../hooks/useConversationThread'
import { PartsContext, useConversationParts } from './parts/useConversationParts'
import { REMOVED_WORDS } from './parts/partsWords'
import { useFailureControls } from '../hooks/useFailureControls'
import { workBar } from '../hooks/workBarState'
import { useSummariseNow } from '../hooks/useSummariseNow'
import { voiceLineOf } from '../voiceClient/voiceUi'
import { newConversationPath } from '../threadPaths'
import { ReadFailure, ShowAttention, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { ThreadNudgesContext } from '../hooks/useThreadNudges'
import { keepAndArchive } from '../hooks/keepAndArchive'
import { ThreadFailure } from './ThreadFailure'
import { voiceNudgeOf } from '../hooks/voiceNudge'
import { actionErrorText } from '../hooks/threadState'
import { closedRefusal } from './ClosedNotice'
import { AccessRefusal } from './AccessLine'
import { ConversationComposer } from './ConversationComposer'
import { ShownViewer } from './ShownViewer'
import { ConversationFilesContext, type ConversationFiles } from './conversationFiles'
import { useConversationOwner } from '../hooks/useConversationOwner'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import { conversationFileTarget, conversationTaskFileTarget } from './conversationFiles'
import type { ReplyView } from './ReplyBody'
import { ThreadMessages } from './ThreadMessages'
import { WorkBar } from './WorkBar'
import { RequestsContext, mayAnswer, type RequestsView } from './approvals/requestsContext'
import { stripRequests, WaitingStrip } from './approvals/WaitingStrip'
import { useConversationWorkflowRuns } from '../hooks/useConversationWorkflowRuns'
import { isRunActive } from './WorkflowRunRow'
import { ConversationTop } from './members/ConversationTop'
import { useMembership } from './members/useMembership'
import { ConversationHeaderTools } from './ConversationHeaderTools'
import { usePhotosAndFilesEntry } from './PhotosAndFiles'
import { useArtefactsEntry } from '../../artefacts/components/ConversationArtefacts'
import { AttachmentToolsProvider } from './AttachmentToolsProvider'
import { usePanelPlacement } from '../../dock/panelPlacement'
import { RenameConversationDialog } from './RenameConversationDialog'
import { LiveLine } from './LiveLine'
import { VoiceLine } from './VoiceLine'
import { ListenContext } from './ListenButton'
import { DeleteConversationDialog } from './DeleteConversationDialog'
import { writersById, type WorkContext } from './WorkContext'
import { saveToTask } from './SaveToTask'
import { UsedSkillOpenerContext, type UsedSkillRef } from '../../assets/conversation/usedSkillOpener'
import { UsedSkillPanel } from '../../assets/conversation/UsedSkillPanel'

/** What is going on in a conversation, for a view of it that shows only a sign (the dock's rail and pill). */
export interface ThreadActivity {
  /** Work or a reply under way. */
  working: boolean
  /** Requests waiting for the person's okay. */
  needYou: number
}

/**
 * One conversation: a header with the agent, the thread, and under it the message box — or, where the person
 * cannot write, the reason. Mount it keyed by the conversation's id. `listPath` is the place's list, where a new
 * conversation starts.
 */
export function ConversationThread({ conversationId, listPath, agentsById, onSeen, onActivity, onDeleted, onArchived }: {
  conversationId: string
  listPath: string
  /** A task's thread: the agents that may have answered in it, by id. */
  agentsById?: Record<string, ConversationAgentView>
  /** A task's thread: called with the newest message number the viewer has on screen. */
  onSeen?: (seq: number) => void
  /** Called with what is going on in it, and again whenever that changes. */
  onActivity?: (activity: ThreadActivity) => void
  /** Called once the person has deleted it, in place of going to `listPath`. */
  onDeleted?: () => void
  /** Called once the person has archived it, in place of going to `listPath`. */
  onArchived?: () => void
}) {
  const t = useConversationThread(conversationId)
  const workflowRuns = useConversationWorkflowRuns(conversationId)
  const newestSeq = t.messages.reduce((n, m) => Math.max(n, m.seq), 0)
  useEffect(() => { if (onSeen && newestSeq > 0) onSeen(newestSeq) }, [onSeen, newestSeq])
  const bar = workBar(t.activityRows)
  const working = bar.working > 0 || t.running
  useEffect(() => { onActivity?.({ working, needYou: bar.needYou }) }, [onActivity, working, bar.needYou])
  const view = t.view
  const { data: me } = useAuth()
  const root = useRef<HTMLDivElement>(null)
  const floating = useFloatingRoom()
  const canAct = !!view && view.canSpeak && view.status !== 'CLOSED'
  const myId = me?.id ?? null
  const parts = useConversationParts({ conversationId, myId, messages: t.messages, agent: view?.agent ?? null, people: view?.people, onLost: t.dropParts, onRemoved: t.dropAll, onChanged: () => void t.refreshForAccess() })
  const { answerApproval } = t
  const requests = useMemo<RequestsView>(() => ({
    rows: t.activityRows, loaded: t.activityLoaded, canAct, busy: t.answering, myId, people: view?.people,
    onAnswer: (id, answer, note) => void answerApproval(id, answer, note),
  }), [t.activityRows, t.activityLoaded, canAct, t.answering, myId, view?.people, answerApproval])
  // A request's card may be in this thread twice over (the dock and the page): look only inside this one.
  const showRequest = useCallback((operationId: string) => {
    const cards = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-approval]') ?? [])
    cards.find((el) => el.dataset.approval === operationId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const summary = useSummariseNow(conversationId)
  const panel = usePanelPlacement()
  const voiceCall = useVoiceCall()
  const [opened, setOpened] = useState<{ key: string; index: number } | null>(null)
  // A used skill opens where a shown part opens, in place of it. A chip's file opens in the file viewer, beside the chat.
  const [openedSkill, setOpenedSkill] = useState<UsedSkillRef | null>(null)
  const openSkill = useMemo(() => (ref: UsedSkillRef) => { setOpened(null); setOpenedSkill(ref) }, [])
  const { open: openInViewer } = useFileViewer()
  const failure = useFailureControls(t.messages, view, t.sendAgain, t.switchAccess)
  const owner = useConversationOwner(conversationId, view?.openedById)
  const { push, clear } = t.nudges
  const nudgeApi = useMemo(() => ({ push, clear }), [push, clear])
  const viewRead = useBackgroundRead(t.viewQuery, { what: 'The conversation' })
  const photos = usePhotosAndFilesEntry(conversationId, view?.people, me?.id ?? null)
  const artefacts = useArtefactsEntry(conversationId, !!view?.canSpeak)
  const membership = useMembership({ conversationId, title: view?.title ?? '', leadId: view?.agent?.id ?? null, isTask: view?.home === 'TASK', me: myId, agentConversation: view?.agentConversation === true, onLeft: () => { if (onDeleted) onDeleted(); else navigate(listPath) } })
  // The speaker under each answer shows only where text to speech works for the conversation's agent.
  const { data: replyVoice } = useQuery(getReplyVoice, { conversationId })
  const listen = useMemo(() => (replyVoice?.available ? { conversationId } : null), [replyVoice?.available, conversationId])
  const files = useMemo<ConversationFiles | null>(() => owner && {
    owner, placePath: listPath,
    onOpen: (ref) => { const t = conversationFileTarget(ref, listPath, conversationId); if (t) openInViewer(t) },
    onOpenTaskFile: (file) => { const t = conversationTaskFileTarget(file, conversationId); if (t) openInViewer(t) },
    conversationId,
    onOpenAttachment: a => openInViewer({ kind: 'attachment', conversationId, id: a.id, name: a.name, from: { kind: 'conversation', conversationId } }),
  }, [owner, listPath, openInViewer, conversationId])
  const inVoice = voiceCall.voice.conversationId === conversationId && voiceCall.voice.phase !== 'off'
  const voiceNudge = voiceNudgeOf(conversationId, voiceCall, view?.agent ?? null)
  // While voice speaks a reply, its text is laid out to the sentence being revealed and revealed a little ahead of the voice.
  const spoken = inVoice ? voiceCall.voice.reveal : null
  // Under the light model, the lines heard head the reply's bubble before hq stores them.
  const heading = inVoice ? voiceCall.voice.heading ?? null : null
  const reply = useMemo<ReplyView>(() => ({
    inVoice,
    textFor: (turnId, text) => replyTextOf({ reveal: spoken, heading }, turnId, text),
    limitFor: (turnId, text) => spokenReveal(spoken, turnId, text, REVEAL.leadMs / 1000, heading)?.layout ?? null,
    targetFor: (turnId, text) => spokenReveal(spoken, turnId, text, REVEAL.leadMs / 1000, heading)?.target ?? null,
    settledFor: (turnId, text) => headShown({ reveal: spoken, heading }, turnId, text),
    heading,
    onOpenPart: (key, index) => { setOpenedSkill(null); setOpened({ key, index }) },
  }), [inVoice, spoken, heading])

  if (t.removed) return <ReadFailure what="The conversation" final={REMOVED_WORDS} />
  // Data before error: a thread on screen stays when a re-read of it fails.
  if (!view && viewRead.failedWithoutData) return <>{viewRead.nudge}</>
  if (view && !t.loaded && t.loadError) {
    return isFinal(t.loadError)
      ? <ReadFailure what="The conversation" final={actionErrorText(t.loadError)} />
      : <ReadFailure what="The conversation" retry={t.retryLoad} />
  }
  if (!view || !t.loaded) return <p className="px-4 py-6 text-small text-text-muted">Loading…</p>

  const agent = view.agent
  const openedPart = opened ? shownPartOf(opened, t.stream, t.messages) : null
  // In a call, the line above the box says what the agent is doing, always; out of one, only while it works.
  const voiceLine = inVoice ? voiceLineOf(voiceCall.voice, t.running || !!t.stream) : null
  const closed = view.status === 'CLOSED'
  const work: WorkContext = {
    conversationId,
    myId,
    newConversationHref: newConversationPath(listPath, agent?.id ?? null),
    placePath: listPath,
    people: view.people,
    agentsById: writersById(agentsById, view),
    saveToTask: view.taskId && view.canSpeak ? saveToTask(view.taskId, push, clear, navigate) : undefined,
  }
  const tools = (
    <ConversationHeaderTools
      artefacts={artefacts.item}
      photosAndFiles={photos.item}
      onMembers={membership.members}
      membersCount={membership.header ? membership.header.others.length + 1 : undefined}
      onChangeHome={membership.changeHome}
      canDelete={membership.isAdmin ?? (myId !== null && view.openedById === myId)}
      onDelete={() => setDeleting(true)}
      onArchive={view.status === 'ACTIVE' ? () => void archive() : undefined}
      canRename={view.canSpeak && !closed && membership.isAdmin !== false}
      onRename={() => setRenaming(true)}
      canSummarise={view.canSpeak && !closed}
      summarising={summary.summarising || t.running}
      onSummarise={() => void summary.summarise()}
      keep={view.keep}
      onToggleKeep={(membership.isAdmin ?? (myId !== null && view.openedById === myId)) ? () => void toggleKeep() : undefined}
      runsHref={`/runs?conversation=${conversationId}`}
      panel={panel}
    />
  )
  const { toggleKeep, archive } = keepAndArchive({
    conversationId, keep: view.keep, push, clear, refetchView: t.refetchView,
    onArchived: () => { if (onArchived) onArchived(); else navigate(listPath) },
  })
  // What the running turn reports, for the line above the box: its steps, once it has taken one.
  const waiting = stripRequests(t.activityRows, (row) => mayAnswer(row, canAct))
  const liveSteps = t.steps && (!t.turnId || t.steps.turnId === t.turnId) ? t.steps : null
  return (
    <ConversationFilesContext.Provider value={files}>
    <PartsContext.Provider value={parts}>
    <ListenContext.Provider value={listen}>
    <UsedSkillOpenerContext.Provider value={openSkill}>
    <RequestsContext.Provider value={requests}>
    <ThreadNudgesContext.Provider value={nudgeApi}>
    <AttachmentToolsProvider conversationId={conversationId} openedById={view.openedById}>
    <div ref={root} className="flex h-full min-h-0">
    <div className="relative isolate flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <div className="shrink-0">
        <ConversationTop header={membership.header} title={view.title || ''} agent={agent} tools={tools} />
      </div>
      {artefacts.panel}
      {photos.panel}
      {membership.panel}

      <div className="relative flex min-h-0 flex-1 flex-col">
      <ThreadMessages
        floatingHeight={floating.height}
        floating={floating.element}
        messages={t.messages}
        waiting={t.waiting}
        stream={t.stream}
        running={t.running}
        turnId={t.turnId}
        turnSince={t.turnSince}
        steps={t.steps}
        agent={agent}
        hasMore={t.hasMore}
        loadingOlder={t.loadingOlder}
        onLoadOlder={(pressed) => void t.loadOlder(pressed)}
        busy={t.sending}
        onSendNow={(id) => void t.sendNow(id)}
        onCancel={(id) => void t.cancelWaiting(id)}
        work={work}
        reply={reply}
        onTryAgain={failure.onTryAgain}
        offer={failure.offer}
        listening={inVoice ? voiceCall.voice.partial : undefined}
        runs={workflowRuns.filter((r) => !isRunActive(r))}
        nudges={voiceNudge ? [...t.nudges.nudges, voiceNudge] : t.nudges.nudges}
        onNudgeAction={(n) => { if (n.key !== voiceNudge?.key) clear(n.key); n.retry?.() }}
        stale={viewRead.nudge}
        olderFailed={t.olderFailed}
        olderHeld={t.olderHeld}
        toEnd={inVoice && !!voiceCall.say}
        artefacts={artefacts.cards}
        bar={<>
          {summary.summarising && (
            <div role="status" data-testid="summarising" className="mx-auto flex w-full max-w-[720px] items-center gap-2 px-4 py-1 text-small text-text-secondary">
              <Loader2 size={12} aria-hidden className="shrink-0 text-text-muted motion-safe:animate-spin" />
              Summarising…
            </div>
          )}
          <WorkBar
            rows={t.activityRows}
            liveLines={t.liveLines}
            workflowRuns={workflowRuns.filter(isRunActive)}
            myId={myId} nameOf={parts.nameOf}
            actions={{
              canAct: view.canSpeak && !closed,
              busy: t.answering,
              onStop: (id) => void t.stopOperation(id),
            }}
          />
        </>}
      />

      {/* Show earlier messages pressed and not read: the dialog, whose Try again presses it again. */}
      <ShowAttention kind="alert" text={t.olderPressFailure} title="Earlier messages could not be read" retry={() => void t.loadOlder(true)} onClose={t.clearOlderPressFailure} />

      {/* The box floats: the thread runs under it and fades out above it. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10" data-testid="floating-box">
      <div aria-hidden className="absolute inset-x-0 -top-8 bottom-0 bg-gradient-to-t from-surface-1 from-70% to-transparent" />
      <div ref={floating.ref} className="pointer-events-auto relative mx-auto w-full max-w-[720px] [&_[data-testid=message-pill]]:shadow-pop">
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
            refusal={closedRefusal(view.status, view.closedReason, () => navigate(newConversationPath(listPath, agent?.id ?? null))) ?? undefined}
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
      </div>

      {renaming && <RenameConversationDialog conversationId={conversationId} title={view.title ?? ''} onClose={() => setRenaming(false)} />}

      {deleting && (
        <DeleteConversationDialog
          conversationId={conversationId}
          onClose={() => setDeleting(false)}
          onDeleted={() => { setDeleting(false); if (onDeleted) onDeleted(); else navigate(listPath) }}
          onArchive={async () => {
            await archiveConversation({ conversationId })
            if (onArchived) onArchived()
            else navigate(listPath)
          }}
        />
      )}
    </div>
    {openedPart && <ShownViewer part={openedPart} onClose={() => setOpened(null)} />}
    {openedSkill && <UsedSkillPanel conversationId={conversationId} skill={openedSkill} onClose={() => setOpenedSkill(null)} />}
    </div>
    </AttachmentToolsProvider>
    </ThreadNudgesContext.Provider>
    </RequestsContext.Provider>
    </UsedSkillOpenerContext.Provider>
    </ListenContext.Provider>
    </PartsContext.Provider>
    </ConversationFilesContext.Provider>
  )
}

/** The part a card opened, read from the reply as it stands now: still streaming, or in the record. */
function shownPartOf(
  opened: { key: string; index: number },
  stream: { turnId: string; text: string } | null,
  messages: ConversationMessageView[],
): ShownPart | null {
  const record = messages.find((m) => m.turnId === opened.key || m.id === opened.key)
  const text = stream?.turnId === opened.key ? stream.text : record?.kind === 'TEXT' ? record.body.text : ''
  const parts = splitShownParts(text).flatMap((s) => (s.kind === 'shown' ? [s.part] : []))
  return parts[opened.index] ?? null
}
