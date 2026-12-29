import { useEffect, useMemo, useState } from 'react'
import { useQuery, getProjectComputers } from 'wasp/client/operations'
import type { PlaceTool } from '../../places/placeTypes'
import { ComputersTool } from './ComputersTool'
import { isFinal } from '@agenthix/ui/attention'

const COUNT_REFRESH_MS = 30_000

/** The Computers section of a project's menu: there while the organisation has them on, or while the project still has one.
 * It stays when that could not be read, so its page says so; an answer that this person may not see them hides it. */
export function useComputersTool(projectId: string | undefined): PlaceTool | undefined {
  const { data, error } = useQuery(getProjectComputers, projectId ? { projectId } : undefined, { enabled: !!projectId, refetchInterval: COUNT_REFRESH_MS })
  // Remembered, since a query with no data drops its error while it reads again, and the page opening reads again.
  const [unreadIn, setUnreadIn] = useState<string>()
  useEffect(() => {
    if (data) setUnreadIn(undefined)
    else if (error) setUnreadIn(isFinal(error) ? undefined : projectId)
  }, [data, error, projectId])
  const shown = data ? data.on || data.computers.length > 0 : unreadIn === projectId
  const count = data?.computers.length ?? 0
  const needs = data?.computers.filter(c => c.problem || c.releasedAt).length ?? 0
  return useMemo(() => (projectId && shown ? {
    id: 'computers',
    label: 'Computers',
    count: needs ? `${needs} need${needs === 1 ? 's' : ''} you` : count ? String(count) : undefined,
    tone: needs ? 'needs' as const : undefined,
    render: () => <ComputersTool projectId={projectId} />,
  } : undefined), [projectId, shown, count, needs])
}
