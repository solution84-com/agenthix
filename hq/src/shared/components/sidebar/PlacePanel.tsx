import { Fragment } from 'react'
import { Link } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { FOCUS_RING, PlaceAvatar, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { AuthedAgentAvatar } from '../AuthedAgentAvatar'
import type { PlaceNav, PlaceNavSection } from '../../layouts/placeNavTypes'
import { badgeOf, sectionIcon } from './sectionIcons'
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

function SectionLink({ nav, section, collapsed, onNavigate }: {
  nav: PlaceNav
  section: PlaceNavSection
  collapsed: boolean
  onNavigate?: () => void
}) {
  const on = section.id === nav.current
  const Icon = sectionIcon(nav.kind, section.id)
  const badge = badgeOf(section.count)
  const title = section.count ? `${section.label} · ${section.count}` : section.label
  return (
    <Link
      to={section.href}
      onClick={onNavigate}
      aria-current={on ? 'page' : undefined}
      aria-label={collapsed ? title : undefined}
      title={collapsed ? title : undefined}
      className={`relative flex items-center gap-3 rounded-lg ${FOCUS_RING} ${collapsed ? 'justify-center w-10 h-9 mx-auto' : 'px-2 py-1.5'} ${
        on ? ROW_CHOSEN : `${ROW_ITEM} [&_svg]:text-text-muted hover:[&_svg]:text-text-primary`
      }`}
    >
      <Icon size={16} className="shrink-0" />
      {!collapsed && <span className="flex-1 truncate text-body">{section.label}</span>}
      {!collapsed && section.count && <span className={`shrink-0 text-small ${countTone(section.tone)}`}>{section.count}</span>}
      {collapsed && badge && (
        <span
          data-testid="section-badge"
          className={`absolute top-0 right-0 min-w-[14px] h-3.5 px-0.5 flex items-center justify-center rounded-full text-surface-0 text-micro font-medium leading-none ${section.tone === 'needs' ? 'bg-warning' : section.tone === 'live' ? 'bg-success' : 'bg-text-muted'}`}
        >
          {badge}
        </span>
      )}
    </Link>
  )
}

/**
 * The drilled-in panel's list: every section of the place with its count, the one shown marked, under small
 * group labels with nothing nested. Collapsed, each is its icon, its name on hover and its count as a badge.
 */
export function PlaceSections({ nav, collapsed, onNavigate }: { nav: PlaceNav; collapsed: boolean; onNavigate?: () => void }) {
  if (nav.pending) {
    return (
      <div data-testid="place-sections-pending" aria-busy="true" aria-label={`${nav.name} sections, loading`} className="space-y-0.5">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`flex items-center gap-3 rounded-lg ${collapsed ? 'justify-center w-10 h-9 mx-auto' : 'px-2 py-1.5'}`}>
            <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-surface-2" />
            {!collapsed && <div className="h-4 flex-1 animate-pulse rounded bg-surface-2" />}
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
            {startsGroup && (collapsed || !s.group
              ? <div aria-hidden className="mx-2 my-1.5 border-t border-border-subtle" />
              : <div className="px-2 pt-3 pb-0.5 text-micro font-medium uppercase tracking-wide text-text-muted">{s.group}</div>)}
            <div role="listitem"><SectionLink nav={nav} section={s} collapsed={collapsed} onNavigate={onNavigate} /></div>
          </Fragment>
        )
      })}
    </div>
  )
}
