import { useCallback } from 'react'
import { useQuery, getNotifications, getMyQuestions, getMyRunsGoingCount, getMyTasks } from 'wasp/client/operations'
import { useSocketListener } from 'wasp/client/webSocket'
import { countsOnBell } from '../../notifications/notificationKinds'
import { QUESTIONS_POLL_MS } from '../../questions/components/useMyQuestions'
import { isWaiting } from '../../questions/questionWords'
import { needsYouCount } from '../../projects/pages/toolTaskRows'

// The words and the dot are pure, in `shellCountWords`, so a test that stands in for the counts keeps them.
export interface ShellCounts {
  /** The person's questions still to be answered. The bell lists them and doesn't count them. */
  openQuestions: number
  /** They could not be read at all, so none is not known. */
  questionsUnread: boolean
  /** The bell's count: what needs the person and where they are named, not yet seen, and every open persistent one (`countsOnBell`). */
  unreadNotifications: number
  /** The person's own runs going now: the Runs panel's Running group. */
  runsInProgress: number
  /** What needs the person (D9: it lives in Runs only): the work done on their behalf that waits for them. */
  runsNeedingYou: number
}

export function useShellCounts(): ShellCounts {
  const { data: notifications = [], refetch: refetchNotifications } = useQuery(getNotifications)
  // What reached the person while this page is open: the bell says so without a reload. One read for every place that counts.
  const { data: questions, error: questionsError, refetch: refetchQuestions } = useQuery(getMyQuestions, undefined, { refetchInterval: QUESTIONS_POLL_MS })
  const onNotifications = useCallback(() => {
    void refetchNotifications({ cancelRefetch: false })
    void refetchQuestions({ cancelRefetch: false })
  }, [refetchNotifications, refetchQuestions])
  useSocketListener('notifications:changed', onNotifications)
  const { data: runsInProgress = 0, refetch: refetchRuns } = useQuery(getMyRunsGoingCount)
  const onRunStatus = useCallback(() => { void refetchRuns() }, [refetchRuns])
  useSocketListener('agentRunStatus', onRunStatus)
  // Until runs carry what needs the person themselves, it is read from the tasks done on the person's behalf.
  const { data: tasks = [] } = useQuery(getMyTasks)
  return {
    openQuestions: (questions ?? []).filter(isWaiting).length,
    questionsUnread: !questions && !!questionsError,
    unreadNotifications: notifications.filter(countsOnBell).length,
    runsInProgress,
    runsNeedingYou: needsYouCount(tasks),
  }
}

export { formatCount } from './shellCountWords'
