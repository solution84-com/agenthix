import { useId } from 'react'
import { StatePill } from '@agenthix/ui/primitives'
import { CardLink } from '../../components'
import { sitePath } from '../../shell/menu'
import { siteLine } from './dashboardWords'
import type { FleetHost } from './types'
import { cardName, describeSite } from './words'

/**
 * A site hanging from HQ (board *Proposal*, 6): its name, its state, and one line — what it is, its machines when it has several,
 * its runs, its fullest disk, and a planned change or an overdue backup. The whole tile opens the site's page.
 */
export function SiteTile({ host, members, now, compact = false }: { host: FleetHost; members: FleetHost[]; now: Date; compact?: boolean }) {
  const words = describeSite(host, members, now)
  const name = cardName(host)
  const titleId = useId()
  return (
    <article aria-label={name} className="flex">
      <CardLink
        to={sitePath(host.fingerprint)}
        labelledBy={titleId}
        className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 border border-border bg-card ${compact ? 'rounded-lg px-3 py-2' : 'rounded-xl px-4 py-2.5'}`}
      >
        <h3 id={titleId} className="min-w-0 truncate text-body font-semibold text-text-primary">{name}</h3>
        <StatePill tone={words.tone}>{words.label}</StatePill>
        <p className="min-w-0 basis-full text-small text-text-secondary sm:basis-auto sm:flex-1 sm:text-right">{siteLine(host, now, members)}</p>
      </CardLink>
    </article>
  )
}
