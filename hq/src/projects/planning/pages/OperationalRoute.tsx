import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { getOperationalTasks, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { OperationalList, type OperationalAsked } from '../components/item/OperationalList'
import { useLivePlan } from '../components/useLivePlan'
import { TAB_PARAM } from '../paths'
import { OPERATIONAL_WORK } from '../roadmapWords'
import { useRoadmapProjects } from '../useRoadmapProjects'
import { ListLoading, PlanListRoute, type ListOf } from './PlanListRoute'

const REFRESH_MS = 30_000
/** How many more are listed at a time. */
const MORE = 100
/** Typing waits this long before hq is asked. */
const SETTLES_MS = 300

/** At `/milestones/operational`: everything operational, open or done. */
export const OperationalRoute = () => <PlanListRoute title={OPERATIONAL_WORK} list={of => <Listed {...of} />} />

function Listed({ projectId, from }: ListOf) {
  const [params, setParams] = useSearchParams()
  const tab = params.get(TAB_PARAM) === 'done' ? 'done' : 'open'
  const [asked, setAsked] = useState<OperationalAsked>({ text: '' })
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(MORE)
  useEffect(() => {
    const id = setTimeout(() => setText(asked.text.trim()), SETTLES_MS)
    return () => clearTimeout(id)
  }, [asked.text])
  const { projects } = useRoadmapProjects()
  const query = useQuery(getOperationalTasks, {
    projectId, from, tab, limit, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(text ? { text } : {}),
    ...(asked.status ? { statuses: [asked.status] } : {}), ...(asked.agentId ? { agentIds: [asked.agentId] } : {}), ...(asked.priority ? { priorities: [asked.priority] } : {}),
  }, { refetchInterval: REFRESH_MS, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The tasks', pollMs: REFRESH_MS })
  useLivePlan(projectId ? [projectId] : (projects ?? []).filter(p => !p.closedAt).map(p => p.id), () => { void query.refetch() })
  const onTab = (next: 'open' | 'done') => {
    const now = new URLSearchParams(params)
    if (next === 'done') now.set(TAB_PARAM, next); else now.delete(TAB_PARAM)
    setParams(now, { replace: true })
    // The other tab's statuses are none of this one's.
    setAsked(a => ({ ...a, status: undefined }))
    setLimit(MORE)
  }
  if (read.failedWithoutData) return <div className="px-6 py-6 max-lg:px-3">{read.nudge}</div>
  if (!query.data) return <ListLoading />
  return (
    <>
      {read.nudge && <div className="px-6 pt-2 max-lg:px-3">{read.nudge}</div>}
      <OperationalList list={query.data} tab={tab} onTab={onTab} asked={asked} onAsk={(next) => { setAsked(next); setLimit(MORE) }} onMore={() => setLimit(limit + MORE)} />
    </>
  )
}
