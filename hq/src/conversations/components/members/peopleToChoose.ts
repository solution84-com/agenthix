import { useMemo } from 'react'
import { getOrgPeopleToChoose, useQuery } from 'wasp/client/operations'

export type PersonToChoose = { userId: string; name: string; avatarUrl: string | null }

/**
 * The organisation's people a member may choose (Add people, a new conversation's *With*): `getOrgPeopleToChoose`,
 * open to anyone in the organisation, every one returned active. Without the viewer and those left out (already in
 * the conversation, already chosen). hq gives at most 200 by name: when it says there are more, the words being
 * searched for are asked of hq too, so nobody is out of reach; until then, the people held are searched here.
 */
export function usePeopleToChoose(enabled: boolean, me: string | null, leftOut: ReadonlySet<string>, search = '') {
  const query = useQuery(getOrgPeopleToChoose, {}, { enabled })
  const words = search.trim()
  const askHq = enabled && !!query.data?.more && words !== ''
  const searched = useQuery(getOrgPeopleToChoose, { search: words }, { enabled: askHq })
  const source = askHq && searched.data ? searched.data : query.data
  const people = useMemo<PersonToChoose[]>(() => (source?.people ?? [])
    .filter(p => p.id !== me && !leftOut.has(p.id))
    .filter(p => p.name.toLowerCase().includes(words.toLowerCase()))
    .map(p => ({ userId: p.id, name: p.name, avatarUrl: p.avatarUrl })), [source, me, leftOut, words])
  return { query, people, more: !!query.data?.more }
}
