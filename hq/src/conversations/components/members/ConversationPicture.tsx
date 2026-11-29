import type { ConversationHeaderMember } from '@agenthix/core'
import { AuthedAgentAvatar } from '../../../shared/components/AuthedAgentAvatar'
import { AuthedPersonAvatar } from '../../../people/AuthedPersonAvatar'
import { pictureOf } from './headerWords'

function Face({ member, size }: { member: ConversationHeaderMember; size: 'sm' | 'md' }) {
  return member.kind === 'agent'
    ? <AuthedAgentAvatar name={member.name} avatarUrl={member.avatarUrl} size={size} />
    : <AuthedPersonAvatar person={{ userId: member.id, name: member.name, avatarUrl: member.avatarUrl }} size={size} />
}

/**
 * The conversation's picture, made by the product (the unit's collaboration members spec, *The header*): the other
 * member in a direct chat, the first two others by when they joined, overlapped, in a group. Also for a conversation's
 * row in a list.
 */
export function ConversationPicture({ others, size = 'md' }: { others: readonly ConversationHeaderMember[]; size?: 'sm' | 'md' }) {
  const faces = pictureOf(others)
  if (faces.length === 0) return null
  return (
    <span className="flex shrink-0 -space-x-2.5" data-testid="conversation-picture">
      {faces.map(m => (
        <span key={`${m.kind}:${m.id}`} className="flex rounded-full ring-2 ring-surface-1">
          <Face member={m} size={size} />
        </span>
      ))}
    </span>
  )
}
