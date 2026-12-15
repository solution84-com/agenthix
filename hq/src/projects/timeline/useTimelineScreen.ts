import { useState } from 'react'
import { useQuery, useAction, getTimeline, updateTaskPlan, setTaskSchedule } from 'wasp/client/operations'
import {
  DEFAULT_SHOW,
  type PlanChange, type TimelineData, type TimelineScale, type TimelineShow, type TimelineTaskData,
} from '@agenthix/ui/timeline'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useNow } from '../pages/useNow'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { pressFailureWords } from '../../shared/failureWords'

/** How often the timeline is read again, so a run's slice grows while the person watches. */
const TIMELINE_REFRESH_MS = 30_000

const failure = (e: unknown) => pressFailureWords(e, 'That did not work')

/**
 * The timeline's state and reads for one project: the scale,
 * what is shown, the timeline read across everything known, and
 * the two changes a drag can make — the plan, and the start time. Nothing else
 * moves from here (adr-0098). Who plans drags a plan; a start time is the work's.
 */
export function useTimelineScreen({ projectId, initialScale }: {
  projectId: string
  initialScale: TimelineScale
}) {
  const now = useNow()
  const [scale, setScaleState] = useState<TimelineScale>(initialScale)
  const [showChoice, setShowChoice] = useState<TimelineShow | null>(null)
  const [notice, setNotice] = useState('')
  const { whyNotPlan, whyNotWork } = useTaskRights(projectId)
  const planFn = useAction(updateTaskPlan)
  const startFn = useAction(setTaskSchedule)

  // No range is asked for: the server reads everything known, and the chart scrolls across it.
  const query = useQuery(getTimeline, { projectId }, { refetchInterval: TIMELINE_REFRESH_MS })
  const { data, isLoading } = query
  const read = useBackgroundRead(query, { what: 'The timeline', pollMs: TIMELINE_REFRESH_MS })

  return {
    now,
    scale,
    show: showChoice ?? DEFAULT_SHOW[scale],
    data: data as unknown as TimelineData | undefined,
    loading: isLoading,
    /** The nudge for a failed read: in place of the chart when `failedWithoutData`, else a meta line. */
    readNudge: read.nudge,
    failedWithoutData: read.failedWithoutData,
    notice,
    onScale: (next: TimelineScale) => { setScaleState(next); setShowChoice(null) },
    onShow: setShowChoice,
    onChangePlan: !whyNotPlan
      ? async (task: TimelineTaskData, change: PlanChange) => {
        setNotice('')
        try { await planFn({ taskId: task.id, ...change }) } catch (e) { setNotice(failure(e)) }
      }
      : undefined,
    onChangeStartTime: !whyNotWork
      ? async (task: TimelineTaskData, at: Date) => {
        setNotice('')
        try { await startFn({ taskId: task.id, at: at.toISOString() }) } catch (e) { setNotice(failure(e)) }
      }
      : undefined,
  }
}
