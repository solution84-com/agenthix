import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  useAction, useQuery, finishProjectSprint, getProjectByKey, getProjectSprints, getProjectSprintTasks, planNextSprint,
  setSprintLength, startProjectSprint, startSprints, updateProjectSprint,
} from 'wasp/client/operations'
import { Button, EmptyState, FOCUS_RING, DISABLED } from '@agenthix/ui/primitives'
import { useAttention } from '../../shared/components/AttentionDialog'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { usePhoneActions, type PhoneAction } from '../../shared/layouts/phoneActions'
import { refusalText } from '../../shared/refusal'
import type { ProjectSprints, SprintSummary } from '../projectSprintView'
import { CurrentSprintCard } from './CurrentSprintCard'
import { FinishSprintDialog, RenameSprintDialog, SprintLengthDialog, StartSprintsDialog } from './SprintDialogs'
import { PastSprintsDialog, UpcomingSprints } from './SprintLists'
import { planSprintPath } from './sprintPaths'
import type { SprintCard } from './SprintTaskBits'
import { seriesLine } from './sprintWords'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { PageRoleLine } from '../components/RoleLine'

type Dialog = 'start' | 'length' | 'rename' | 'finish' | 'past' | null

const QUIET_LINK = `rounded text-link not-disabled:hover:underline ${FOCUS_RING} ${DISABLED}`

/**
 * A project's Sprints (spec D8, D13, N7, the Sprints design): the series' one length, the sprint in progress and how
 * it is going, the upcoming ones to plan, and the past ones behind one quiet link. The one filled button plans the next
 * sprint; with no sprints yet it starts them. Finishing a sprint starts none: until someone presses Start sprint on the
 * next planned one, the page says no sprint is in progress. On a phone the actions are in the top bar's ⋯.
 */
export function SprintsTool({ projectKey, workroomHref }: { projectKey?: string; workroomHref: string }) {
  const params = useParams<{ key: string }>()
  const key = projectKey ?? params.key ?? ''
  const navigate = useNavigate()
  const { data: project } = useQuery(getProjectByKey, key ? { key } : undefined, { enabled: !!key })
  const projectId: string | undefined = project?.id
  const why = useTaskRights(projectId).whyNotPlan
  const mayChange = !why
  const query = useQuery(getProjectSprints, projectId ? { projectId } : undefined, { enabled: !!projectId })
  const { data, refetch } = query
  const read = useBackgroundRead(query, { what: 'The sprints' })
  const series = data as ProjectSprints | undefined
  const current = series?.current ?? null
  const { data: currentTasks, refetch: refetchTasks } = useQuery(getProjectSprintTasks, current ? { sprintId: current.id } : undefined, { enabled: !!current })
  const start = useAction(startSprints)
  const planNext = useAction(planNextSprint)
  const setLength = useAction(setSprintLength)
  const update = useAction(updateProjectSprint)
  const finish = useAction(finishProjectSprint)
  const startOne = useAction(startProjectSprint)
  const attention = useAttention()
  const [dialog, setDialog] = useState<Dialog>(null)

  // A refusal is final: the series changed under the page (finished elsewhere first), so it is read again, not retried.
  const run = (title: string, work: () => Promise<unknown>, then?: (result: unknown) => void) => {
    setDialog(null)
    const readAgain = () => { void refetch(); void refetchTasks() }
    work().then(result => { readAgain(); then?.(result) }, err => {
      if (isFinal(err)) readAgain()
      attention.show({ title, text: refusalText(err), retry: isFinal(err) ? undefined : () => run(title, work, then) })
    })
  }
  const next: SprintSummary | undefined = series?.upcoming[0]
  const newest = current ?? series?.past[0]
  const nextNumber = next?.number ?? (newest ? newest.number + 1 : 1)
  const hasSeries = !!series && (!!current || series.upcoming.length > 0 || series.past.length > 0)
  // The next planned sprint is started by its id, so a page behind the series never starts another.
  const startNext = !current && next && projectId && !why
    ? () => run(`${next.title} was not started`, () => startOne({ projectId, sprintId: next.id }))
    : undefined
  const planNextSprintNow = () => {
    if (!projectId) return
    if (next) navigate(planSprintPath(key, next.id))
    else run(`Sprint ${nextNumber} was not planned`, () => planNext({ projectId }), s => navigate(planSprintPath(key, (s as { id: string }).id)))
  }
  const onFinish = () => {
    if (!current) return
    const open = current.counts.total - current.counts.DONE
    if (open === 0) run(`${current.title} was not finished`, () => finish({ projectId: current.projectId }))
    else setDialog('finish')
  }

  // What they may not do isn't offered: the page says why once (tasks.md T5b).
  const actions: PhoneAction[] | null = !series || why ? null : hasSeries
    ? [
        ...(startNext && next ? [{ label: `Start ${next.title}`, onSelect: startNext }] : []),
        { label: `Plan Sprint ${nextNumber}`, onSelect: planNextSprintNow },
        { label: 'Sprint length…', onSelect: () => setDialog('length') },
      ]
    : [{ label: 'Start sprints', onSelect: () => setDialog('start') }]
  const onPhone = usePhoneActions(actions)

  if (read.failedWithoutData) return read.nudge
  if (!series || !projectId) return <p className="px-6 py-6 text-small text-text-muted max-lg:px-4">Loading the sprints…</p>

  const upcomingLast = series.upcoming.at(-1) ?? newest
  const lengthDays = series.lengthDays ?? 14
  const seriesFrom = (current ?? next ?? newest)?.startDate ?? null
  const primary = !mayChange ? null : hasSeries
    ? <Button onClick={planNextSprintNow}>Plan Sprint {nextNumber}</Button>
    : <Button onClick={() => setDialog('start')}>Start sprints</Button>

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex min-h-0 flex-1 flex-col px-6 py-6 max-lg:px-3 max-lg:py-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-h2 font-medium text-text-primary max-lg:hidden">Sprints</h2>
            {hasSeries && (
              <p className="text-small text-text-muted">
                <span className="max-lg:hidden">{seriesLine(lengthDays, seriesFrom)}</span>
                <span className="lg:hidden">{seriesLine(lengthDays, seriesFrom, true)}</span>
                {' '}
                {mayChange && <button type="button" onClick={() => setDialog('length')} className={`${QUIET_LINK} max-lg:hidden`}>Sprint length…</button>}
              </p>
            )}
            {read.nudge}
            <PageRoleLine projectId={projectId} when={!mayChange} className="pt-2" />
          </div>
          <div className={`flex shrink-0 items-center gap-2 ${onPhone ? 'max-lg:hidden' : ''}`}>{primary}</div>
        </div>

        {!hasSeries ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <EmptyState
              title="No sprints yet"
              hint="Sprints are optional: time boxes of the same length, one after another, that you plan tasks into. Start sprints asks how long each is and when the first begins."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-4 max-lg:mt-3">
            {current ? (
              <CurrentSprintCard
                sprint={current} tasks={currentTasks as SprintCard[] | undefined} projectKey={key} why={why}
                workroomHref={workroomHref} onFinish={onFinish} onRename={() => setDialog('rename')}
              />
            ) : (
              <p className="rounded-xl border border-border bg-card px-4 py-3 text-small text-text-muted max-lg:px-3">
                {next
                  ? `No sprint is in progress. ${mayChange ? `Start ${next.title} when its plan is ready.` : `${next.title} is planned next.`}`
                  : `No sprint is in progress, and none is planned.${mayChange ? ` Plan Sprint ${nextNumber} to start it.` : ''}`}
              </p>
            )}
            <UpcomingSprints
              sprints={series.upcoming} projectKey={key} mayPlan={mayChange} onStartNext={startNext}
              addAhead={series.mayPlanAhead && mayChange && series.upcoming.length > 0 && upcomingLast
                ? { label: `Plan Sprint ${upcomingLast.number + 1} ahead`, onAdd: () => run('The next sprint was not planned', () => planNext({ projectId })) }
                : undefined}
            />
            {series.past.length > 0 && (
              <p>
                <button type="button" onClick={() => setDialog('past')} className={`rounded text-small text-text-muted hover:underline ${FOCUS_RING} max-lg:min-h-11`}>
                  Past sprints ({series.past.length}) ›
                </button>
              </p>
            )}
          </div>
        )}
      </div>

      {dialog === 'start' && (
        <StartSprintsDialog onCancel={() => setDialog(null)} onStart={(startDate, days) => run('The sprints were not started', () => start({ projectId, startDate, days }))} />
      )}
      {dialog === 'length' && (
        <SprintLengthDialog days={lengthDays} onCancel={() => setDialog(null)} onSave={days => run('The length was not changed', () => setLength({ projectId, days }))} />
      )}
      {dialog === 'rename' && current && (
        <RenameSprintDialog number={current.number} name={current.name} onCancel={() => setDialog(null)}
          onSave={name => run(`${current.title} was not renamed`, () => update({ sprintId: current.id, name }))} />
      )}
      {dialog === 'finish' && current && (
        <FinishSprintDialog
          title={current.title} done={current.counts.DONE} open={current.counts.total - current.counts.DONE}
          next={next ? { title: next.title, startDate: next.startDate, finishDate: next.finishDate } : { title: `Sprint ${current.number + 1}` }}
          onCancel={() => setDialog(null)}
          onFinish={unfinished => run(`${current.title} was not finished`, () => finish({ projectId: current.projectId, unfinished }))}
        />
      )}
      {dialog === 'past' && <PastSprintsDialog sprints={series.past} projectKey={key} onClose={() => setDialog(null)} />}
      {attention.dialog}
    </div>
  )
}
