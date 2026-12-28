import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { getProjectOverview, useQuery } from 'wasp/client/operations'
import { CARD_CLICKABLE, FOCUS_RING, StatePill } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { AgentFaceData } from '@agenthix/ui/people'
import { StaleLine, TryAgainKept } from '../../../shared/StaleLine'
import { ProjectQuestions, useProjectQuestions } from '../../../questions/components/ProjectQuestions'
import { milestonePageHref } from '../../planning/components/links'
import { ProgressBar } from '../../planning/components/marks'
import type { OverviewMilestone, ProjectOverviewAnswer } from '../../planning/overviewRead'
import { ANOTHER_PROJECT } from '../../planning/roadmapWords'
import { SprintCount, SprintNow, useSprintNow } from '../../sprints/SprintNow'
import { IssuesSection } from '../../work/components/IssuesSection'
import { NeedItem } from '../../work/components/NeedItem'
import { useGoToList } from '../../work/components/useGoToList'
import { useToday } from '../../work/components/useToday'
import { WorkCounts } from '../../work/components/WorkCounts'
import { NextSection, NowSection } from '../../work/components/WorkSections'
import { lateCard, needCard, needUnread, runningCard, weekCard } from '../../work/components/workWords'
import type { NeedRow } from '../../work/needs'
import { dayWords, taskHref, whenMilestone } from './overviewWords'
import { TAP_LINE } from './tapLine'

const REFRESH_MS = 15_000

/** How the project is going, as its Overview and the agents beside it both read it: one read. */
export function useProjectOverview(projectId: string) {
  const { now, args } = useToday()
  const query = useQuery(getProjectOverview, { projectId, ...args }, { refetchInterval: REFRESH_MS })
  return { now, today: args.today, query, data: query.data as ProjectOverviewAnswer | undefined }
}

function Part({ title, to, link, children }: { title: string; to?: string; link?: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-body font-medium text-text-primary">{title}</h2>
        {to && <Link to={to} className={`rounded text-small text-link hover:underline ${TAP_LINE} ${FOCUS_RING}`}>{link} →</Link>}
      </div>
      {children}
    </section>
  )
}

/** One side of a milestone's total: the same two lines on every card, however many projects take part (RD13). */
function Side({ label, count }: { label: string; count: { done: number; total: number } | null }) {
  return (
    <span className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-2 text-small text-text-secondary">
      <span className="truncate">{label}</span>
      <span>{count && <ProgressBar {...count} />}</span>
      <span className="tabular-nums">{count ? `${count.done} of ${count.total}` : 'None'}</span>
    </span>
  )
}

function MilestoneCard({ milestone: m, today }: { milestone: OverviewMilestone; today: string }) {
  const { done, total, atRisk } = m.total
  return (
    <Link to={milestonePageHref(m.milestone)!} className={`block rounded-xl border bg-card px-4 py-3 ${CARD_CLICKABLE}`}>
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-body font-medium text-text-primary" title={m.milestone.name}>{m.milestone.name}</span>
        {atRisk > 0 && <span className="shrink-0"><StatePill tone="warning">{atRisk} at risk</StatePill></span>}
      </span>
      <span className="mt-0.5 block text-small text-text-muted">{m.milestone.key ?? ANOTHER_PROJECT} · {whenMilestone(m.milestone.date, today)}{m.movedFrom && ` · was ${dayWords(m.movedFrom, today)}`}</span>
      {total > 0 ? (
        <>
          <span className="mb-2 mt-3 block text-body font-medium tabular-nums text-text-primary">{done} of {total} done</span>
          <ProgressBar done={done} total={total} thick />
          <span className="mt-3 block space-y-1"><Side label="This project" count={m.split.here} /><Side label="Other projects" count={m.split.others} /></span>
        </>
      ) : <span className="mt-3 block text-small text-text-muted">Nothing in it yet</span>}
    </Link>
  )
}

/** Three across where there is room; none of them, no group. */
function MilestoneGroup({ title, milestones, today }: { title: string; milestones: readonly OverviewMilestone[]; today: string }) {
  if (milestones.length === 0) return null
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-small text-text-secondary">{title}</h3>
      <div className="grid grid-cols-1 gap-3 @md:grid-cols-2 @2xl:grid-cols-3">
        {milestones.map((m, i) => <MilestoneCard key={m.milestone.id ?? `out-of-sight-${i}`} milestone={m} today={today} />)}
      </div>
    </section>
  )
}

function NoTasks({ onNewTask, mayAct }: { onNewTask?: () => void; mayAct: boolean }) {
  return (
    <div data-testid="work-empty">
      <p className="text-body font-medium text-text-primary">No tasks yet</p>
      {onNewTask && <p className="mt-0.5 text-small text-text-muted">Say what needs doing{mayAct && ', and an agent can start on it'}.</p>}
      {onNewTask && <button type="button" className={`mt-2 rounded text-small text-link hover:underline ${TAP_LINE} ${FOCUS_RING}`} onClick={onNewTask}>New task</button>}
    </div>
  )
}

/**
 * A project's Overview (Home and Questions spec, Home and a project's overview): four counts, then Questions, Issues, Now and Next, and
 * its milestones. A list with nothing in it isn't shown. Who doesn't see the work is told of its tasks and nothing that
 * runs, failed or waits.
 */
export function OverviewBody({ project, home, agents, mayAct, mayPlan = false, seesWork = true, onNewTask }: {
  project: { id: string; key: string }
  home: string
  agents: AgentFaceData[]
  /** The reader does the project's work: they answer, run and assign from here. */
  mayAct: boolean
  /** They plan it: they finish its sprint. */
  mayPlan?: boolean
  seesWork?: boolean
  onNewTask?: () => void
}) {
  const { today, query, data } = useProjectOverview(project.id)
  const now = new Date()
  const read = useBackgroundRead(query, { what: 'How the project is going', pollMs: REFRESH_MS })
  const questions = useProjectQuestions(project.id)
  const sprint = useSprintNow(project.id)
  const { all, go } = useGoToList()
  if (!data) return read.failedWithoutData ? <TryAgainKept>{read.nudge}</TryAgainKept> : <p className="text-small text-text-muted">Loading…</p>
  const { milestones, counts, needs, work } = data
  const opensAt = (row: { key: string }) => taskHref(home, project.key, row.key)
  const item = (row: NeedRow) => (
    <NeedItem
      key={row.task.id} row={row} now={now} mayAct={mayAct} agents={agents} onChanged={() => void query.refetch()}
      opensAt={(r, waiting) => taskHref(home, project.key, r.task.key, waiting)}
    />
  )
  const asks = needs.filter(n => n.kind === 'asks'), issues = needs.filter(n => n.kind !== 'asks')
  const own = questions.open.filter(q => q.forMe), mine = needs.filter(n => n.mine)
  const week = sprint.current ? [] : [weekCard(work.counts)]
  const cards = [
    ...(seesWork ? [questions.query.data ? needCard(own.length + mine.length, own.filter(q => q.holdsUpWork).length + mine.length) : needUnread(!!questions.query.error), runningCard(work.counts)] : []),
    lateCard(work.counts), ...week,
  ]
  const tasks = `${home}?tool=tasks`
  const lists = { now, today, opensAt, all, rest: tasks }
  const hasMilestones = milestones.ours.length + milestones.others.length > 0
  return (
    <div className="@container relative min-w-0 space-y-4" data-testid="overview-body">
      {/* In room it keeps, so nothing below moves. */}
      <div className="-mt-4 mb-1 min-h-5"><StaleLine reads={[read, questions.read, sprint.read]} /></div>
      {counts.total === 0
        ? <div className="rounded-xl border border-border bg-card px-4 py-3"><NoTasks onNewTask={onNewTask} mayAct={mayAct} /></div>
        : <WorkCounts cards={cards} onGo={go} last={sprint.current && <SprintCount sprint={sprint.current} />} />}
      <ProjectQuestions key={project.id} projectId={project.id} of={questions} asks={asks.filter(n => n.mine).map(item)} othersAsks={asks.filter(n => !n.mine).map(item)} />
      <IssuesSection rows={issues.map(item)} />
      <SprintNow of={sprint} projectKey={project.key} mayPlan={mayPlan} onFinished={() => void query.refetch()} />
      <NowSection list={work.now} {...lists} />
      <NextSection list={work.next} sprint={sprint.current?.title} {...lists} />
      {counts.total > 0 && work.now.rows.length + work.next.rows.length === 0 && (
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-body text-text-muted">
          Nothing is in progress or next. <Link to={tasks} className={`rounded text-link hover:underline ${TAP_LINE} ${FOCUS_RING}`}>See its tasks</Link>
        </p>
      )}
      {hasMilestones && (
        <Part title="Milestones" to={`${home}?tool=roadmap`} link="Roadmap">
          <div className="space-y-4">
            <MilestoneGroup title="This project’s milestones" milestones={milestones.ours} today={today} />
            <MilestoneGroup title="Other milestones we’re part of" milestones={milestones.others} today={today} />
          </div>
        </Part>
      )}
    </div>
  )
}
