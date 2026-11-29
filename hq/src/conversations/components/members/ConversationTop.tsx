import type { ReactNode } from 'react'
import type { ConversationHeaderView } from '@agenthix/core'
import type { ConversationAgentView } from '../../../shared/conversations/protocol'
import { AgentProfileTrigger } from '../../../agents/profile/AgentProfileCard'
import { AuthedAgentAvatar } from '../../../shared/components/AuthedAgentAvatar'
import { ConversationHeader } from '../ConversationHeader'
import { ConversationPicture } from './ConversationPicture'
import { whereAndWith } from './headerWords'

/**
 * The header every conversation shares, from its one read: the conversation's picture, its title, where and with whom,
 * and ⋯. Until that read came back, or while it does not, the conversation's own view stands in (its title and its
 * agent), so the header is never blank over a thread on screen. In a direct chat with an agent, its picture opens its
 * profile.
 */
export function ConversationTop({ header, title, agent, tools }: {
  header: ConversationHeaderView | undefined
  title: string
  agent: ConversationAgentView | null | undefined
  tools: ReactNode
}) {
  if (!header) {
    return (
      <ConversationHeader
        title={title}
        avatar={agent && <AgentProfileTrigger agentId={agent.id}><AuthedAgentAvatar name={agent.name} avatarUrl={agent.avatarUrl} size="md" /></AgentProfileTrigger>}
        line={agent?.name}
        tools={tools}
      />
    )
  }
  const only = header.others.length === 1 ? header.others[0]! : null
  const picture = <ConversationPicture others={header.others} />
  return (
    <ConversationHeader
      title={header.title ?? title}
      avatar={only?.kind === 'agent' ? <AgentProfileTrigger agentId={only.id}>{picture}</AgentProfileTrigger> : picture}
      line={whereAndWith(header)}
      tools={tools}
    />
  )
}
