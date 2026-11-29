import { useState, type ReactNode } from 'react'
import { getConversationHeader, useQuery } from 'wasp/client/operations'
import type { ConversationHeaderView } from '@agenthix/core'
import { MembersPanel } from './MembersPanel'
import { ChangeHomeDialog } from './ChangeHomeDialog'

export type Membership = {
  /** The header's one read; undefined until it came back (the header then shows the conversation's own view). */
  header: ConversationHeaderView | undefined
  /** The viewer is an admin of it; null for a task's conversation, or until the header came back. */
  isAdmin: boolean | null
  /** ⋯'s Members, where the conversation has members of its own. */
  members?: () => void
  /** ⋯'s Change home, for an admin of a conversation whose home can change. */
  changeHome?: () => void
  /** Members over the thread, and the Change home dialog, while open. */
  panel: ReactNode
}

/**
 * The header's read, and ⋯'s Members and Change home with what they open (the unit's collaboration members spec;
 * collaboration, section 3). A task's conversation has neither: its people come from its project.
 */
export function useMembership({ conversationId, title, leadId, isTask, me, agentConversation = false, onLeft }: {
  conversationId: string
  leadId: string | null
  title: string
  isTask: boolean
  me: string | null
  /** An agent conversation: Members offers no Add. */
  agentConversation?: boolean
  onLeft: () => void
}): Membership {
  const { data: header } = useQuery(getConversationHeader, { conversationId })
  const [homeOpen, setHomeOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const mayChangeHome = !isTask && !!header?.mayChangeHome
  const changeHome = mayChangeHome ? () => setHomeOpen(true) : undefined
  const panel = (
    <>
      {membersOpen && !isTask && (
        <MembersPanel
          conversationId={conversationId} title={header?.title ?? title} header={header} leadId={leadId} me={me} agentConversation={agentConversation}
          onClose={() => setMembersOpen(false)}
          onLeft={() => { setMembersOpen(false); onLeft() }}
          onChangeHome={changeHome}
        />
      )}
      {homeOpen && <ChangeHomeDialog conversationId={conversationId} onClose={() => setHomeOpen(false)} />}
    </>
  )
  return {
    header,
    isAdmin: isTask || !header ? null : header.role === 'ADMIN',
    members: isTask ? undefined : () => setMembersOpen(true),
    changeHome,
    panel,
  }
}
