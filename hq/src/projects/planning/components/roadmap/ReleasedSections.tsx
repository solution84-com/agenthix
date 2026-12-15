import { useState, type ReactNode } from 'react'
import { getReleasedMilestones, useQuery } from 'wasp/client/operations'
import { Button } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useLivePlan } from '../useLivePlan'
import type { RoadmapSection } from '../../roadmapRead'

/** As many as the server answers at a time. */
const PAGE = 10

type Draw = (section: RoadmapSection) => ReactNode

/**
 * The released milestones (RD2), newest first, under the rest and folded, ten at a time. Each page is a read of its own, so one
 * that fails says so in its own place and the roadmap above stays.
 */
export function ReleasedSections({ projectId, flow, total, live, draw }: { projectId?: string; flow: boolean; total: number; /** The projects whose changes are told. */ live: readonly (string | undefined)[]; draw: Draw }) {
  const [pages, setPages] = useState(1)
  if (total === 0) return null
  const left = total - pages * PAGE
  return (
    <>
      {Array.from({ length: pages }, (_, n) => <ReleasedPage key={n} projectId={projectId} flow={flow} skip={n * PAGE} live={live} draw={draw} />)}
      {left > 0 && <Button variant="secondary" size="sm" onClick={() => setPages(pages + 1)}>Show {Math.min(left, PAGE)} more released</Button>}
    </>
  )
}

function ReleasedPage({ projectId, flow, skip, live, draw }: { projectId?: string; flow: boolean; skip: number; live: readonly (string | undefined)[]; draw: Draw }) {
  const query = useQuery(getReleasedMilestones, { projectId, flow, skip })
  useLivePlan(live, () => { void query.refetch() })
  const read = useBackgroundRead(query, { what: 'The released milestones' })
  if (read.failedWithoutData) return <>{read.nudge}</>
  if (!query.data) return <p className="py-2 pl-7 text-small text-text-muted max-sm:pl-0">Loading…</p>
  return <>{read.nudge}{query.data.sections.map(draw)}</>
}
