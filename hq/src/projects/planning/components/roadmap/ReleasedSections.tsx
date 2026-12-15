import { useState, type ReactNode } from 'react'
import { getReleasedMilestones, useQuery } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useLivePlan } from '../useLivePlan'
import type { ChosenFilters } from '../../paths'
import type { RoadmapSection } from '../../roadmapTypes'
import { sectionKey } from '../../roadmapWords'

/** As many as the server answers at a time. */
const PAGE = 10

type Draw = (section: RoadmapSection, key: string) => ReactNode
/** What is read: the roadmap's own project, filters and whether it is a flow. */
type Asked = ChosenFilters & { projectId?: string; flow: boolean }

/**
 * The released milestones (RD2), newest first, under the rest and folded, ten at a time. Each page is a read of its own, so one
 * that fails says so in its own place and the roadmap above stays.
 */
export function ReleasedSections({ asked, total, live, draw }: { asked: Asked; total: number; /** The projects whose changes are told. */ live: readonly (string | undefined)[]; draw: Draw }) {
  const [pages, setPages] = useState(1)
  if (total === 0) return null
  const left = total - pages * PAGE
  return (
    <div className="space-y-2 border-t border-border-subtle pt-3">
      {Array.from({ length: pages }, (_, n) => <ReleasedPage key={n} asked={asked} skip={n * PAGE} live={live} draw={draw} />)}
      {left > 0 && <Button variant="secondary" size="sm" onClick={() => setPages(pages + 1)}>Show {Math.min(left, PAGE)} more released</Button>}
    </div>
  )
}

function ReleasedPage({ asked, skip, live, draw }: { asked: Asked; skip: number; live: readonly (string | undefined)[]; draw: Draw }) {
  const query = useQuery(getReleasedMilestones, { ...asked, skip })
  useLivePlan(live, () => { void query.refetch() })
  const read = useBackgroundRead(query, { what: 'The released milestones' })
  if (read.failedWithoutData) return <>{read.nudge}</>
  if (!query.data) return <p className="py-2 pl-7 text-small text-text-muted max-sm:pl-0">Loading…</p>
  return <>{read.nudge}{query.data.sections.map((s, n) => draw(s, sectionKey(s, n)))}</>
}
