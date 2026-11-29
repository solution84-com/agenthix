import { useMemo } from 'react'
import { useQuery, getConversation, getConversationMembers, getProjectMembers } from 'wasp/client/operations'
import type { ConversationPersonView } from '../../shared/conversations/protocol'

/**
 * The names of the people of a conversation, by id, for lines that store only an id (an act on someone else's run, a
 * membership line, whom work is for): everyone the conversation's view names (`named`: the people hq's own lines and
 * the work bar name, someone erased or gone as "Former member"), everyone who has spoken in it, and its members, or, in
 * a task's conversation, whose people are its project's, the project's members. Each read checks the viewer's access,
 * so nobody is named whom the viewer could not see named elsewhere. Null until those reads are back, and while one
 * fails (the line then says hq's own words).
 */
export function useConversationNames(conversationId: string | undefined, people: ConversationPersonView[] | undefined): ReadonlyMap<string, string> | null {
  const { data: view } = useQuery(getConversation, conversationId ? { conversationId } : undefined, { enabled: !!conversationId })
  const inTask = !!view?.taskId
  const projectId = inTask ? view?.projectId ?? null : null
  const { data: projectPeople } = useQuery(getProjectMembers, projectId ? { projectId } : undefined, { enabled: !!projectId })
  const membersWanted = !!view && !inTask && !!conversationId
  const { data: members } = useQuery(getConversationMembers, membersWanted ? { conversationId: conversationId! } : undefined, { enabled: membersWanted })
  return useMemo(() => {
    const rows: { id: string; name: string }[] | undefined = inTask
      ? projectPeople?.map(p => ({ id: p.userId, name: p.person.name }))
      : members?.members.filter(m => m.kind === 'person').map(m => ({ id: m.whoId, name: m.name }))
    if (!rows) return null
    const names = new Map([...(view?.named ?? []), ...(people ?? [])].map(p => [p.id, p.name]))
    for (const r of rows) names.set(r.id, r.name)
    return names
  }, [inTask, projectPeople, members, people, view?.named])
}
