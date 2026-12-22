import { useCallback, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { AppShell } from '../../shared/layouts/AppShell'
import { placeNavOf } from '../../places/placeNav'
import { sectionHref } from '../../places/placeSections'
import { PlaceDrillMobileHeader } from '../../places/components/PlaceDrillMobileHeader'
import { useProjectPlace } from '../place/useProjectPlace'
import { placeHeadCrumbs } from '../place/placeHeadCrumbs'
import { TaskInToolView } from './TaskInToolView'
import { tasksListPath } from '../components/taskPageState'
import { NOT_FOUND_CRUMB } from '../../notFound/NotFound'

const TASKS_SECTION = 'tasks'

/**
 * A task as a page of its own (TK1), at `/tasks/WEB-27`: where it opens from anywhere but a project's Tasks tool —
 * Your tasks, a notification, a link. It sits in its project, with the project's menu beside it and the breadcrumb
 * through its Tasks; on a phone the top bar is ‹ Tasks, the key, and the ⋯ that holds the page's actions.
 */
export function TaskPage() {
  const { taskKey = '' } = useParams<{ taskKey: string }>()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const projectKey = /^([A-Z]{2,6})-\d+$/.exec(taskKey)?.[1]
  const { project, place } = useProjectPlace(projectKey)
  const back = place ? sectionHref(place, TASKS_SECTION) : tasksListPath(taskKey)
  const nav = place ? placeNavOf(place, TASKS_SECTION) : null
  const [missing, setMissing] = useState<string | null>(null)
  const onMissing = useCallback(() => setMissing(taskKey), [taskKey])
  const breadcrumbs = [
    ...placeHeadCrumbs(place, project?.name),
    { label: 'Tasks', href: back },
    missing === taskKey ? NOT_FOUND_CRUMB : { label: taskKey },
  ]
  return (
    <AppShell
      breadcrumbs={breadcrumbs}
      placeNav={nav}
      mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={missing === taskKey ? NOT_FOUND_CRUMB.label : taskKey} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto pb-8">
        <TaskInToolView
          key={taskKey} taskKey={taskKey} focusWaiting={params.get('at') === 'waiting'}
          onGone={() => navigate(back)} onMissing={onMissing} onOpenSession={() => navigate(`/tasks/${encodeURIComponent(taskKey)}/session`)}
        />
      </main>
    </AppShell>
  )
}
