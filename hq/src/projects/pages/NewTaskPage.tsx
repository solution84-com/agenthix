import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery, getTask } from 'wasp/client/operations'
import { AppShell } from '../../shared/layouts/AppShell'
import { FormTopBar } from '../../shared/layouts/TopBar'
import { useInToolPanel } from '../../places/toolPanelContext'
import { placeNavOf } from '../../places/placeNav'
import { sectionHref } from '../../places/placeSections'
import { useProjectPlace } from '../place/useProjectPlace'
import { placeHeadCrumbs } from '../place/placeHeadCrumbs'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { NEW_TASK_FORM_ID } from '../newTask/NewTaskForm'
import { NewTaskIn } from '../newTask/NewTaskIn'
import type { NewTaskDefaults } from '../newTask/newTaskState'
import { ProjectPlaceMissing } from '../place/ProjectPlaceMissing'

const TASKS_SECTION = 'tasks'

/**
 * A new task, at `/projects/:key/tasks/new` (tasks.md T11, TK1, N2): `?parent=<taskId>` fills its parent, `?type=<typeId>`
 * its type and `?column=<columnId>` the column it starts in (from a board's column); otherwise it is a Task in Backlog, at
 * the bottom of the project's order. It starts in the project it was opened from, and any other the person plans in may
 * be chosen. Shaped like a task's page: inside the project, its navigation beside it and its breadcrumb ending at *New
 * task*, a header bar, and the Details beside the description, Create task at the header's right; on a phone a focused
 * form (✕, the title, Create task). Someone who may not plan here has no form and no Create task: the line says why.
 */
export function NewTaskPage() {
  const { key = '' } = useParams<{ key: string }>()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const inToolPanel = useInToolPanel()
  const { project, place, read: projectRead } = useProjectPlace(key)
  const whyNot = useTaskRights(project?.id).whyNotPlan
  // With something written, Create stays: hq says why it is refused, and the words may be for another project.
  const [written, setWritten] = useState(false)
  const parentId = params.get('parent')
  const asked = useQuery(getTask, parentId ? { taskId: parentId } : undefined, { enabled: !!parentId, retry: retryUnlessDenied })
  const given = asked.data
  const defaults = useMemo((): NewTaskDefaults => ({
    typeId: params.get('type') ?? undefined, columnId: params.get('column') ?? undefined,
    parent: given ? { id: given.id, key: `${given.project.key}-${given.number}`, title: given.title, projectId: given.project.id } : undefined,
  }), [params, given])
  // A parent that can't be read is left out: the person chooses one in the form.
  const ready = !!project && (!parentId || !!given || !!asked.error)
  const back = place ? sectionHref(place, TASKS_SECTION) : `/projects/${key}?tool=${TASKS_SECTION}`

  const content = (
    <div className="flex min-h-0 flex-1 flex-col">
      {!ready ? (
        <>
          <header aria-label="New task" className="flex min-h-[52px] shrink-0 items-center border-b border-border-subtle bg-surface-1 px-6 py-2 max-lg:hidden">
            <h1 className="text-body font-medium text-text-primary">New task</h1>
          </header>
          <p className="px-6 py-4 text-small text-text-muted max-sm:px-3">Loading…</p>
        </>
      ) : (
        <NewTaskIn
          key={project.id} project={{ id: project.id, key: project.key, name: project.name, own: !!project.personalOwnerId }} defaults={defaults} topBarOnPhone={!inToolPanel} onState={state => setWritten(state.written)}
          onCreated={task => navigate(`/tasks/${task.key}`)} onCancel={() => navigate(back)}
        />
      )}
    </div>
  )
  if (inToolPanel) return content
  if (!project && projectRead.error) return <ProjectPlaceMissing read={projectRead} />
  return <NewTaskFrame place={place} projectName={project?.name} back={back} blockedReason={written ? undefined : whyNot}>{content}</NewTaskFrame>
}

function NewTaskFrame({ place, projectName, back, blockedReason, children }: {
  place: ReturnType<typeof useProjectPlace>['place']
  projectName?: string
  back: string
  blockedReason?: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const breadcrumbs = [
    ...placeHeadCrumbs(place, projectName),
    { label: 'Tasks', href: back },
    { label: 'New task' },
  ]
  return (
    <AppShell
      breadcrumbs={breadcrumbs}
      placeNav={place ? placeNavOf(place, TASKS_SECTION) : null}
      mobileHeader={
        <FormTopBar
          title="New task" under={projectName} onCancel={() => navigate(back)}
          submit={blockedReason ? undefined : { label: 'Create task', formId: NEW_TASK_FORM_ID }}
        />
      }
    >
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">{children}</main>
    </AppShell>
  )
}
