import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BRANDING } from '@agenthix/core'
import type { CrumbList, PlaceNav } from './placeNavTypes'
import { CrumbListMenu } from './CrumbLists'
import { ProjectSpaceCrumb } from '../components/sidebar/ProjectSpace'
import { ALL_SPACES_HREF, YOUR_SPACE_HREF } from '../components/sidebar/spaceNav'

export interface Breadcrumb {
  label: string
  href?: string
  /** Inside a place, the part opens this instead of being a link. */
  list?: CrumbList
}

const PRODUCT: string = BRANDING.displayName

/** The browser tab's title: the last two crumbs, the most specific first, then the product. */
export function documentTitle(breadcrumbs: Breadcrumb[]): string {
  return [...breadcrumbs.slice(-2).map((c) => c.label).reverse(), PRODUCT].join(' · ')
}

/** Inside a project, the list of projects the page names as its parent is where its space goes (N18). */
export const isProjectsCrumb = (crumb: Breadcrumb, placeNav: PlaceNav | null): placeNav is PlaceNav & { id: string } =>
  placeNav?.kind === 'project' && !!placeNav.id && crumb.href === '/projects' && !crumb.list

/**
 * A place's breadcrumb starts with its space (spaces screens N18, D2.7): a project's, whose first part becomes its
 * space, and a space's own pages and a project's pages outside its place, which name the space first. Decided from
 * the address the page gives, never from a read, so the breadcrumb keeps its length while the space is read.
 */
export function startsAtSpace(breadcrumbs: Breadcrumb[], placeNav: PlaceNav | null): boolean {
  const first = breadcrumbs[0]
  if (!first?.href || first.list) return false
  return isProjectsCrumb(first, placeNav) || first.href === YOUR_SPACE_HREF || first.href.startsWith(`${ALL_SPACES_HREF}/`)
}

/** The organisation's page, where its own pages' breadcrumbs start (L2). */
export const ORGANISATION_HREF = '/org'

/** The organisation page and its cards' pages start at Organisation (L2): "Organisation / Products". */
const startsAtOrganisation = (breadcrumbs: Breadcrumb[]): boolean => {
  const first = breadcrumbs[0]
  return !!first && (first.href === ORGANISATION_HREF || (breadcrumbs.length === 1 && !first.href && first.label === 'Organisation'))
}

/** Every other screen's breadcrumb starts at Home; Home's own is just *Home*. */
export function fromHome(breadcrumbs: Breadcrumb[], placeNav: PlaceNav | null = null): Breadcrumb[] {
  if (breadcrumbs[0]?.href === '/' || startsAtSpace(breadcrumbs, placeNav) || startsAtOrganisation(breadcrumbs)) return breadcrumbs
  return [{ label: 'Home', href: breadcrumbs.length ? '/' : undefined }, ...breadcrumbs]
}

/**
 * The slim bar across the top of each screen's content: the breadcrumb on the left,
 * and on the right whatever the screen puts there (a place's layout control).
 */
export function ScreenBar({ breadcrumbs: given = [], right, placeNav = null }: {
  breadcrumbs?: Breadcrumb[]
  right?: ReactNode
  placeNav?: PlaceNav | null
}) {
  const breadcrumbs = fromHome(given, placeNav)
  return (
    <div
      data-testid="screen-bar"
      className="hidden lg:flex h-10 shrink-0 items-center gap-3 px-6 border-b border-border-subtle bg-surface-1"
    >
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 flex-auto text-small leading-[18px]">
        {breadcrumbs.map((crumb, i) => {
          const last = i === breadcrumbs.length - 1
          const part = isProjectsCrumb(crumb, placeNav) ? (
            <ProjectSpaceCrumb
              projectId={placeNav.id}
              fallback={<Link to={crumb.href!} className="text-text-secondary hover:text-text-primary truncate">{crumb.label}</Link>}
            />
          ) : crumb.href ? (
            <Link to={crumb.href} title={crumb.label} className="text-text-secondary hover:text-text-primary truncate">
              {crumb.label}
            </Link>
          ) : (
            <span aria-current={last ? 'page' : undefined} title={crumb.label} className="text-text-muted truncate">
              {crumb.label}
            </span>
          )
          return (
            <Fragment key={i}>
              {i > 0 && <span aria-hidden className="shrink-0 text-text-muted">/</span>}
              {crumb.list && placeNav
                ? <CrumbListMenu crumb={crumb} placeNav={placeNav} current={last} />
                // A middle part cut to the bone still shows "…", never an empty gap between two slashes (S5).
                : <span data-crumb={i === 0 || last ? 'end' : 'middle'} className={`flex ${i === 0 || last ? 'min-w-0' : 'min-w-[2ch] shrink-[1000]'}`}>{part}</span>}
            </Fragment>
          )
        })}
      </nav>
      {/*
        Under pressure the right side gives way first, down to 9rem (Talk about a place cuts its own words), then the
        breadcrumb from its middle: the project's name ▾ first (its weight leaves the others no share of the cut, not even
        the fraction of a pixel that would end them in "…", spaces screens N18), then the other middle parts, keeping the
        first (the space) and the page you are on (panel-slot.md P22).
      */}
      <div data-testid="screen-bar-right" className="flex min-w-0 shrink-[1000000] items-center justify-end gap-2 has-[button]:min-w-36">{right}</div>
    </div>
  )
}
