/**
 * What the space pages' tests stand in for (SpaceOverviewProjects.test.tsx, SpaceProjectsStates.test.tsx): the server's
 * reads for the space shown and the viewer, the page's layout, New project and the take-over. Wired with
 * `vi.mock('<module>', () => import('./spacePageFakes').then((m) => m.<part>))`.
 */
import React from 'react'
import { vi } from 'vitest'

type Read = { data?: unknown; error?: unknown; isLoading?: boolean }
export const h = { space: {} as Read, args: [] as unknown[], role: 'MEMBER', noAdmin: {} as Read, noAdminAsked: false, listed: undefined as unknown }
export const recordOpen = vi.fn(() => Promise.resolve())

export const operations = {
  useQuery: (q: string, args: unknown, opts?: { enabled?: boolean }) => {
    if (q === 'getSpacesWithNoAdmin' && opts?.enabled !== false) h.noAdminAsked = true
    const r: Read = q === 'getSpace' ? (h.args.push(args), h.space)
      : q === 'getUserSettings' ? { data: { role: h.role } }
      : q === 'getProjects' ? { data: h.listed }
      : q === 'getSpacesWithNoAdmin' && opts?.enabled !== false ? h.noAdmin : { data: undefined }
    return { data: r.data, error: r.error ?? null, isLoading: !!r.isLoading, dataUpdatedAt: Date.now(), refetch: vi.fn() }
  },
  useAction: () => vi.fn(),
  getSpace: 'getSpace', getProjects: 'getProjects', getUserSettings: 'getUserSettings', getSpacesWithNoAdmin: 'getSpacesWithNoAdmin',
  getExecutionSites: 'getExecutionSites', getBillingProfileChoices: 'getBillingProfileChoices', getProjectCards: 'getProjectCards',
  joinProject: 'joinProject', getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem', recordOpen,
}

export const appLayout = {
  AppLayout: ({ children, title, titlePin, subtitle, action, breadcrumbs }: { children: React.ReactNode; title?: string; titlePin?: React.ReactNode; subtitle?: string; action?: React.ReactNode; breadcrumbs?: { label: string }[] }) => (
    <div>
      <nav aria-label="crumbs">{breadcrumbs?.map(c => c.label).join(' / ')}</nav>
      {title && <div><h1>{title}</h1>{titlePin}</div>}{subtitle && <p>{subtitle}</p>}<div data-testid="page-action">{action}</div>{children}
    </div>
  ),
}

export const newProjectDialog = {
  NewProjectDialog: ({ open, spaceId, yourSpace }: { open: boolean; spaceId?: string; yourSpace?: boolean }) =>
    (open ? <div data-testid="new-project-dialog">{yourSpace ? 'your space' : spaceId}</div> : null),
}

export const takeOver = {
  useTakeOver: () => ({ ask: vi.fn(), dialogs: null }),
  ProjectFactCard: ({ fact }: { fact: { name: string } }) => <article data-testid="fact-card">{fact.name}</article>,
}

/** Each test's start, as a `beforeEach`: nothing read, a member viewing. */
export function resetFakes() { h.space = {}; h.args = []; h.role = 'MEMBER'; h.noAdmin = {}; h.noAdminAsked = false; h.listed = undefined; recordOpen.mockClear() }
