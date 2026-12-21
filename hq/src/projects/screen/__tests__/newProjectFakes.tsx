/**
 * What New project's tests stand in for (NewProjectDialog.test.tsx, NewProjectDialogSites.test.tsx): the server's
 * answers and actions and the router's navigate, and the spaces and sites the dialog is offered. Wired with
 * `vi.mock('<module>', () => import('./newProjectFakes').then((m) => m.<part>))`.
 */
import { fireEvent, screen } from '@testing-library/react'
import { vi } from 'vitest'

type Q = { data?: unknown; isLoading?: boolean; error?: unknown }
export const h = {
  personal: vi.fn(), shared: vi.fn(), navigate: vi.fn(),
  q: {} as Record<string, Q>, spaceArgs: [] as unknown[],
}
export const operations = {
  createPersonalProject: 'createPersonalProject',
  createProject: 'createProject',
  getSpaces: 'getSpaces', getSpace: 'getSpace', getExecutionSites: 'getExecutionSites',
  getBillingProfileChoices: 'getBillingProfileChoices', getUserSettings: 'getUserSettings', getProjects: 'getProjects',
  useAction: (op: string) => (op === 'createPersonalProject' ? h.personal : h.shared),
  useQuery: (op: string, args: unknown) => {
    if (op === 'getSpace') h.spaceArgs.push(args)
    return { refetch: vi.fn(), dataUpdatedAt: 1, ...(h.q[op] ?? { data: undefined }) }
  },
}
export const router = { useNavigate: () => h.navigate }

export const SPACES = [
  { id: 'me', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: 'ADMIN' },
  { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', myRole: 'MEMBER', admins: [{ name: 'Alex' }, { name: 'Dana' }] },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'gen', key: 'general', name: 'General', kind: 'TEAM', myRole: 'ADMIN' },
]
// As getExecutionSites sends them: HQ's own site already tagged (displaySiteName).
export const ONE_SITE = [{ id: 'r1', siteId: 's1', label: "fernhill-hq · HQ's site", status: 'ONLINE', isDefault: true }]
export const TWO_SITES = [{ id: 'r2', siteId: 's2', label: 'build-box', status: 'ONLINE', isDefault: false }, ...ONE_SITE]

export function setup(o: { spaces?: unknown; spacesError?: unknown; sites?: unknown; profiles?: unknown; role?: string; spaceDefault?: string | null } = {}) {
  h.q = {
    getSpaces: o.spacesError ? { data: undefined, error: o.spacesError } : { data: o.spaces ?? SPACES },
    getExecutionSites: { data: o.sites ?? ONE_SITE },
    getBillingProfileChoices: { data: o.profiles ?? [{ id: 'b1', name: 'Fernhill', isDefault: true }] },
    getUserSettings: { data: { role: o.role ?? 'MEMBER' } },
    getProjects: { data: [] },
    getSpace: { data: { defaultSiteId: o.spaceDefault ?? null } },
  }
}
export const name = (value: string) => fireEvent.change(screen.getByLabelText('Name'), { target: { value } })
export const create = () => fireEvent.click(screen.getByRole('button', { name: 'Create project' }))
export const space = () => screen.getByLabelText('Space') as HTMLSelectElement

/** Each test's start, as a `beforeEach`: the actions reset, and the server's answers for a member. */
export function resetFakes() {
  h.personal.mockReset().mockResolvedValue({ id: 'p1', key: 'TALK' })
  h.shared.mockReset().mockResolvedValue({ id: 'p2', key: 'FINOPS' })
  h.navigate.mockReset()
  h.spaceArgs = []
  setup()
}
