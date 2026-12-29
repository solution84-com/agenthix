import { ArrowLeftRight, CalendarClock, CircleHelp, History, LayoutDashboard, ScrollText, Users, type LucideIcon } from 'lucide-react'
import type { FleetHost, FleetResponse } from '../pages/dashboard/types'
import { lockOf } from '../pages/site/locked'
import { cardName, describeSite, membersOf, withoutMembers } from '../pages/dashboard/words'

export type MenuItem = {
  path: string
  label: string
  icon: LucideIcon
}

/**
 * The menu in three parts (board *Proposal*, 7): Dashboard and HQ fixed at the top; every site in the middle, which
 * scrolls; the jobs pinned at the bottom, always in reach however many sites there are.
 */
export const HOME = '/'
export const DASHBOARD: MenuItem = { path: HOME, label: 'Dashboard', icon: LayoutDashboard }

export const JOBS: readonly MenuItem[] = [
  { path: '/maintenance', label: 'Maintenance', icon: CalendarClock },
  { path: '/backups', label: 'Backups', icon: History },
  { path: '/activity', label: 'Activity', icon: ScrollText },
  { path: '/fleet-admins', label: 'Fleet admins', icon: Users },
  { path: '/remote-access', label: 'Remote access', icon: ArrowLeftRight },
  { path: '/help', label: 'Help', icon: CircleHelp },
]

/** The pages that are Agenthix Cloud's, behind its flag (adr-0189): drawn and listed only while hq says it is on. */
export const CLOUD_PATHS: readonly string[] = ['/remote-access', '/account/code', '/fleet/cloud']

export const isCloudPath = (path: string): boolean => CLOUD_PATHS.some(p => path === p || path.startsWith(`${p}/`))

/** The jobs in the menu: Remote access only while Agenthix Cloud is on. */
export const jobsFor = (cloudOn: boolean): readonly MenuItem[] => cloudOn ? JOBS : JOBS.filter(j => !isCloudPath(j.path))

/** Whether a path is a menu entry's page, or a page under it (`/backups/…`). The dashboard is its own path alone. */
export const isAt = (to: string, path: string): boolean => path === to || (to !== HOME && path.startsWith(`${to}/`))

/** A thing's state at a glance, as a dot beside its name; its words go with it, never the dot alone. */
export type Dot = 'healthy' | 'attention' | 'silent' | 'none'

export type MenuSite = { fingerprint: string; name: string; machines: string[]; hq: boolean; dot: Dot; state: string }

/** HQ's own page, apart from the sites (board *Proposal*, 1). */
export const HQ_PATH = '/hq'

/** A site's page, HQ's own site's included: the site, then the machine it runs on. */
export const sitePath = (fingerprint: string): string => `/sites/${fingerprint}`

function dotOf(h: FleetHost, members: FleetHost[], now: Date): { dot: Dot; state: string } {
  const words = describeSite(h, members, now)
  if (words.attention) return { dot: 'attention', state: words.label }
  if (words.state === 'empty') return { dot: 'none', state: words.label }
  if (words.state === 'stopped' || words.state === 'notHeard' || words.state === 'locked') return { dot: 'silent', state: words.label }
  return { dot: 'healthy', state: words.label }
}

/** Every site, HQ's own included, and each machine with none: HQ's machine's first, then by name, whatever their state. */
export function menuSites(hosts: readonly FleetHost[], now: Date): MenuSite[] {
  return withoutMembers(hosts)
    .sort((a, b) => Number(b.hqMachine) - Number(a.hqMachine) || cardName(a).localeCompare(cardName(b)))
    .map(h => {
      const members = membersOf(hosts, h.fingerprint)
      return { fingerprint: h.fingerprint, name: cardName(h), machines: [h, ...members].map(m => m.machineName), hq: h.hqMachine, ...dotOf(h, members, now) }
    })
}

/** *Find a site*: by its name or any of its machines', in any case. */
export function findSites(sites: readonly MenuSite[], find: string): MenuSite[] {
  const q = find.trim().toLowerCase()
  return q ? sites.filter(s => s.name.toLowerCase().includes(q) || s.machines.some(m => m.toLowerCase().includes(q))) : [...sites]
}

export type MenuHq = { to: string | null; dot: Dot; state: string }

/** HQ's entry: its page, and whether it answers and is well. */
export function menuHq(fleet: FleetResponse | null): MenuHq {
  if (!fleet) return { to: null, dot: 'silent', state: 'Not read yet' }
  const host = fleet.hosts.find(h => h.hqMachine) ?? null
  const to = host ? HQ_PATH : null
  if (fleet.console.hq !== 'connected') return { to, dot: 'attention', state: 'Not answering' }
  const lock = lockOf(host)
  if (lock) return lock.stuck ? { to, dot: 'attention', state: 'Needs attention' } : { to, dot: 'silent', state: 'Locked' }
  const install = host?.figures?.installs.find(i => i.target === 'hq')
  if (install && !install.healthy && (install.state !== 'starting' || !!install.problem)) return { to, dot: 'attention', state: 'Needs attention' }
  return { to, dot: 'healthy', state: 'Healthy' }
}
