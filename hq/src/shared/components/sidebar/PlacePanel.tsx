import { Fragment } from 'react'
import { Link } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { FOCUS_RING, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { AuthedAgentAvatar } from '../AuthedAgentAvatar'
import type { PlaceNav, PlaceNavSection } from '../../layouts/placeNavTypes'
import { sectionIcon } from './sectionIcons'
import { YOUR_SPACE_HREF, YOUR_SPACE_MARK } from './spaceNav'

function countTone(tone: PlaceNavSection['tone']): string {
  return tone === 'needs' ? 'text-warning' : tone === 'live' ? 'text-success' : 'text-text-muted'
}

export function PlaceNavAvatar({ nav, size }: { nav: PlaceNav; size: 'sm' | 'md' }) {
  const { data: user } = useAuth()
  if (nav.kind === 'agent') return <AuthedAgentAvatar name={nav.name} avatarUrl={nav.avatarUrl} size="sm" />
  // Your space, as the Personal place or as a space, is drawn from its one seed.
  const yours = nav.kind === 'space' || (nav.kind === 'spaceGroup' && nav.homePath === YOUR_SPACE_HREF)
  return <PlaceAvatar kind="project" id={yours ? YOUR_SPACE_MARK : nav.id ?? user?.id ?? nav.name} name={nav.name} size={size} />
}

function SectionLink({ nav, section, onNavigate }: {
  nav: PlaceNav
  section: PlaceNavSection
  onNavigate?: () => void
}) {
  const on = section.id === nav.current
  const Icon = sectionIcon(nav.kind, section.id)
  return (
    <Link
      to={section.href}
      onClick={onNavigate}
      aria-current={on ? 'page' : undefined}
      className={`relative flex items-center gap-3 rounded-lg px-2 py-1.5 ${FOCUS_RING} ${
        on ? ROW_CHOSEN : `${ROW_ITEM} [&_svg]:text-text-muted hover:[&_svg]:text-text-primary`
      }`}
    >
      <Icon size={16} className="shrink-0" />
      <span className="flex-1 truncate text-body">{section.label}</span>
      {section.count && <span className={`-ml-1.5 shrink-0 text-small ${countTone(section.tone)}`}>{section.count}</span>}
    </Link>
  )
}

/**
 * A place's menu, in its panel, beside the rail or in the phone's drawer: every section of the place with its count, the one
 * shown marked, under small group labels with nothing nested.
 */
export function PlaceSections({ nav, onNavigate }: { nav: PlaceNav; onNavigate?: () => void }) {
  if (nav.pending) {
    return (
      <div data-testid="place-sections-pending" aria-busy="true" aria-label={`${nav.name} sections, loading`} className="space-y-0.5">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
            <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-surface-2" />
            <div className="h-4 flex-1 animate-pulse rounded bg-surface-2" />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div role="list" aria-label={`${nav.name} sections`} className="space-y-0.5">
      {nav.sections.map((s, i) => {
        const startsGroup = i > 0 && s.group !== nav.sections[i - 1].group
        return (
          <Fragment key={s.id}>
            {startsGroup && (!s.group
              ? <div aria-hidden className="mx-2 my-1.5 border-t border-border-subtle" />
              : <div className="px-2 pt-3 pb-0.5 text-micro font-medium uppercase tracking-wide text-text-muted">{s.group}</div>)}
            <div role="listitem"><SectionLink nav={nav} section={s} onNavigate={onNavigate} /></div>
          </Fragment>
        )
      })}
    </div>
  )
}
