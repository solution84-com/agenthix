import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { FOCUS_RING, NativeSelect } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppShell } from '../../../shared/layouts/AppShell'
import { RoadmapView } from '../components/roadmap/RoadmapView'
import { PROJECT_PARAM, ROADMAP_HREF } from '../paths'
import { projectLabel } from '../roadmapProjects'
import { useRoadmapProjects } from '../useRoadmapProjects'

function Frame({ project, children }: { /** The one looked at: the panel that names it may be out of sight. */ project?: string; children: ReactNode }) {
  return (
    <AppShell breadcrumbs={project ? [{ label: 'Roadmap', href: ROADMAP_HREF }, { label: project }] : [{ label: 'Roadmap' }]}>
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">{children}</main>
    </AppShell>
  )
}

/** Roadmap on the rail (RD1): every project the person can open, or the one its panel, or on a phone the menu at the top, chose. */
export function RoadmapPage() {
  const [params, setParams] = useSearchParams()
  const { query, projects } = useRoadmapProjects()
  const read = useBackgroundRead(query, { what: 'The roadmap' })
  const key = params.get(PROJECT_PARAM)
  if (read.failedWithoutData) return <Frame><div className="px-6 py-6 max-lg:px-3">{read.nudge}</div></Frame>
  if (!projects) return <Frame><p className="px-6 py-6 text-small text-text-muted max-lg:px-3">Loading…</p></Frame>
  const chosen = key ? projects.find(p => p.key === key) : undefined
  if (key && !chosen) return <Frame><NoSuchProject /></Frame>
  const choose = (next: string) => setParams((now) => {
    const p = new URLSearchParams(now)
    if (next) p.set(PROJECT_PARAM, next)
    else p.delete(PROJECT_PARAM)
    return p
  })
  return (
    <Frame project={chosen && projectLabel(chosen)}>
      <RoadmapView
        key={chosen?.id ?? 'all'} only={chosen?.id} projects={projects}
        chooser={(
          <NativeSelect aria-label="Project" className="w-48 lg:hidden" value={chosen?.key ?? ''} onChange={e => choose(e.target.value)}>
            <option value="">All projects</option>
            {projects.map(p => <option key={p.id} value={p.key}>{projectLabel(p)}</option>)}
          </NativeSelect>
        )}
      />
    </Frame>
  )
}

/** The same words for one that isn't there and one the person can't see (access.md A3). */
function NoSuchProject() {
  return (
    <div className="space-y-2 px-6 py-6 max-lg:px-3">
      <h1 className="text-h2 font-medium text-text-primary">Nothing here</h1>
      <p className="text-body text-text-secondary">
        This project doesn't exist, or you can't see it. <Link to={ROADMAP_HREF} className={`rounded text-link hover:underline ${FOCUS_RING}`}>See every project's roadmap</Link>
      </p>
    </div>
  )
}
