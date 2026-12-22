import { useAuth } from 'wasp/client/auth'
import { useQuery, getMyPersonalProject } from 'wasp/client/operations'
import type { Place } from '../places/placeTypes'
import { useProjectPlace } from '../projects/place/useProjectPlace'

/**
 * Your space as a place (spec §7, §8): the personal project behind Chat, drawn as a project place — a personal
 * project's sections, Settings and Overview — with its conversations outside any project, with any agent, and its
 * tools in the person's own storage. Its sections are at `/space`; its conversations at `/chat`. Undefined until the
 * person and their space are known.
 */
export function useChatPlace(): Place | undefined {
  return useChatPlaceRead().place
}

/** The same, and, when a read it needs failed with nothing held, why, with its Try again: never Loading… for ever. */
export function useChatPlaceRead(): { place: Place | undefined; failed: { error: unknown; retry: () => void } | null } {
  const { data: user } = useAuth()
  const personal = useQuery(getMyPersonalProject)
  const key = (personal.data as { key: string } | undefined)?.key
  const { project, place, read } = useProjectPlace(key)
  const failing = [personal, read].find((q) => !!q.error && q.data === undefined)
  return {
    place: user && project?.personalSpace ? place : undefined,
    failed: failing ? { error: failing.error, retry: () => { void failing.refetch() } } : null,
  }
}
