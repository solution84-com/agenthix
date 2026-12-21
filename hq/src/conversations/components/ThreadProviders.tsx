import type { ComponentProps, ContextType, ReactNode } from 'react'
import { ThreadNudgesContext } from '../hooks/useThreadNudges'
import { PartsContext } from './parts/useConversationParts'
import { ConversationFilesContext } from './conversationFiles'
import { RequestsContext } from './approvals/requestsContext'
import { AttachmentToolsProvider } from './AttachmentToolsProvider'
import { ListenContext } from './ListenButton'
import { UsedSkillOpenerContext } from '../../assets/conversation/usedSkillOpener'

/** What a conversation's thread hands down to everything drawn in it. */
export function ThreadProviders({ conversationId, openedById, files, parts, listen, openSkill, requests, nudgeApi, children }: {
  conversationId: string
  openedById: ComponentProps<typeof AttachmentToolsProvider>['openedById']
  files: ContextType<typeof ConversationFilesContext>
  parts: ContextType<typeof PartsContext>
  listen: ContextType<typeof ListenContext>
  openSkill: ContextType<typeof UsedSkillOpenerContext>
  requests: ContextType<typeof RequestsContext>
  nudgeApi: ContextType<typeof ThreadNudgesContext>
  children: ReactNode
}) {
  return (
    <ConversationFilesContext.Provider value={files}>
    <PartsContext.Provider value={parts}>
    <ListenContext.Provider value={listen}>
    <UsedSkillOpenerContext.Provider value={openSkill}>
    <RequestsContext.Provider value={requests}>
    <ThreadNudgesContext.Provider value={nudgeApi}>
    <AttachmentToolsProvider conversationId={conversationId} openedById={openedById}>
    {children}
    </AttachmentToolsProvider>
    </ThreadNudgesContext.Provider>
    </RequestsContext.Provider>
    </UsedSkillOpenerContext.Provider>
    </ListenContext.Provider>
    </PartsContext.Provider>
    </ConversationFilesContext.Provider>
  )
}
