import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { FOCUS_RING, PlaceAvatar } from '@agenthix/ui/primitives'
import { projectLabel, type ListedProject } from '../../roadmapProjects'
import type { OperationalLane } from '../../operationalLane'
import type { NoneShown, RoadmapGroup, RoadmapSection } from '../../roadmapTypes'
import { GROUP_TITLES, groupSaysProject, groupTitle, sectionKey } from '../../roadmapWords'

/** As the panel lists the projects, then what is in none of them. */
export function inPanelOrder(groups: readonly RoadmapGroup[], projects: readonly Pick<ListedProject, 'id'>[]): RoadmapGroup[] {
  const at = new Map(projects.map((p, n) => [p.id, n]))
  const place = (g: RoadmapGroup) => (g.project ? at.get(g.project.id) ?? projects.length : projects.length + 1)
  return [...groups].sort((a, b) => place(a) - place(b))
}

const milestones = (n: number) => (n === 1 ? '1 milestone' : `${n} milestones`)

/** A project with what is in it, or those out of sight, by project (RD2b): it folds. */
function FoldingGroup({ title, tile, count, children }: { title: string; tile?: ReactNode; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section aria-label={title} data-testid="roadmap-group" className="border-t border-border-subtle pt-3 first:border-0 first:pt-0">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex max-w-full items-center gap-2 rounded py-1 pr-2 text-left max-sm:min-h-11 ${FOCUS_RING}`}>
          <span className="p-0.5 text-text-muted">{open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</span>
          {tile}
          <span className="min-w-0 truncate text-h3 font-medium text-text-primary">{title}</span>
          {count > 0 && <span className="shrink-0 text-small text-text-muted">{milestones(count)}</span>}
        </button>
      </h2>
      {open && <div className="space-y-2 pt-1">{children}</div>}
    </section>
  )
}

/** The roadmap's groups (RD2b, RD2c), each drawing its milestones and what has none. */
export function RoadmapGroups({ groups, projects, drawSection, drawOperational, drawNone }: {
  groups: readonly RoadmapGroup[]
  projects: readonly ListedProject[]
  drawSection: (s: RoadmapSection, key: string, saysProject: boolean) => ReactNode
  drawOperational: (lane: OperationalLane, titled: boolean, project?: RoadmapGroup['project']) => ReactNode
  /** `project`: whose they are; none where they are of every project. */
  drawNone: (none: NoneShown, titled: boolean, project?: RoadmapGroup['project']) => ReactNode
}) {
  return inPanelOrder(groups, projects).map((g) => {
    const saysProject = groupSaysProject(g)
    const inside = <>{g.sections.map((s, n) => drawSection(s, sectionKey(s, n), saysProject))}{g.operational && drawOperational(g.operational, g.kind === 'operational', g.project)}{g.none && drawNone(g.none, g.kind === 'none', g.project)}</>
    if (g.kind === 'all' || g.kind === 'operational' || g.kind === 'none') return <div key={g.kind} className="space-y-2">{inside}</div>
    if (g.kind === 'own' || g.kind === 'others') {
      return (
        <section key={g.kind} aria-label={GROUP_TITLES[g.kind]} data-testid="roadmap-group" className="space-y-2">
          <h2 className="text-h3 font-medium text-text-primary">{GROUP_TITLES[g.kind]}</h2>
          {inside}
        </section>
      )
    }
    const listed = projects.find(p => p.id === g.project?.id)
    const title = g.project ? projectLabel(listed ?? g.project) : groupTitle(g) ?? GROUP_TITLES.unseen!
    return (
      <FoldingGroup key={g.project?.id ?? g.product?.id ?? g.kind} title={title} count={g.sections.length} tile={g.project && <PlaceAvatar kind="project" id={g.project.id} name={g.project.name} size="xs" />}>{inside}</FoldingGroup>
    )
  })
}
