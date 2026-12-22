import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronDown } from 'lucide-react'
import { Button, PopSheet } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { RoadmapProjects } from '../../../shared/components/slot/RoadmapProjects'
import { AppShell } from '../../../shared/layouts/AppShell'
import { useRecordProjectOpen } from '../../place/recordPlaceOpen'
import { RoadmapView } from '../components/roadmap/RoadmapView'
import { PROJECT_PARAM, ROADMAP_HREF, roadmapModeOf, type RoadmapMode } from '../paths'
import { projectLabel, type ListedProject } from '../roadmapProjects'
import { useRoadmapProjects } from '../useRoadmapProjects'
import { NOT_FOUND_CRUMB, NotFound } from '../../../notFound/NotFound'
import { noRecord } from '../../../notFound/notFoundWords'

function Frame({ project, children }: { /** The one looked at: the panel that names it may be out of sight. */ project?: string; children: ReactNode }) {
  return (
    <AppShell breadcrumbs={project ? [{ label: 'Roadmap', href: ROADMAP_HREF }, { label: project }] : [{ label: 'Roadmap' }]}>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-surface-1">{children}</main>
    </AppShell>
  )
}

/** Roadmap on the rail (RD1): every project the person can open, or the one its panel, or on a phone the menu at the top, chose. */
export function RoadmapPage() {
  const [params] = useSearchParams()
  const { query, projects } = useRoadmapProjects()
  const read = useBackgroundRead(query, { what: 'The roadmap' })
  const key = params.get(PROJECT_PARAM)
  const chosen = key ? projects?.find(p => p.key === key) : undefined
  useRecordProjectOpen(chosen)
  if (read.failedWithoutData) return <Frame><div className="px-6 py-6 max-lg:px-3">{read.nudge}</div></Frame>
  if (!projects) return <Frame><p className="px-6 py-6 text-small text-text-muted max-lg:px-3">Loading…</p></Frame>
  if (key && !chosen) return <Frame project={NOT_FOUND_CRUMB.label}><NotFound words={{ ...noRecord('project', key), way: { label: "See every project's roadmap", href: ROADMAP_HREF } }} /></Frame>
  return (
    <Frame project={chosen && projectLabel(chosen)}>
      <RoadmapView key={chosen?.id ?? 'all'} only={chosen?.id} projects={projects} chooser={<Chooser projects={projects} chosen={chosen} mode={roadmapModeOf(params)} />} />
    </Frame>
  )
}

/** Which project's, where the panel beside the rail is out of sight: the same choices, in a sheet on a phone. */
function Chooser({ projects, chosen, mode }: { projects: readonly ListedProject[]; chosen?: ListedProject; mode: RoadmapMode }) {
  const [open, setOpen] = useState(false)
  const name = chosen ? projectLabel(chosen) : 'All projects'
  return (
    <span className="relative min-w-0 lg:hidden">
      <Button variant="secondary" aria-label={`Project: ${name}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} className="max-w-48">
        <span className="min-w-0 truncate">{name}</span><ChevronDown size={14} aria-hidden className="ml-1 shrink-0" />
      </Button>
      {open && (
        <PopSheet label="Project" role="dialog" align="left" onClose={() => setOpen(false)}>
          <RoadmapProjects projects={projects} chosenId={chosen?.id ?? null} mode={mode} phone onChoose={() => setOpen(false)} />
        </PopSheet>
      )}
    </span>
  )
}
