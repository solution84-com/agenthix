import { Link } from 'react-router'
import { FOCUS_RING, FOCUS_RING_INSET, PlaceAvatar, ROW_ITEM } from '@agenthix/ui/primitives'
import { milestoneHref } from '../../projects/planning/components/links'
import { ProgressBar } from '../../projects/planning/components/marks'
import { dayWords, whenMilestone } from '../../projects/place/overview/overviewWords'
import { SPACE_PATH } from '../../chat/chatPlacePaths'
import type { HomeProject } from '../myWork'

/** What a project's line says: what needs the person, runs and is late, or how many are open; to someone who has its tasks and not its work, no word of what an agent does. */
export function projectLine(p: Pick<HomeProject, 'needsYou' | 'running' | 'late' | 'open'>): string {
  const parts = [
    p.needsYou > 0 ? `${p.needsYou} ${p.needsYou === 1 ? 'needs' : 'need'} you` : null,
    p.running > 0 ? `${p.running} running` : null,
    p.late > 0 ? `${p.late} late` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : p.open > 0 ? `${p.open} open` : 'No open tasks'
}

/** The person's projects (H4), those they pinned first. */
export function HomeProjects({ projects, more }: { projects: readonly HomeProject[]; more: number }) {
  return (
    <section aria-labelledby="home-projects" className="rounded-xl border border-border bg-card">
      <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
        <h2 id="home-projects" className="text-body font-medium text-text-primary">Projects</h2>
        <Link to="/projects" className={`rounded text-small text-link hover:underline ${FOCUS_RING}`}>{more > 0 ? `${more} more` : 'All projects'}</Link>
      </div>
      {projects.length === 0 ? <p className="px-4 pb-3 text-small text-text-muted">You are in no project yet.</p> : (
        <ul>
          {projects.map(p => (
            <li key={p.id} className="border-t border-border-subtle">
              <Link to={p.personalSpace ? SPACE_PATH : `/projects/${p.key}`} className={`flex min-h-13 items-center gap-2.5 px-4 py-2 ${FOCUS_RING_INSET} ${ROW_ITEM}`}>
                <PlaceAvatar kind="project" id={p.id} name={p.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-text-primary">{p.personalSpace ? 'Your space' : p.name}</span>
                  <span className={`block text-small ${p.needsYou > 0 ? 'text-text-primary' : 'text-text-muted'}`}>{projectLine(p)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Each project's next milestone, soonest first (H13): its date, its earlier one if that moved, and how far it is. */
export function HomeMilestones({ projects, today }: { projects: readonly HomeProject[]; today: string }) {
  const next = projects.flatMap(p => (p.milestone ? [{ p, m: p.milestone }] : [])).sort((a, b) => (a.m.date ?? '9999').localeCompare(b.m.date ?? '9999'))
  if (next.length === 0) return null
  return (
    <section aria-labelledby="home-milestones" className="rounded-xl border border-border bg-card">
      <h2 id="home-milestones" className="px-4 py-2.5 text-body font-medium text-text-primary">Next milestones</h2>
      <ul>
        {next.map(({ p, m }) => (
          <li key={m.key} className="border-t border-border-subtle">
            <Link to={milestoneHref(m.key)} className={`flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 ${FOCUS_RING_INSET} ${ROW_ITEM}`}>
              <span className="min-w-0 flex-1 basis-60">
                <span className="block text-body text-text-primary wrap-anywhere">{m.name}</span>
                <span className="block text-small text-text-muted">{p.name} · {whenMilestone(m.date, today)}{m.movedFrom && ` · was ${dayWords(m.movedFrom, today)}`}</span>
              </span>
              <span className="w-28 shrink-0 text-small tabular-nums text-text-secondary">
                {m.total > 0 ? <><span className="mb-1 block">{m.done} of {m.total} done</span><ProgressBar done={m.done} total={m.total} /></> : 'Nothing in it yet'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
