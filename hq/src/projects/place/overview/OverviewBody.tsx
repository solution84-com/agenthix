import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { getProjectOverview, useQuery } from 'wasp/client/operations'
import { CARD_CLICKABLE, FOCUS_RING, StatePill } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { AgentFaceData } from '@agenthix/ui/people'
import { milestonePageHref } from '../../planning/components/links'
import { ProgressBar } from '../../planning/components/marks'
import type { OverviewMilestone, ProjectOverviewAnswer } from '../../planning/overviewRead'
import { ANOTHER_PROJECT } from '../../planning/roadmapWords'
import { SprintStateBar } from '../../sprints/SprintStateBar'
import { AttentionList, LIST, OverviewRow, TAP_LINE } from './AttentionList'
import { localDay, sinceWords, taskHref, whenMilestone } from './overviewWords'

const REFRESH_MS = 15_000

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
      <span className="mt-0.5 block text-small text-text-muted">{m.milestone.key ?? ANOTHER_PROJECT} · {whenMilestone(m.milestone.date, today)}</span>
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
 * A project's Overview in its three questions (roadmap.md RD13 to RD17): are we on track, what needs someone, what is
 * happening now. Who doesn't see the work is sent only what is late or at risk, and nothing that runs.
 */
export function OverviewBody({ project, home, agents, mayAct, onNewTask }: {
  project: { id: string; key: string }
  home: string
  agents: AgentFaceData[]
  /** The reader does the project's work: they answer, run and assign from here. */
  mayAct: boolean
  onNewTask?: () => void
}) {
  const now = new Date()
  const today = localDay(now)
  const query = useQuery(getProjectOverview, { projectId: project.id, today }, { refetchInterval: REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'How the project is going', pollMs: REFRESH_MS })
  const data = query.data as ProjectOverviewAnswer | undefined
  if (!data) return read.failedWithoutData ? read.nudge : <p className="text-small text-text-muted">Loading…</p>
  const { milestones, counts, running } = data
  return (
    <div className="@container min-w-0 space-y-6" data-testid="overview-body">
      {read.nudge}
      {milestones.ours.length + milestones.others.length > 0 && (
        <Part title="On track?" to={`${home}?tool=roadmap`} link="Roadmap">
          <div className="space-y-4">
            <MilestoneGroup title="This project’s milestones" milestones={milestones.ours} today={today} />
            <MilestoneGroup title="Other milestones we’re part of" milestones={milestones.others} today={today} />
          </div>
        </Part>
      )}
      <Part title="Needs attention">
        <AttentionList rows={data.attention} more={data.more} home={home} projectKey={project.key} agents={agents} mayAct={mayAct} now={now} onChanged={() => void query.refetch()} />
      </Part>
      <Part title="Now" to={`${home}?tool=tasks`} link="Tasks">
        <div className={LIST}>
          <div className="px-4 py-3">{counts.total > 0 ? <SprintStateBar counts={counts} /> : <NoTasks onNewTask={onNewTask} mayAct={mayAct} />}</div>
          {running.length > 0 && (
            <ul className="divide-y divide-border-subtle" aria-label="Running">
              {running.map(r => (
                <OverviewRow
                  key={r.task.id} href={taskHref(home, project.key, r.task.key)} title={r.task.title}
                  words={{ pill: 'Running', tone: 'neutral', why: [r.agent?.name, r.since ? sinceWords(r.since, now) : null].filter(Boolean).join(' · ') }}
                />
              ))}
            </ul>
          )}
        </div>
      </Part>
    </div>
  )
}
