import { useCallback, useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { getMilestoneByKey, getMilestoneElsewhere, useQuery } from 'wasp/client/operations'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { PlaceDrillMobileHeader } from '../../../places/components/PlaceDrillMobileHeader'
import { placeNavOf } from '../../../places/placeNav'
import { sectionHref } from '../../../places/placeSections'
import { AppShell } from '../../../shared/layouts/AppShell'
import { KeptWords, WordsKept } from '../../../shared/keptWords/KeptWords'
import { placeHeadCrumbs } from '../../place/placeHeadCrumbs'
import { useProjectPlace } from '../../place/useProjectPlace'
import { MilestoneElsewherePage } from '../components/item/MilestoneElsewherePage'
import { MilestonePage } from '../components/item/MilestonePage'
import { milestoneHref, NO_MILESTONE_AT, OPERATIONAL_AT } from '../components/links'
import { useLivePlan } from '../components/useLivePlan'
import { ROADMAP_HREF, ROADMAP_SECTION } from '../paths'
import { NoMilestoneRoute } from './NoMilestoneRoute'
import { OperationalRoute } from './OperationalRoute'
import { NOT_FOUND_CRUMB, NotFound } from '../../../notFound/NotFound'
import { noRecord } from '../../../notFound/notFoundWords'

/** As the roadmap's: what is out of the person's sight counts here too, and isn't told. */
const MILESTONE_REFRESH_MS = 30_000
const inIt = <T,>({ tasks }: { tasks: { cards: T[]; ungrouped: T[] } }): T[] => [...tasks.cards, ...tasks.ungrouped]

/** A milestone by its key, what has none, what is operational, or, where its project is out of the person's sight, at the address the roadmap gave them (RD10a). */
export function MilestoneRoutePage() {
  const { milestoneKey = '' } = useParams<{ milestoneKey: string }>()
  if (milestoneKey === NO_MILESTONE_AT) return <NoMilestoneRoute />
  if (milestoneKey === OPERATIONAL_AT) return <OperationalRoute />
  return /^[0-9a-f]{32}$/.test(milestoneKey) ? <MilestoneElsewhere key={milestoneKey} address={milestoneKey} /> : <MilestoneInItsProject milestoneKey={milestoneKey} />
}

/** At `/milestones/WEB-42`, in its project with its menu beside it, the breadcrumb through its Roadmap. */
function MilestoneInItsProject({ milestoneKey }: { milestoneKey: string }) {
  const { project, place } = useProjectPlace(/^([A-Z]{2,6})-\d+$/.exec(milestoneKey)?.[1])
  const back = place ? sectionHref(place, ROADMAP_SECTION) : ROADMAP_HREF
  const nav = place ? placeNavOf(place, ROADMAP_SECTION) : null
  const [missing, setMissing] = useState<string | null>(null)
  const onMissing = useCallback(() => setMissing(milestoneKey), [milestoneKey])
  const last = missing === milestoneKey ? NOT_FOUND_CRUMB : { label: milestoneKey }
  return (
    <AppShell
      breadcrumbs={[...placeHeadCrumbs(place, project?.name), { label: 'Roadmap', href: back }, last]}
      placeNav={nav} mobileHeader={nav ? <PlaceDrillMobileHeader nav={nav} backHref={back} title={last.label} /> : undefined}
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {place?.notice}
        <WordsKept key={milestoneKey}><MilestoneByKey milestoneKey={milestoneKey} back={back} onMissing={onMissing} /></WordsKept>
      </main>
    </AppShell>
  )
}

function MilestoneByKey({ milestoneKey, back, onMissing }: { milestoneKey: string; back: string; onMissing: () => void }) {
  const navigate = useNavigate()
  // Once it is deleted from here, the read that follows finds nothing, which isn't news to the person leaving.
  const [deleted, setDeleted] = useState(false)
  const query = useQuery(getMilestoneByKey, { milestoneKey }, { refetchInterval: MILESTONE_REFRESH_MS, enabled: !deleted })
  const read = useBackgroundRead(query, { what: milestoneKey, pollMs: MILESTONE_REFRESH_MS })
  const m = query.data
  useLivePlan(m ? [m.project.id, ...inIt(m).map(t => t.project.id)] : [], () => { void query.refetch() })
  const missing = !deleted && !!query.error && isFinal(query.error)
  useEffect(() => { if (missing) onMissing() }, [missing, onMissing])
  if (deleted) return null
  // Not found, or not this person's to see: one answer (access.md A3), and it takes the place of what was shown.
  if (missing) return <><NotFound words={noRecord('milestone', milestoneKey)} /><KeptWords /></>
  if (read.failedWithoutData) return <div className="px-6 py-6 max-sm:px-3">{read.nudge}</div>
  if (!m) return <p className="px-6 py-6 text-small text-text-muted max-sm:px-3">Loading…</p>
  return (
    <>
      {read.nudge && <div className="px-6 pt-2 max-sm:px-3">{read.nudge}</div>}
      <MilestonePage milestone={m} refreshMs={MILESTONE_REFRESH_MS} onDeleted={() => { setDeleted(true); navigate(back) }} />
    </>
  )
}

/** With no project to stand in, it stands in the Roadmap. Someone who sees its project after all is taken to its own page. */
function MilestoneElsewhere({ address }: { address: string }) {
  const { hash } = useLocation()
  const query = useQuery(getMilestoneElsewhere, { address }, { refetchInterval: MILESTONE_REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'The milestone', pollMs: MILESTONE_REFRESH_MS })
  const data = query.data, m = data?.opensAs === null ? data : undefined
  const gone = !!query.error && isFinal(query.error)
  useLivePlan(m ? inIt(m).map(t => t.project.id) : [], () => { void query.refetch() })
  if (data && data.opensAs !== null && !gone) return <Navigate to={`${milestoneHref(data.opensAs)}${hash}`} replace />
  return (
    <AppShell breadcrumbs={[{ label: 'Roadmap', href: ROADMAP_HREF }, gone ? NOT_FOUND_CRUMB : { label: m?.name || 'Milestone' }]}>
      <main className="min-w-0 flex-1 overflow-y-auto bg-surface-1 pb-8">
        {gone ? <NotFound words={noRecord('milestone')} />
          : !m ? (read.failedWithoutData ? <div className="px-6 py-6 max-sm:px-3">{read.nudge}</div> : <p className="px-6 py-6 text-small text-text-muted max-sm:px-3">Loading…</p>)
            : <>{read.nudge && <div className="px-6 pt-2 max-sm:px-3">{read.nudge}</div>}<MilestoneElsewherePage milestone={m} /></>}
      </main>
    </AppShell>
  )
}
