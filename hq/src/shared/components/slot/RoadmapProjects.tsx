import { Fragment, useState, type ComponentType, type ReactNode } from 'react'
import { Link } from 'react-router'
import { getPins, useQuery } from 'wasp/client/operations'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { roadmapHref, type RoadmapMode } from '../../../projects/planning/paths'
import { projectLabel, type ListedProject } from '../../../projects/planning/roadmapProjects'
import { PLACE_ICONS } from '../sidebar/placeIcons'
import type { PinRef } from '../sidebar/projectChoices'
import { ProjectGroups } from '../sidebar/ProjectGroups'
import { FindField } from './ListPanel'

const AllIcon = PLACE_ICONS.roadmap

/**
 * Which roadmap is looked at (roadmap.md RD1), in the panel beside the rail and at the top of the page on a phone: a box that
 * finds any project by name, All projects, and those the person pinned or opened last. Never every project, however many there are.
 */
export function RoadmapProjects({ projects, chosenId, mode, phone, onChoose, Body = Fragment }: {
  projects: readonly ListedProject[]
  /** The one looked at; null for All projects, undefined where no roadmap is shown. */
  chosenId?: string | null
  /** A choice keeps the view. */
  mode: RoadmapMode
  phone: boolean
  onChoose?: () => void
  /** What the list scrolls in, under the box. */
  Body?: ComponentType<{ children: ReactNode }>
}) {
  const [search, setSearch] = useState('')
  const { data: pins } = useQuery(getPins)
  const all = chosenId === null
  return (
    <>
      <FindField label="Find a project" value={search} onChange={setSearch} />
      <Body>
        <Link
          to={roadmapHref({ mode })} onClick={onChoose} aria-current={all ? 'page' : undefined}
          className={`flex items-center gap-2 rounded-lg px-2 ${phone ? 'py-2.5' : 'py-1.5'} text-body ${all ? ROW_CHOSEN : ROW_ITEM} ${FOCUS_RING_INSET}`}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-text-secondary"><AllIcon size={13} aria-hidden /></span>
          <span className="truncate">All projects</span>
        </Link>
        <ProjectGroups
          projects={projects.map(p => ({ ...p, name: projectLabel(p) }))} pins={(pins ?? []) as PinRef[]} search={search} currentId={chosenId ?? null}
          hrefOf={p => roadmapHref({ projectKey: p.key, mode })} onChoose={onChoose} inPanel noPins={phone} noFallback
        />
      </Body>
    </>
  )
}
