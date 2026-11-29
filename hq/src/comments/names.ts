/**
 * The names a comment's view carries (core's `CommentView.names`): everyone it names, by `commentNameKey`, as hq
 * names them now, so a screen draws "Mia" and Kernel's picture without reading every agent in the organisation.
 * Joined at each read, never stored: a person who changes their name, or is erased ("Former member", no picture),
 * reads so on every comment at once. An agent hq no longer has is left out, and the screen says "An agent".
 *
 * Named as the lists of people name them for this reader: on the public demo another visitor is not named (the
 * project's members leave them out too, `hideOtherVisitors`), and reads "Someone". Every agent is named, as the
 * organisation's agents are listed to everyone.
 */
import { prisma } from 'wasp/server'
import { commentNameKey, type CommentAuthor, type CommentNames, type CommentView } from '@agenthix/core'
import { peopleByIds } from '../server/identity/people'
import { hideOtherVisitors } from '../demo/visitors'

export type NameDeps = {
  people(ids: string[], readerId: string): Promise<Map<string, { name: string; avatarUrl: string | null }>>
  agents(ids: string[]): Promise<Map<string, { name: string; avatarUrl: string | null }>>
}

export const nameDeps: NameDeps = {
  people: async (ids, readerId) => {
    const hidden = hideOtherVisitors(readerId)
    const shown = ids.length === 0 || Object.keys(hidden).length === 0 ? ids
      : (await prisma.user.findMany({ where: { AND: [{ id: { in: ids } }, hidden] }, select: { id: true } })).map(u => u.id)
    return peopleByIds(shown)
  },
  agents: async ids => {
    if (ids.length === 0) return new Map()
    const rows = await prisma.agent.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, avatarUrl: true } })
    return new Map(rows.map(a => [a.id, { name: a.name, avatarUrl: a.avatarUrl }]))
  },
}

/** Everyone a view names: its author, who resolved it, each reply's author and each sender. */
export function authorsOf(v: CommentView): CommentAuthor[] {
  const person = (id: string | null): CommentAuthor => ({ kind: 'person', id })
  return [
    person(v.by),
    ...(v.resolved ? [person(v.resolved.by)] : []),
    ...v.replies.map(r => r.by),
    ...v.sends.map(s => person(s.by)),
  ]
}

/** The views with their names, read once for all of them. */
export async function withNames(views: CommentView[], readerId: string, deps: NameDeps = nameDeps): Promise<CommentView[]> {
  const all = views.flatMap(authorsOf)
  const ids = (kind: CommentAuthor['kind']) => [...new Set(all.flatMap(a => (a.kind === kind && a.id ? [a.id] : [])))]
  const [people, agents] = await Promise.all([deps.people(ids('person'), readerId), deps.agents(ids('agent'))])
  return views.map(v => {
    const names: CommentNames = {}
    for (const a of authorsOf(v)) {
      const key = commentNameKey(a)
      const named = a.id ? (a.kind === 'agent' ? agents : people).get(a.id) : undefined
      if (key && named) names[key] = { name: named.name, avatarUrl: named.avatarUrl }
    }
    return { ...v, names }
  })
}
