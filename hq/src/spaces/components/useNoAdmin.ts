import { useQuery, getSpacesWithNoAdmin, getUserSettings } from 'wasp/client/operations'

type Space = { id: string; kind: 'TEAM' | 'PERSON'; admins: readonly unknown[] }

/**
 * "No admin" (spaces.md S8): only an org admin is told that a team space has no admin, from `getSpacesWithNoAdmin`,
 * which nobody else may read. Until that read answers, or if it fails, the admins hq sent with the space say it, so
 * the org admin is never told less than the page already holds; anyone else is told nothing.
 */
export function useNoAdmin(): { isOrgAdmin: boolean; hasNoAdmin: (space: Space) => boolean } {
  const { data: me } = useQuery(getUserSettings)
  const isOrgAdmin = (me as { role?: string } | undefined)?.role === 'ADMIN'
  const { data } = useQuery(getSpacesWithNoAdmin, undefined, { enabled: isOrgAdmin })
  const listed = data ? new Set((data as { id: string }[]).map(s => s.id)) : null
  return {
    isOrgAdmin,
    hasNoAdmin: (space) => isOrgAdmin && space.kind === 'TEAM' && (listed ? listed.has(space.id) : space.admins.length === 0),
  }
}
