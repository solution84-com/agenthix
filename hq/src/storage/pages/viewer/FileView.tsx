import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from 'wasp/client/auth'
import { getConversation, getTaskConversation, useQuery } from 'wasp/client/operations'
import type { ConversationMessageEvent } from '@agenthix/core'
import { fileKindLabel } from '@agenthix/ui/files'
import { PinnedChat } from '../../../artefacts/components/PinnedChat'
import { chatLeftOpen, rememberChat } from '../../../artefacts/components/viewBarParts'
import { useArtefactEvents } from '../../../artefacts/hooks/useArtefactEvents'
import { canvasPlaceOf, SPACE_REF, type PlaceRef } from '../../../dock/startPlace'
import type { ConversationView } from '../../../shared/conversations/protocol'
import { FileBar } from './FileBar'
import { TalkAboutFile } from './TalkAboutFile'
import type { ViewerTarget } from './viewerAddress'
import { ViewerFile } from './ViewerFile'
import { commentTargetOf } from '../../../comments/commentWords'
import { CommentTrayContext } from '../../../comments/commentTray'
import { useCommentsView } from '../../../comments/hooks/useCommentsView'
import { AttachmentToolsProvider } from '../../../conversations/components/AttachmentToolsProvider'
import { useAttachmentBar } from './attachmentBar'
import { useFocusChatBox } from './useFocusChatBox'

export type FileTargetInView = Exclude<ViewerTarget, { kind: 'artefact' | 'placeArtefact' }>

/**
 * The frame's own header is left out under the view's bar, which carries the name, where it lives, when it changed and
 * the actions; the facts line (kind, size, how much is shown) and every state the frame words stay its own.
 */
const BARE_FRAME = '[&_[data-testid=file-frame-header]]:hidden'

/** The conversation Chat opens without asking (artefacts spec section 6): the one the file was opened from, by its id. */
export function conversationOfTarget(target: FileTargetInView): string | null {
  if (target.kind === 'attachment') return target.conversationId
  return target.from.kind === 'conversation' ? target.from.conversationId ?? null : null
}

/** Where a new conversation about the file starts: the file's place. */
function placeOfTarget(target: FileTargetInView): PlaceRef {
  if (target.kind === 'attachment' || !target.placePath) return SPACE_REF
  return canvasPlaceOf(target.placePath)
}

/**
 * A file opened from somewhere other than where it lives, in the same full-screen view as an artefact (artefacts spec
 * section 6, the reference's 01 C): the same bar with a file's actions, the file drawn by its renderer, and Chat
 * pinned to the conversation it came from — a chip's or an attachment's conversation, a task's conversation — or, with
 * none, *Talk about <file> in…*. Opened from a conversation, the panel starts as the person left it last; from
 * anywhere else, closed. While it is closed, Chat counts the messages written meanwhile.
 */
export function FileView(props: FileViewProps) {
  // An attachment's ⋯ copies through its conversation's tools, as on its message, so a failure is said the same way.
  if (props.target.kind === 'attachment') {
    return <AttachmentToolsProvider conversationId={props.target.conversationId}><FileViewBody {...props} /></AttachmentToolsProvider>
  }
  return <FileViewBody {...props} />
}

type FileViewProps = {
  target: FileTargetInView
  phone: boolean
  onClose: () => void
  onOpen: (target: ViewerTarget) => void
}

function FileViewBody({ target, phone, onClose, onOpen }: FileViewProps) {
  const { data: me } = useAuth()
  const named = conversationOfTarget(target)
  const taskId = !named && target.from.kind === 'task' ? target.from.taskId ?? null : null
  const { data: task } = useQuery(getTaskConversation, taskId ? { taskId } : undefined, { enabled: !!taskId })
  const [chosen, setChosen] = useState<string | null>(null)
  const conversationId = named ?? (task?.conversation?.id as string | undefined) ?? chosen
  const { data: conversation } = useQuery(getConversation, { conversationId: conversationId ?? '' }, { enabled: !!conversationId })
  const fromConversation = target.kind === 'attachment' || target.from.kind === 'conversation'
  const [initialMode] = useState(() => (target.kind === 'file' && target.panel === 'comments' ? 'comments' as const : fromConversation && chatLeftOpen() ? 'chat' as const : null))
  const file = commentTargetOf(target)
  const comments = useCommentsView({ file, phone, initialMode, initialComment: target.comment })
  const { mode, setMode } = comments
  const [unseen, setUnseen] = useState(0)

  const modeNow = useRef(mode)
  modeNow.current = mode
  const onMessage = useCallback((e: ConversationMessageEvent) => {
    if (modeNow.current === 'chat') return
    if (e.message.role === 'PERSON' && e.message.authorId === me?.id) return
    setUnseen(n => n + 1)
  }, [me?.id])
  const ignore = useCallback(() => {}, [])
  useArtefactEvents(conversationId, ignore, onMessage)

  const toggleChat = () => {
    const next = mode === 'chat' ? null : 'chat'
    setMode(next)
    if (next === 'chat') setUnseen(0)
    // Only a conversation's own file remembers it, as an artefact opened from its conversation does.
    if (fromConversation) rememberChat(next === 'chat')
  }

  const writeInChat = useFocusChatBox()
  // Message <agent>… opens Chat on the attachment's conversation, its box ready to write in.
  const messageAgent = () => {
    if (mode !== 'chat') toggleChat()
    writeInChat()
  }
  const attachment = useAttachmentBar(target, conversation as ConversationView | undefined, me?.id ?? null, messageAgent)

  const escapeComments = useRef(comments.escape)
  escapeComments.current = comments.escape
  // Escape closes the view, unless something open over it takes the key first (a menu, a dialog, the chat's own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) return
      if (e.target instanceof Element && e.target.closest('[data-testid="pinned-chat"], [data-testid="talk-about-file"]')) return
      if (escapeComments.current()) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const name = target.kind === 'attachment' ? target.name : (target.ref.space === 'artefact' ? target.ref.name : target.ref.path).split('/').pop() ?? ''

  return (
    <ViewerFile
      target={target}
      back={{ label: 'Close', onBack: onClose }}
      onOpen={onOpen}
      commentsFor={comments.frameFor}
      inView={(actions, body) => (
        <div className="flex h-full min-h-0 flex-col" data-testid="file-view">
          <FileBar
            name={actions.facts?.name ?? name}
            badge={actions.facts ? `File · ${fileKindLabel(actions.facts)}` : 'File'}
            where={actions.where}
            changedAt={actions.changedAt}
            added={attachment.added}
            downloadLink={actions.downloadLink}
            chat={{ on: mode === 'chat', count: unseen, onToggle: toggleChat }}
            comments={comments.available ? { on: mode === 'comments', count: comments.count, onToggle: comments.toggleComments } : undefined}
            menu={{ onCopyLink: actions.onCopyLink, onShowInFiles: actions.onShowInFiles, onMention: actions.onMention, ...attachment.menu }}
            onClose={onClose}
            phone={phone}
          />
          <div className="flex min-h-0 flex-1">
            <div className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${BARE_FRAME}`}>{body}</div>
            {comments.source}
            {comments.panelFor(actions.facts?.kind, actions.facts?.fingerprint, actions.onReopen)}
            {mode === 'chat' && (conversationId
              ? (
                <CommentTrayContext.Provider value={comments.tray}>
                <PinnedChat
                  conversationId={conversationId} conversation={conversation as ConversationView | undefined} phone={phone}
                  onClose={toggleChat}
                  // The conversation was deleted or archived from its own menu: the panel goes with it, the file stays.
                  onLeft={() => { setChosen(null); setMode(null) }}
                />
                </CommentTrayContext.Provider>
              )
              : (
                // Comments sent to chat go with a new conversation's first message too (comments spec section 6).
                <CommentTrayContext.Provider value={comments.tray}>
                <TalkAboutFile
                  name={actions.facts?.name ?? name} reference={actions.reference} place={placeOfTarget(target)}
                  phone={phone} onClose={toggleChat} onChoose={setChosen}
                />
                </CommentTrayContext.Provider>
              ))}
          </div>
        </div>
      )}
    />
  )
}
