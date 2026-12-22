/**
 * One turn of the lead (conversation layer spec, Inference turn; models from one place): the model it talks on,
 * the authority it acts with, its context, then the model step by step — text streamed to the screens, a
 * step's tool calls run together through the tool adapter under the wait limit (stepTools.ts) — and one AGENT
 * message committed at its end, keeping the reply's steps (replySteps.ts). A reply that runs long carries on in
 * the background, started by hq itself (moveToBackground.ts).
 *
 * A failed turn keeps what it wrote and says why, in words a person can act on. A stopped one keeps what was
 * streamed, marked interrupted. A turn that lost the lock — recovery gave it up for dead — writes nothing.
 * A spoken message the model judged unfinished is held (keepListening.ts): the turn ends with nothing said. A reply's
 * `[tone: …]` tag, asked for with Tone on, is taken out as it streams (lead/toneTag.ts).
 * The lock itself is the caller's (scheduler.ts): this runs a turn already claimed.
 */
import {
  ModelCallError,
  type AppendMessage,
  type LeadMessage,
  type ResolvedAccess,
  type LeadToolCall,
} from '../contract'
import { isEncouragement, withoutEncouragementLine } from '../../shared/conversations/shownParts'
import type { TurnEnd } from './turnRecord'
import { turnLogLine } from './observability'
import { endsReply } from '../memory/usedMemory'
import { createStepLog, type StepCall, type StepLog } from './replySteps'
import { claimsStart, NO_START_CALL, onlyStartedWork, STARTS_WORK, startedLine } from './startedWords'
import { runStepTools } from './stepTools'
import { ignoringKeepListening } from './keepListening'
import { calledName, unwrapUseTool } from '../tools/foldedTools'
import { KEEP_LISTENING, canHold, heldNote, readLeadStep, reasoningFor } from '../lead/voiceLogic'
import {
  MOVED_TO_BACKGROUND, STOPPED_WITHOUT_ANSWER, canStartWork, moveToBackground, stepMode, toolChoiceFor, wordsNote,
  type StepMode,
} from './moveToBackground'
import { withClock } from './clock'
import { costedToTurn } from '../../billing/sources/hqCalls'
import { WHOLE } from '../members/parts'
import { toolsForPart } from './partTools'
import { forgetTurnPlaces, noteTurnPlaces } from './turnPlaces'
import type { ErrorKind, RunningTurn, TurnDeps, TurnOutcome } from './turnTypes'
import { add, ZERO } from './turnUsage'
import { forModel, reasonOf } from './outcomeWords'

export type { OperationLine, RunningTurn, StopReason, TurnDeps, TurnOutcome } from './turnTypes'

export const NO_AGENT = "This conversation's agent no longer exists. Start a new conversation to keep going."
export const SOMETHING_WENT_WRONG = 'Something went wrong while writing this reply. Send your message again to retry.'

export async function runTurn(deps: TurnDeps, turn: RunningTurn): Promise<TurnOutcome> {
  const { claimed, signal } = turn
  const { conversation, turnId } = claimed
  const conversationId = conversation.id
  let text = ''
  let usage = ZERO
  // What the last model call sent: the context's size, which the next turn's marks read.
  let contextTokens = 0
  let firstTokenAt: Date | null = null
  let model: string | null = conversation.talkingModel
  /** The access the turn talks on, once resolved: the title is named on it too. */
  let talkedOn: ResolvedAccess | null = null
  /** The model the reply is written on, as its body says it. */
  let answeredOn: { model?: string } = {}
  let log: StepLog | null = null
  // Voice speaks and hears the main part only: a channel's reply is never spoken to whoever holds voice.
  const speech = claimed.channelId ? null : deps.voice?.begin(claimed) ?? null
  // The reply's source places (adr-0206): its context's and what its tools read, found by hq, never by the agent.
  const placesRead = new Set<string>()

  deps.events.turn({ conversationId, turnId, state: 'RUNNING' })

  // The part this turn answers in: everything it writes of its own goes there (a card of an operation goes where hq
  // routed the operation, store/messages.ts).
  const channelId = claimed.channelId ?? null
  const inPart = <T extends Parameters<AppendMessage>[0]>(input: T): T => (channelId && !input.operationId ? { ...input, channelId } : input)

  async function commit(input: Parameters<AppendMessage>[0]) {
    const { message, line } = await deps.appendMessage(inPart(input))
    deps.events.message(conversationId, message)
    if (line) deps.events.message(conversationId, line)
    return message
  }

  async function end(state: TurnEnd, error: string | null, errorKind: ErrorKind = null): Promise<TurnOutcome> {
    // What the person heard, when they spoke over the reply: the record keeps only that.
    const said: { text: string; interrupted: boolean; withdrawn?: boolean } = speech?.end(state, text) ?? { text, interrupted: state === 'CANCELLED' }
    let written: string | null = null
    try {
      return await record(state, error, errorKind, said, id => { written = id })
    } finally {
      forgetTurnPlaces(turnId)
      // An interruption that reached the voice after `end` cuts this message once it is written.
      speech?.written(written)
    }
  }

  async function record(
    state: TurnEnd, error: string | null, errorKind: ErrorKind, said: { text: string; interrupted: boolean; withdrawn?: boolean },
    wrote: (messageId: string) => void,
  ): Promise<TurnOutcome> {
    // A reply that only asks the person to go on is marked as one, its mark left out (Orchestration §5).
    const encouragement = isEncouragement(said.text)
    text = encouragement ? withoutEncouragementLine(said.text) : said.text
    if (signal.reason === 'lost') return { state: 'FAILED', error: 'lost', text }
    const at = deps.now()
    if (!(await deps.record.finish(turnId, { state, usage, contextTokens, error, errorKind, at }))) return { state, error, text }
    const agentId = conversation.agentId
    const thinking = log?.thinking()
    const kept = { ...(thinking ? { thinking } : {}), ...answeredOn }
    if (signal.reason === 'withheld') {
      // Nothing of it is written: its words drew on what its new readers may not see.
    } else if (state === 'FAILED') {
      await commit({ conversationId, role: 'AGENT', kind: 'FAILED', body: { reason: error!, ...(text ? { partialText: text } : {}), ...kept }, agentId, turnId, alsoFrom: [...placesRead], onlyFrom: true })
    } else if (text || state === 'CANCELLED') {
      // A reply the person stopped before it said anything is still kept, empty and marked interrupted, so they
      // see their stop took effect (walkthrough finding 39) and what it had started stays in its record.
      const { message, line } = await deps.appendMessage(inPart({
        conversationId, role: 'AGENT', kind: 'TEXT', body: { text, ...kept }, agentId, turnId, ...(encouragement && { encouragement }),
        alsoFrom: [...placesRead], onlyFrom: true,
      }))
      if (line) deps.events.message(conversationId, line)
      wrote(message.id)
      const marks = { interrupted: true, ...(said.withdrawn && { withdrawn: true }) }
      deps.events.message(conversationId, said.interrupted ? await deps.updateMessage(message.id, marks) : message)
    }
    // An untitled conversation is named from its first reply, after it, so the reply never waits for it.
    // Only from the main conversation: a channel's words never name the conversation everyone is shown.
    if (state === 'COMPLETED' && claimed.trigger === 'MESSAGE' && text && talkedOn && !channelId) {
      void deps.titleConversation?.(conversationId, talkedOn, text, turnId).catch(err => deps.logError(`Could not title conversation ${conversationId}`, err))
    }
    deps.events.turn({ conversationId, turnId, state, ...(error ? { error } : {}) })
    deps.log(turnLogLine({ turnId, conversationId, state, model, usage, queuedAt: claimed.queuedAt, lastQueuedAt: claimed.lastQueuedAt, startedAt: claimed.startedAt, firstTokenAt, endedAt: at }))
    return { state, error, text }
  }

  async function keepOpen(operationId: string, title: string, boundaryName: string | undefined, sourceSeq?: number) {
    if (!deps.ledger) return
    const text = boundaryName ? `${title} (in ${boundaryName})` : title
    await deps.ledger.record(conversationId, { kind: 'open-operation', text, operationId, ...(sourceSeq !== undefined ? { sourceSeq } : {}) })
      .catch(err => deps.logError(`Could not keep operation ${operationId} in the ledger`, err))
  }

  function stream(piece: string) {
    if (!firstTokenAt) {
      firstTokenAt = deps.now()
      void deps.record.firstToken(turnId, firstTokenAt).catch(err => deps.logError(`Could not record turn ${turnId}'s first token`, err))
    }
    deps.events.delta({ conversationId, turnId, offset: text.length, text: piece })
    text += piece
    turn.onText(text)
    speech?.text(text)
  }

  try {
    const agentId = conversation.agentId
    if (!agentId) return await end('FAILED', NO_AGENT)

    const resolved = await deps.resolveAccess(conversation, claimed.actingUserId)
    if (!resolved.access) return await end('FAILED', resolved.problem ?? 'There is no model to talk on here.')
    const access = costedToTurn(resolved.access, turnId)
    talkedOn = access
    model = access.model
    const label = await deps.answerModel?.(conversation, access).catch(() => null)
    if (label) answeredOn = { model: label }
    // The first turn fixes the model, and says once when it is not the default it would have had.
    const firstToFix = !conversation.talkingModel && (await deps.fixTalkingAccess(conversationId, access))
    if (resolved.notice && firstToFix) {
      await commit({ conversationId, role: 'PLATFORM', kind: 'NOTICE', body: { text: resolved.notice } })
    }
    await deps.record.setAccess(turnId, access)

    const minted = await deps.mint({
      conversation, turnId, agentId, actingUserId: claimed.actingUserId, trigger: claimed.trigger,
      ...(claimed.continuationDepth !== undefined ? { continuationDepth: claimed.continuationDepth } : {}),
      ...(claimed.reportForUserId ? { reportForUserId: claimed.reportForUserId } : {}),
    })
    const capability = channelId ? { ...minted, channelId } : minted
    // The turn is built for one part: its context is read through this filter, and so is every tool's answer.
    const part = (await deps.part?.(conversation, channelId)) ?? WHOLE
    const partTools = toolsForPart(deps.tools, part)
    // Each part is compacted on its own: a channel's turn folds only its channel (long/compactor.ts).
    const compaction = channelId
      ? await deps.compactAtStart?.(conversationId, access, claimed.inputIds, signal, channelId)
      : await deps.compactAtStart?.(conversationId, access, claimed.inputIds, signal)
    if (compaction) usage = add(usage, compaction)
    // The area lines name what the turn finds by search, so the instructions wait for its tools.
    const [tools, foldedTools] = await Promise.all([partTools.toolsFor(capability), partTools.foldedFor?.(capability) ?? []])
    const context = await deps.context(conversation, agentId, claimed, foldedTools, ...(part.all ? [] : [part]))
    // None of what this turn was to answer may be given to an agent in its part: nothing is said.
    if (!part.all && (context.readIds ?? []).every(id => !claimed.inputIds.includes(id))) return await end('COMPLETED', null)
    for (const place of context.sourcePlaces ?? []) placesRead.add(place)
    noteTurnPlaces(turnId, placesRead)
    const person = claimed.actingUserId ?? capability.readerUserId ?? null
    const clock = await deps.clock?.(person)
    const timezone = person && deps.timezone ? await deps.timezone(person) : null
    const messages: LeadMessage[] = clock ? withClock(context.messages, clock, context.cacheAfterMessage) : [...context.messages]
    // Pictures only of the messages the turn was given: one its part may not read brings no picture either.
    const given = part.all ? claimed.inputIds : claimed.inputIds.filter(id => (context.readIds ?? []).includes(id))
    const pictures = deps.pictures?.(conversation, access, given, part) ?? null
    await pictures?.give(messages)
    const from = deps.now()
    const stepLog = createStepLog({
      from, now: deps.now, timezone, ...(deps.stepNames ? { names: deps.stepNames } : {}),
      emit(steps, elapsedMs) {
        deps.events.steps?.({ conversationId, turnId, elapsedMs, steps })
        turn.onSteps?.({ from, steps })
      },
    })
    log = stepLog
    // Only a person's ask can be carried on: a turn that presents cards has no words of theirs to brief with.
    const background = claimed.trigger === 'MESSAGE' && canStartWork(tools) ? deps.background : undefined
    let canMove = background !== undefined
    const found: StepCall[] = []
    let mode: StepMode = 'free'
    // Words that said work started with no call that started any get one more step to make it (finding 38).
    let checkedClaim = !tools.some(t => STARTS_WORK.has(t.name))
    const claimedWithoutCall = (stepText: string, step: number) => {
      if (checkedClaim || step + 1 >= deps.maxSteps || !claimsStart(stepText)) return false
      checkedClaim = true
      return !found.some(d => STARTS_WORK.has(d.call.name) && (d.outcome.status === 'accepted' || d.outcome.status === 'waitingApproval'))
    }

    const stepTools = ignoringKeepListening(partTools)
    async function runStep(calls: LeadToolCall[], askedAt: Date): Promise<StepCall[]> {
      await stepLog.begin(calls, askedAt)
      const done = await runStepTools({
        tools: stepTools, capability, waitLimitMs: deps.waitLimitMs, signal, mailbox: deps.mailbox, now: deps.now, log: deps.log,
        hasOperationStarted: deps.hasOperationStarted, operationLine: deps.operationLine,
        async started(operationId, title, line) {
          const body = {
            title,
            ...(line?.boundaryName ? { boundaryName: line.boundaryName } : {}),
            ...(line?.startsAt ? { startsAt: line.startsAt.toISOString() } : {}),
          }
          const message = await commit({ conversationId, role: 'AGENT', kind: 'OPERATION_STARTED', body, agentId, turnId, operationId })
          // A task set for a time is done once set: nothing is open, and nothing is live on the screens.
          if (line?.startsAt) return
          await keepOpen(operationId, title, line?.boundaryName, message.seq)
          deps.events.operation({ conversationId, operationId, state: line?.state ?? 'RUNNING', title, ...(line ? { outstanding: line.outstanding } : {}) })
        },
        waiting: (operationId, title, boundaryName) => keepOpen(operationId, title, boundaryName),
      }, calls)
      await stepLog.finish(done)
      for (const { outcome } of done) if (outcome.status === 'done') for (const place of outcome.sourcePlaces ?? []) placesRead.add(place)
      noteTurnPlaces(turnId, placesRead)
      found.push(...done)
      return done
    }

    for (let step = 0; step < deps.maxSteps; step++) {
      mode = stepMode({ step, maxSteps: deps.maxSteps, lookups: stepLog.count(), moveAfter: deps.moveAfterSteps, canMove })
      if (mode === 'words' && step > 0) messages.push(wordsNote())
      const askedAt = deps.now()
      const toolChoice = toolChoiceFor(mode)
      const quick = reasoningFor({ heard: speech !== null, spokenMessage: context.spokenMessage === true, step })
      const events = deps.model.stream({
        access, system: context.system, messages, cacheAfterMessage: context.cacheAfterMessage, tools,
        ...(toolChoice ? { toolChoice } : {}), ...quick, cacheKey: conversationId, signal,
      })
      // The lead's voice logic reads the step: a keep_listening call that holds the turn stops what is streamed.
      const reading = readLeadStep({
        spokenMessage: context.spokenMessage === true, mayHold: () => canHold(found), replied: () => text, stream,
        hold: () => speech?.hold(),
        // The reply's tone is its first tag's, read before any of its words; a later step's tag is only taken out.
        ...(context.toneTag && { toneTag: tone => { if (!text.trim()) speech?.tone?.(tone) } }),
        finish(event) {
          usage = add(usage, event.usage)
          contextTokens = event.usage.inputTokens + event.usage.cacheReadTokens + event.usage.cacheWriteTokens
        },
      })
      try {
        for await (const event of events) reading.take(event)
      } catch (err) {
        const partial = reading.result()
        // A provider that refused the pictures before answering: the same step again, the files named in the words.
        if (!pictures?.refused(err) || partial.text !== '' || partial.calls.length > 0) throw err
        await pictures.withdraw(messages)
        step--
        continue
      }
      const { text: stepText, calls: called, held } = reading.result()
      // A use_tool call is the call of the tool it names from here on: its steps, its lines and its records.
      const calls = called.map(unwrapUseTool)
      if (held) {
        // Words written before the call broke the rule: they are withdrawn with the rest, and nothing is said.
        deps.log(`turn ${turnId} held by ${KEEP_LISTENING}: ${heldNote(held, calls, text)}`)
        text = ''
        return await end('COMPLETED', null)
      }
      // The step's words are all written: its last sentence is spoken now, not after its tools and the next step.
      if (stepText.trim()) speech?.text(text, true)
      if (calls.length === 0 && mode !== 'words' && claimedWithoutCall(stepText, step)) {
        messages.push({ role: 'assistant', content: stepText }, { role: 'user', content: NO_START_CALL })
        continue
      }
      // A words-only step that asks for tools anyway is not followed: the reply ends with what it said.
      if (calls.length === 0 || mode === 'words') break
      // Past the lookups a reply may take, more tools are hq's to start in the background, not run here; work the
      // model starts itself runs as asked.
      if (mode === 'move' && background && !calls.every(c => STARTS_WORK.has(c.name))) {
        const moved = await moveToBackground({
          capability, inputIds: given, found, sources: background, runStep: calls => runStep(calls, deps.now()),
        })
        if (signal.aborted) throw new ModelCallError('cancelled', 'The reply was stopped.')
        if (moved) {
          if (text && !text.endsWith('\n')) stream('\n\n')
          stream(MOVED_TO_BACKGROUND)
          return await end('COMPLETED', null)
        }
        canMove = false
        if (stepText) messages.push({ role: 'assistant', content: stepText })
        continue
      }
      messages.push({ role: 'assistant', content: stepText, toolCalls: called })
      const done = await runStep(calls, askedAt)
      for (const { call, outcome } of done) messages.push({ role: 'tool', toolCallId: call.id, toolName: calledName(call), result: forModel(outcome) })
      if (signal.aborted) throw new ModelCallError('cancelled', 'The reply was stopped.')
      // The reply's last words came with only used_memory, or the step only started work: nothing is left to say.
      if (endsReply(stepText, calls)) {
        if (!claimedWithoutCall(stepText, step)) break
        messages.push({ role: 'user', content: NO_START_CALL })
        continue
      }
      if (onlyStartedWork(done)) {
        // The agent says what it started in the same step; when it wrote nothing there, hq says it in its voice.
        if (!stepText.trim()) {
          if (text && !text.endsWith('\n')) stream('\n\n')
          stream(startedLine(done, timezone))
        }
        break
      }
    }
    // A reply that had to stop never ends without a word, whatever the last call gave.
    if (mode === 'words' && !text.trim()) stream(STOPPED_WITHOUT_ANSWER)
    return await end('COMPLETED', null)
  } catch (err) {
    if (signal.aborted || (err instanceof ModelCallError && err.kind === 'cancelled')) return end('CANCELLED', null)
    const reason = reasonOf(err)
    if (!reason) deps.logError(`Turn ${turnId} of conversation ${conversationId} failed`, err)
    return end('FAILED', reason ?? SOMETHING_WENT_WRONG, err instanceof ModelCallError ? err.kind : null)
  }
}
