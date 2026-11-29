import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useAuth } from 'wasp/client/auth'
import { useAction, useQuery, getModelChoices, setConversationModel } from 'wasp/client/operations'
import { Camera, ImagePlus } from 'lucide-react'
import { SHARED_KINDS_WORDS, SHARED_PICKER_ACCEPT, type AttachmentView, type ConversationPartRef, type PickedSkill } from '@agenthix/core'
import type { ConversationView } from '../../shared/conversations/protocol'
import { useVoiceCall } from '../../shared/providers/VoiceCallProvider'
import { speakerOf, voiceHere } from '../voiceClient/voiceUi'
import { microphonePossible } from '../../shared/securePage'
import { ConversationModelPicker } from './ConversationModelPicker'
import { MessageBox } from './MessageBox'
import type { PlusItem } from './composerPlus'
import { useSharedFiles } from '../hooks/useSharedFiles'
import { uploadAttachment } from '../../shared/files/streamUpload'
import type { Refusal } from '@agenthix/ui/primitives'
import { actionErrorText } from '../hooks/threadState'
import { ThreadFailure } from './ThreadFailure'
import { SharedTray, type TextOnlyWarning } from './SharedTray'
import { textOnlyModel } from './sharedWarning'
import { SuggestedPrompts } from '../../demo/lead/SuggestedPrompts'
import { useSuggestedPrompts } from '../../demo/lead/useSuggestedPrompts'
import { DEMO_CONTROL, useDemo } from '../../demo/useDemo'
import { DemoVoicePanel } from './DemoVoicePanel'
import { useCommentTray } from '../../comments/commentTray'
import { TrayComments } from '../../comments/components/TrayComments'
import { FilesNoticeTray } from './FilesNoticeTray'
import { ReadersLine, ToChoice, useTrayPart } from './parts/ToChoice'
import { useParts } from './parts/useConversationParts'
import { MESSAGE_EVERYONE, sendRef } from './parts/partsWords'
import { MENTION_TO_STEP_IN } from './agentConversations/agentConversationWords'
import { uploadPlace } from './parts/uploadPlace'

/** A phone or tablet, whose camera ＋ can open; a pointer that hovers has none to offer. */
const hasCamera = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true

/**
 * The message box of a conversation with voice wired in: the model is its own chip beside the plus (which holds
 * what `plusItems` gives it, and is hidden with none), the right button starts
 * voice or stops a reply, and while voice is on here the box shows mute and End (the call bar above it says the
 * call is about to end; why voice ended is a line in the thread). A message not sent stays in the box, "Not sent". ＋ adds a photo or file (and takes a photo on a phone); pasting or
 * dropping one onto the box adds it too. Each is kept in the conversation's place when Send is pressed, then sent with
 * the message; a model known to read text only is named as soon as a picture is added, with a switch.
 */
export function ConversationComposer({ conversationId, view, running, sending, onSend, onStop, plusItems, refusal, notSent }: {
  conversationId: string
  view: ConversationView
  running: boolean
  sending: boolean
  /** `comments`: the ids of the comments in the tray, sent with the message (comments spec section 6). */
  onSend: (text: string, skill?: PickedSkill, shared?: AttachmentView[], comments?: string[], to?: ConversationPartRef) => Promise<boolean>
  onStop: () => Promise<unknown>
  /** What the plus can add; a feature that adds to the box passes its items here. */
  plusItems?: PlusItem[]
  /** The box cannot be written in now: greyed, with the reason (a closed conversation, no access). */
  refusal?: Refusal
  /** Why the message in the box was not sent. */
  notSent?: string | null
}) {
  const { data: me } = useAuth()
  const { voice, start, end, toggleMute, stopSpeaking, prepare, runtime } = useVoiceCall()
  const agent = view.agent
  const inVoice = voice.conversationId === conversationId && voice.phase !== 'off'
  const holder = view.voice.holderId
  const heldByOther = holder !== null && holder !== (me?.id ?? null)
  // The demo's voice plays recorded lines: it needs no microphone, so no secure page.
  const demo = useDemo()
  const here = voiceHere(view.voice, demo.on || microphonePossible())
  // A tap on the raised hand is the person's invitation; the hand-raise decides what follows.
  const invite = () => { const rt = runtime(); rt?.publish({ kind: 'person.tap', target: 'hand-raise', t: rt.now() }) }

  // Only the full-screen view's pinned chat gives a tray of comments; every other box has none.
  const commentTray = useCommentTray()
  const trayComments = commentTray?.comments ?? []
  // A shared conversation's parts: comments in the tray decide where the message goes, else *To:* does.
  const parts = useParts()
  const trayPart = useTrayPart(trayComments.map(c => c.id))
  const part = trayPart ?? parts?.to ?? null
  const channel = uploadPlace(part, me?.id ?? null)
  const shared = useSharedFiles(conversationId, (id, file, opts) => uploadAttachment(id, file, { ...opts, ...(channel ? { channel } : {}) }))
  // What was typed for a part the person can no longer read goes with it.
  const draftKey = parts?.draftKey ?? 0
  useEffect(() => { if (draftKey > 0) { shared.clear(); commentTray?.clear() } }, [draftKey])
  const { data: choices } = useQuery(getModelChoices, { conversationId })
  const changeModel = useAction(setConversationModel)
  const pickFile = useRef<HTMLInputElement>(null)
  const takePhoto = useRef<HTMLInputElement>(null)
  const textOnly = textOnlyModel(choices)
  const [switchError, setSwitchError] = useState<string | null>(null)
  // The demo's suggestions (ADR-0186), a compact row once the person has said something here; none outside the demo.
  const prompts = useSuggestedPrompts(agent?.handle)
  const [spoke, setSpoke] = useState(false)
  const spoken = spoke || view.people.some(p => p.id === me?.id)
  const switchModel = (model: string) => {
    setSwitchError(null)
    void changeModel({ conversationId, model }).catch((err: unknown) => setSwitchError(actionErrorText(err, 'Could not change the model')))
  }
  const warning: TextOnlyWarning | null = textOnly && {
    modelLabel: textOnly.model.label,
    agentName: agent?.name ?? 'The agent',
    switchTo: textOnly.switchTo && {
      label: textOnly.switchTo.label,
      onSwitch: () => switchModel(textOnly.switchTo!.value),
    },
  }
  const items: PlusItem[] = [
    { id: 'shared-file', label: 'Photo or file', hint: SHARED_KINDS_WORDS, icon: <ImagePlus size={16} />, onSelect: () => pickFile.current?.click() },
    ...(hasCamera() ? [{ id: 'shared-photo', label: 'Take a photo', icon: <Camera size={16} />, onSelect: () => takePhoto.current?.click() }] : []),
    ...(plusItems ?? []),
  ]
  // The files are kept first, each once; the message waits for them, and keeps its text and tray when one can't be.
  const send = async (text: string, skill?: PickedSkill): Promise<boolean> => {
    const files = shared.items.length > 0 ? await shared.keepAll() : []
    if (files === null) return false
    const ids = trayComments.map(c => c.id)
    const to = ids.length > 0 ? undefined : sendRef(parts?.to ?? null)
    const ok = ids.length > 0 ? await onSend(text, skill, files, ids) : to ? await onSend(text, skill, files, [], to) : await onSend(text, skill, files)
    if (ok) { shared.clear(); commentTray?.clear(); setSpoke(true) }
    return ok
  }
  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    shared.add([...(e.currentTarget.files ?? [])])
    e.currentTarget.value = ''
  }

  return (
    <>
      <ThreadFailure text={switchError} title="The model was not changed"
        retry={textOnly?.switchTo ? () => switchModel(textOnly.switchTo!.value) : undefined} onClose={() => setSwitchError(null)} />
      <input ref={pickFile} type="file" multiple accept={SHARED_PICKER_ACCEPT} hidden onChange={picked} data-testid="shared-picker" />
      <input ref={takePhoto} type="file" accept="image/*" capture="environment" hidden onChange={picked} />
      {inVoice && demo.on && <DemoVoicePanel agentHandle={agent?.handle} agentName={agent?.name} running={running} />}
      {/* The text suggestions sit above the box; in the demo's voice only the voice lines show. */}
      {!refusal && !(inVoice && demo.on) && <SuggestedPrompts prompts={prompts} compact={spoken} disabled={running || sending} onPick={text => void send(text)} />}
      <MessageBox
        key={draftKey}
        to={<ToChoice fixed={trayPart} />}
        under={<ReadersLine fixed={trayPart} />}
        agentId={agent?.id}
        conversationId={conversationId}
        takesMentions
        takesSkills
        placeholder={view.agentConversation ? MENTION_TO_STEP_IN : parts?.choose && part?.kind === 'main' ? MESSAGE_EVERYONE : agent ? `Message ${agent.name}…` : 'Write a message…'}
        running={running}
        // In a conversation more than one person is in, Send waits until where it goes is known.
        sending={sending || shared.keeping || !!parts?.sendHeld}
        onSend={send}
        // A reply being spoken stops like the person speaking over it; otherwise the turn itself is stopped.
        onStop={() => { if (!stopSpeaking()) void onStop() }}
        plusItems={items}
        tray={<>{commentTray && <TrayComments tray={commentTray} conversationId={conversationId} />}<FilesNoticeTray conversationId={conversationId} hasFiles={shared.items.length > 0} /><SharedTray shared={shared} textOnly={warning} /></>}
        onFiles={shared.add}
        hasShared={shared.items.length > 0 || trayComments.length > 0}
        refusal={refusal}
        // The demo listens to nothing: Dictate is refused, so the browser never asks for the microphone.
        dictateRefusal={demo.on ? DEMO_CONTROL : undefined}
        notSent={notSent ?? shared.items.find(i => i.state === 'failed')?.error}
        model={<ConversationModelPicker conversationId={conversationId} model={view.talkingModel} above />}
        voice={{
          available: here.available,
          reason: here.reason,
          heldByOther,
          inVoice,
          speaker: speakerOf(voice),
          muted: voice.muted,
          onStart: () => start(conversationId, agent ? { id: agent.id, handle: agent.handle, name: agent.name, avatarUrl: agent.avatarUrl } : null),
          onPrepare: () => prepare(agent?.id, conversationId),
          onEnd: end,
          onMute: toggleMute,
          handRaised: inVoice && voice.handRaise ? { agentName: agent?.name, onInvite: invite } : null,
        }}
      />
    </>
  )
}
