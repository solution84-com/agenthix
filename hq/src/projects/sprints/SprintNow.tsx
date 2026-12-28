import { Link } from 'react-router'
import { getProjectSprints, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button, CARD_CLICKABLE, FOCUS_RING } from '@agenthix/ui/primitives'
import { ProgressBar } from '../planning/components/marks'
import type { ProjectSprints, SprintSummary } from '../projectSprintView'
import { goTo } from '../work/components/WorkCounts'
import { sprintsPath } from './sprintPaths'
import { SprintStateBar } from './SprintStateBar'
import { sprintSpanText, sprintTimeText } from './sprintWords'
import { TryAgainKept } from '../../shared/StaleLine'
import { useFinishSprint } from './useFinishSprint'

const POLL_MS = 30_000
const SPRINT_NOW_ID = 'sprint-now'

/** The project's sprints for its Overview: one read, for the count and for the sprint itself. */
export function useSprintNow(projectId: string) {
  const query = useQuery(getProjectSprints, { projectId }, { refetchInterval: POLL_MS })
  const read = useBackgroundRead(query, { what: 'The sprint', pollMs: POLL_MS })
  const series = query.data as ProjectSprints | undefined
  return { query, read, series, current: series?.current ?? null }
}

/** The sprint in the place of Due this week (H2): done of the total, a bar and the days left. Pressed, it goes to the sprint below (H1). */
export function SprintCount({ sprint }: { sprint: SprintSummary }) {
  const { DONE, total } = sprint.counts
  return (
    <button type="button" onClick={() => goTo(SPRINT_NOW_ID)} className={`block min-w-0 text-left rounded-xl border bg-card px-3 py-2 ${CARD_CLICKABLE}`}>
      <span className="block truncate text-small text-text-secondary">{sprint.title}</span>
      <span className="block text-h2 font-medium leading-tight tabular-nums text-text-primary">{DONE} <span className="text-body font-normal text-text-secondary">of {total} done</span></span>
      <span className="mt-1.5 block"><ProgressBar done={DONE} total={total} /></span>
      <span className={`mt-1 block text-small ${sprint.daysOverdue > 0 ? 'text-warning' : 'text-text-muted'}`}>{sprintTimeText(sprint)}</span>
    </button>
  )
}

/** The running sprint on the Overview (P1): its goal, its counts and days left, and Finish, for who plans. */
export function SprintNow({ of, projectKey, mayPlan, onFinished }: { of: ReturnType<typeof useSprintNow>; projectKey: string; mayPlan: boolean; onFinished: () => void }) {
  const { query, read, series, current } = of
  const finishing = useFinishSprint(series, () => { void query.refetch(); onFinished() })
  // The dialogs outlive the sprint: a refusal is said after it was finished elsewhere.
  return (
    <>
      {read.failedWithoutData && <TryAgainKept>{read.nudge}</TryAgainKept>}
      {current && (
        <section aria-labelledby={SPRINT_NOW_ID} className="relative rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="min-w-0">
              <h2 id={SPRINT_NOW_ID} tabIndex={-1} className={`scroll-mt-4 rounded text-body font-medium text-text-primary wrap-anywhere ${FOCUS_RING}`}>{current.title}</h2>
              <p className="text-small text-text-muted">
                {sprintSpanText(current.startDate, current.finishDate)} · <span className={current.daysOverdue > 0 ? 'text-warning' : ''}>{sprintTimeText(current)}</span>
              </p>
            </div>
            <span className="flex items-center gap-3">
              <Link to={sprintsPath(projectKey)} className={`inline-flex items-center rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`}>See its tasks</Link>
              {mayPlan && <Button variant="secondary" size="sm" className="max-sm:min-h-11" onClick={finishing.finish}>Finish sprint…</Button>}
            </span>
          </div>
          {current.goal && <p className="mt-2 max-w-[68ch] text-body text-text-primary wrap-anywhere">{current.goal}</p>}
          <div className="mt-3"><SprintStateBar counts={current.counts} /></div>
        </section>
      )}
      {finishing.dialog}
    </>
  )
}
