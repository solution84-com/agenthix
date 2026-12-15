import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { getMilestoneByKey, useQuery } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { Button } from '@agenthix/ui/primitives'
import { PlaceDrillMobileHeader } from '../../../places/components/PlaceDrillMobileHeader'
import { placeNavOf } from '../../../places/placeNav'
import { sectionHref } from '../../../places/placeSections'
import { AppShell } from '../../../shared/layouts/AppShell'
import { placeHeadCrumbs } from '../../place/placeHeadCrumbs'
import { useProjectPlace } from '../../place/useProjectPlace'
import { MilestonePage } from '../components/item/MilestonePage'
import { useLivePlan } from '../components/useLivePlan'
import { ROADMAP_HREF, ROADMAP_SECTION } from '../paths'

/** As the roadmap's: what is out of the person's sight counts here too, and isn't told. */
const MILESTONE_REFRESH_MS = 30_000

/** A milestone at `/milestones/WEB-42`, in its project with its menu beside it, the breadcrumb through its Roadmap. */
export function MilestoneRoutePage() {
  const { milestoneKey = '' } = useParams<{ milestoneKey: string }>()
  const { project, place } = useProjectPlace(/^([A-Z]{2,6})-\d+$/.exec(milestoneKey)?.[1])
  const back = place ? sectionHref(place, ROADMAP_SECTION) : ROADMAP_HREF
  const nav = place ? placeNavOf(place, ROADMAP_SECTION) : null
  return (
    <AppShell
      breadcrumbs={[...placeHeadCrumbs(place, project?.name), { label: 'Roadmap', href: back }, { label: milestoneKey }]}
      placeNav={nav} mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={milestoneKey} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {place?.notice}
        <MilestoneByKey key={milestoneKey} milestoneKey={milestoneKey} back={back} />
      </main>
    </AppShell>
  )
}

function MilestoneByKey({ milestoneKey, back }: { milestoneKey: string; back: string }) {
  const navigate = useNavigate()
  // Once it is deleted from here, the read that follows finds nothing, which isn't news to the person leaving.
  const [deleted, setDeleted] = useState(false)
  const query = useQuery(getMilestoneByKey, { milestoneKey }, { refetchInterval: MILESTONE_REFRESH_MS, enabled: !deleted })
  const read = useBackgroundRead(query, { what: milestoneKey, pollMs: MILESTONE_REFRESH_MS })
  const m = query.data
  useLivePlan(m ? [m.project.id, ...m.tasks.map(t => t.project.id)] : [], () => { void query.refetch() })
  if (deleted) return null
  // Not found, or not this person's to see: one answer (access.md A3), and it takes the place of what was shown.
  if (query.error && isFinal(query.error)) return <NoMilestone onBack={() => navigate(back)} />
  if (read.failedWithoutData) return <div className="px-6 py-6 max-sm:px-3">{read.nudge}</div>
  if (!m) return <p className="px-6 py-6 text-small text-text-muted max-sm:px-3">Loading…</p>
  return (
    <>
      {read.nudge && <div className="px-6 pt-2 max-sm:px-3">{read.nudge}</div>}
      <MilestonePage milestone={m} refreshMs={MILESTONE_REFRESH_MS} onDeleted={() => { setDeleted(true); navigate(back) }} />
    </>
  )
}

function NoMilestone({ onBack }: { onBack: () => void }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-h2 font-medium text-text-primary">Nothing here</h1>
      <p className="mt-2 text-body text-text-secondary">This milestone doesn’t exist, or you can’t see it.</p>
      <div className="mt-5 flex justify-center"><Button variant="secondary" onClick={onBack}>Back to Roadmap</Button></div>
    </div>
  )
}
