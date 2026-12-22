import { Fragment, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AudioLines, Building2, ChevronRight, FlaskConical, Settings, ShieldCheck, UserRound } from 'lucide-react'
import { FOCUS_RING, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import type { RailSlot } from '../slot/PanelSlot'
import { RailLink } from '../slot/RailLink'
import { useDock } from '../../../dock/DockContext'
import { usePanelSlotState } from '../slot/SlotContext'
import { phoneLayerOf } from '../slot/phoneLayers'
import type { NavIcon } from './NavItem'
import { PLACE_ICONS } from './placeIcons'
import { pressSpaces, spacesRailHref } from './spacesRailLink'
import { MILESTONES_PATH, ROADMAP_HREF } from '../../../projects/planning/paths'

export interface MainLink {
  to: string
  label: string
  icon: NavIcon
  active: (pathname: string) => boolean
  /** The link's address when it depends on where the person has been (Spaces: the space last opened). */
  href?: () => string
  /** What a press does in place of following the link straight away (Spaces: checks that space with the server). */
  onPress?: (e: MouseEvent, go: (href: string) => void) => void
  /** Only in the phone's drawer: on a computer the right rail holds it (Chat, polish round 1 F6). */
  phoneOnly?: boolean
  /** Opens the right panel's Conversations list in place of going to the page (Chat: there is one list). */
  opensList?: boolean
}

const within = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

/** Every project's Workroom on one page (D19). */
export const WORKROOMS_HREF = '/workrooms'

/**
 * The app's twelve places in three groups (D20), the rail on a wide screen and the main drawer on a phone: where a person
 * starts and talks, and where the work is heading; the organisation's work; who does the work and what they can use. Boards, Your tasks, Your artefacts,
 * Workspaces, Routines and Workrooms are lists across every project; inside a project its own menu says where the person is.
 */
export const MAIN_GROUPS: MainLink[][] = [
  [
    { to: '/', label: 'Home', icon: PLACE_ICONS.home, active: (p) => p === '/' },
    { to: '/chat', label: 'Chat', icon: PLACE_ICONS.chat, phoneOnly: true, opensList: true, active: (p) => within(p, '/chat') || within(p, '/sessions') },
    // Spaces replaces Your space (N1): Your space is the first of your spaces.
    {
      to: '/space', label: 'Spaces', icon: PLACE_ICONS.spaces, href: spacesRailHref, onPress: pressSpaces,
      active: (p) => within(p, '/space') || within(p, '/spaces'),
    },
    { to: ROADMAP_HREF, label: 'Roadmap', icon: PLACE_ICONS.roadmap, active: (p) => within(p, ROADMAP_HREF) || within(p, MILESTONES_PATH) },
  ],
  [
    { to: '/projects', label: 'Projects', icon: PLACE_ICONS.projects, active: (p) => p === '/projects' },
    { to: '/boards', label: 'Boards', icon: PLACE_ICONS.boards, active: (p) => p === '/boards' },
    { to: '/tasks', label: 'Your tasks', icon: PLACE_ICONS.tasks, active: (p) => within(p, '/tasks') },
    // Your artefacts (artefacts spec section 6): beside Your tasks.
    { to: '/artefacts', label: 'Your artefacts', icon: PLACE_ICONS.artefacts, active: (p) => within(p, '/artefacts') },
    { to: '/workspaces', label: 'Workspaces', icon: PLACE_ICONS.workspaces, active: (p) => p === '/workspaces' },
    { to: '/routines', label: 'Routines', icon: PLACE_ICONS.routines, active: (p) => p === '/routines' },
    { to: WORKROOMS_HREF, label: 'Workrooms', icon: PLACE_ICONS.workrooms, active: (p) => within(p, '/workrooms') },
  ],
  [
    { to: '/agents', label: 'Agents', icon: PLACE_ICONS.agents, active: (p) => within(p, '/agents') },
  ],
]

/** The places in order, one list (Chat among them, though only the phone's drawer shows it). */
export const MAIN_LINKS: MainLink[] = MAIN_GROUPS.flat()

/** Development builds only: the voice lab, to watch voice while it runs, and the voice playground, to try it on its own. */
const DEV_LINKS: MainLink[] = import.meta.env.DEV
  ? [
    { to: '/dev/voice-lab', label: 'Voice lab', icon: AudioLines, active: (p) => within(p, '/dev/voice-lab') },
    { to: '/dev/voice-playground', label: 'Voice playground', icon: FlaskConical, active: (p) => within(p, '/dev/voice-playground') },
  ]
  : []

/** The organisation's administration: below the places, for organisation admins only. */
export const MANAGE_LINK: MainLink = { to: '/admin', label: 'Manage', icon: ShieldCheck, active: (p) => within(p, '/admin') }

/** Manage, for organisation admins: at the top of the right rail, and in the phone drawer's foot. */
export function footLinks(isAdmin: boolean): MainLink[] {
  return isAdmin ? [MANAGE_LINK] : []
}

/** Your menu's links: the organisation's overview, then your own settings. */
export const ORG_MENU_LINKS: MainLink[] = [
  { to: '/org', label: 'Organisation', icon: Building2, active: (p) => within(p, '/org') },
]
export const PERSON_MENU_LINKS: MainLink[] = [
  { to: '/settings', label: 'Your settings', icon: Settings, active: (p) => within(p, '/settings') },
  { to: '/space', label: 'Your space', icon: UserRound, active: (p) => within(p, '/space') },
]

/** The user guide, opened from your menu. */
export const GUIDE_URL = 'https://agenthix.com/docs/'

/** A row of the phone's drawer: 44 px to tap, the open one with the selected fill and its icon in the accent. */
export const DRAWER_ROW = `flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-reading ${FOCUS_RING}`
export const drawerRowState = (active: boolean) => (active ? ROW_CHOSEN : ROW_ITEM)

/**
 * One place: in the rail its icon, named by a tooltip, opening its panel in the slot (`RailLink`); in the drawer a row
 * with its label, which for a place with a panel shows a chevron and opens that panel as the drawer's second layer (L14).
 */
export function MainNavLink({ link, rail, onNavigate, onOpenLayer }: {
  link: MainLink
  rail: boolean
  onNavigate?: () => void
  /** In the phone's drawer: opens a place's panel as its second layer. */
  onOpenLayer?: (layer: string) => void
}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const active = link.active(pathname)
  const Icon = link.icon
  // Away from a place, a press returns to the last page opened in it; in it, to its landing page (P10).
  const slot = usePanelSlotState() as RailSlot | null
  const back = rail && slot && slot.litRail !== link.to ? slot.lastPages[link.to] : undefined
  const to = back ?? link.href?.() ?? link.to
  const dock = useDock()
  const onClick = (e: MouseEvent) => {
    onNavigate?.()
    if (link.opensList && dock) { e.preventDefault(); dock.show('list'); return }
    if (!back) link.onPress?.(e, (href) => navigate(href))
  }
  const layer = !rail && onOpenLayer ? phoneLayerOf(link.to) : null
  if (layer) {
    return (
      <button type="button" data-opens-layer={layer} onClick={() => onOpenLayer?.(layer)} aria-current={active ? 'page' : undefined} className={`${DRAWER_ROW} ${drawerRowState(active)}`}>
        <Icon size={18} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{link.label}</span>
        <ChevronRight size={16} aria-hidden data-testid="drawer-chevron" className="shrink-0 text-text-muted" />
      </button>
    )
  }
  if (!rail) {
    return (
      <Link to={to} onClick={onClick} aria-current={active ? 'page' : undefined} className={`${DRAWER_ROW} ${drawerRowState(active)}`}>
        <Icon size={18} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{link.label}</span>
      </Link>
    )
  }
  return (
    <RailLink railTo={link.to} to={to} label={link.label} active={active} onClick={onClick}>
      <Icon size={18} className="shrink-0" />
    </RailLink>
  )
}

/** The places, each marked when it is where the person is, in their three groups with a divider between. */
export function MainNavList({ rail, onNavigate, onOpenLayer }: { rail: boolean; onNavigate?: () => void; onOpenLayer?: (layer: string) => void }) {
  const all = DEV_LINKS.length ? [...MAIN_GROUPS, DEV_LINKS] : MAIN_GROUPS
  const groups = rail ? all.map((g) => g.filter((l) => !l.phoneOnly)).filter((g) => g.length > 0) : all
  return (
    <>
      {groups.map((group, i) => (
        <Fragment key={group[0].to}>
          {i > 0 && <div aria-hidden data-testid="places-divider" className={rail ? 'w-6 shrink-0 border-t border-border-subtle my-1' : 'mx-3 my-1.5 shrink-0 border-t border-border-subtle'} />}
          {group.map((l) => <MainNavLink key={l.to} link={l} rail={rail} onNavigate={onNavigate} onOpenLayer={onOpenLayer} />)}
        </Fragment>
      ))}
    </>
  )
}
