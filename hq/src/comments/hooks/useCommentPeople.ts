import { useMemo } from 'react'
import { useAuth } from 'wasp/client/auth'
import { getConversation, getOrgAgents, getProjectMembers, useQuery } from 'wasp/client/operations'
import { commentNameKey, type CommentAuthor, type CommentNames, type CommentsSeenBy, type CommentView } from '@agenthix/core'

export type CommentPerson = { kind: 'person' | 'agent'; id: string | null; name: string; avatarUrl: string | null; me: boolean }

export type CommentPeople = (by: CommentAuthor | string | null) => CommentPerson

type Named = { id: string; name: string; avatarUrl: string | null }

/** The project a place's comments are in, from its source place (`project:<id>`); null for a person's own space. */
const projectOf = (seenBy: CommentsSeenBy | null) =>
  seenBy?.kind === 'place' && seenBy.place.startsWith('project:') ? seenBy.place.slice('project:'.length) : null

/** Every name the views carry from hq; null when one of them carries none (an hq from before `names`). */
export function namesOf(views: readonly CommentView[] | undefined): CommentNames | null {
  if (!views) return null
  const all: CommentNames = {}
  for (const v of views) {
    if (!v.names) return null
    Object.assign(all, v.names)
  }
  return all
}

/**
 * The names and pictures of who wrote a file's comments: hq gives them with the comments (`names`), so nothing else
 * is read. From an hq that does not, they are looked up among those who can see the comments: a project's members for
 * a place's file, the people who spoke in the conversation for an artefact's or attachment's, and the organisation's
 * agents. Anyone else reads "Someone".
 */
export function useCommentPeople(seenBy: CommentsSeenBy | null, enabled: boolean, given: CommentNames | null = null): CommentPeople {
  const { data: me } = useAuth()
  enabled = enabled && !given
  const projectId = projectOf(seenBy)
  const conversationId = seenBy?.kind === 'conversation' ? seenBy.conversationId : null
  const { data: members } = useQuery(getProjectMembers, { projectId: projectId ?? '' }, { enabled: enabled && !!projectId })
  const { data: conversation } = useQuery(getConversation, { conversationId: conversationId ?? '' }, { enabled: enabled && !!conversationId })
  const { data: agents } = useQuery(getOrgAgents, { filter: 'all' }, { enabled })

  return useMemo(() => {
    if (given) return namedBy(given, me?.id)
    const people = new Map<string, Named>()
    for (const m of (members ?? []) as { userId: string; person: { name: string; avatarUrl: string | null } }[]) {
      people.set(m.userId, { id: m.userId, name: m.person.name, avatarUrl: m.person.avatarUrl })
    }
    for (const p of ((conversation as { people?: Named[] } | undefined)?.people ?? [])) people.set(p.id, p)
    const agentsById = new Map<string, Named>()
    for (const card of ((agents as { agents?: { agent: Named }[] } | undefined)?.agents ?? [])) agentsById.set(card.agent.id, card.agent)
    return (by: CommentAuthor | string | null): CommentPerson => {
      const author: CommentAuthor = typeof by === 'string' || by === null ? { kind: 'person', id: by } : by
      if (author.kind === 'agent') {
        const a = author.id ? agentsById.get(author.id) : undefined
        return { kind: 'agent', id: author.id, name: a?.name ?? 'An agent', avatarUrl: a?.avatarUrl ?? null, me: false }
      }
      const mine = !!author.id && author.id === me?.id
      const p = author.id ? people.get(author.id) : undefined
      return { kind: 'person', id: author.id, name: mine ? 'You' : p?.name ?? 'Someone', avatarUrl: p?.avatarUrl ?? null, me: mine }
    }
  }, [given, members, conversation, agents, me?.id])
}

function namedBy(names: CommentNames, myId: string | undefined): CommentPeople {
  return by => {
    const author: CommentAuthor = typeof by === 'string' || by === null ? { kind: 'person', id: by } : by
    const key = commentNameKey(author)
    const named = key ? names[key] : undefined
    if (author.kind === 'agent') return { kind: 'agent', id: author.id, name: named?.name ?? 'An agent', avatarUrl: named?.avatarUrl ?? null, me: false }
    const mine = !!author.id && author.id === myId
    return { kind: 'person', id: author.id, name: mine ? 'You' : named?.name ?? 'Someone', avatarUrl: named?.avatarUrl ?? null, me: mine }
  }
}
