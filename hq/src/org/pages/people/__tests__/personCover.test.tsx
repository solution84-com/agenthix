// @vitest-environment jsdom
/**
 * A person's cover (generated avatars and covers spec): their page and their profile card show it as an agent's show
 * theirs, and a person's own Settings › Profile and their page open the picker for their avatar and their cover.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/primitives')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, Loader2: icon, Plus: icon, Check: icon, X: icon }
})

vi.mock('wasp/client/operations', () => import('./orgPeopleFakes').then((m) => ({
  ...m.operations, getPersonCard: { name: 'getPersonCard' }, queryClientInitialized: Promise.resolve({ invalidateQueries: () => {} }),
})))
vi.mock('../../../../shared/layouts/AppLayout', () => import('./orgPeopleFakes').then((m) => m.appLayout))
// A picture that resolves is a link naming the stored path and the size asked for; one that is absent resolves to nothing.
vi.mock('../../../../shared/hooks/useAgentImageUrl', () => ({
  useAgentImageUrl: (src: string | null | undefined, size = 'small') => (src ? `/served${src}#${size}` : null),
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))

import { OrgPersonPage } from '../OrgPersonPage'
import { PersonNameAndPicture } from '../PersonNameAndPicture'
import { PersonProfileCard } from '../../../../people/PersonProfileCard'
import { data, errors, dana, row, at } from './orgPeopleFakes'

const COVER = '/people/u1/images/cover.webp'
const covers = (root: ParentNode) => Array.from(root.querySelectorAll('img')).map(i => i.getAttribute('src'))

beforeEach(() => {
  for (const k of Object.keys(data)) delete data[k]
  for (const k of Object.keys(errors)) delete errors[k]
  data.getUserSettings = { role: 'ADMIN' }
  data.getProjects = []
})
afterEach(cleanup)

describe("a person's page shows their cover @SC-2022", () => {
  const view = (coverUrl: string | null) => ({
    ...row({ ...dana, coverUrl } as typeof dana), timezone: null, privateProjectCount: 0, leftBy: null, projects: [], avatarRecipe: null, coverRecipe: null,
  })

  it('draws the cover across the top at full size, and only a gradient when they have none', () => {
    data.getOrgPerson = view(COVER)
    const { container, unmount } = at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    expect(covers(container)).toEqual([`/served${COVER}#full`])
    unmount()
    data.getOrgPerson = view(null)
    expect(covers(at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId').container)).toEqual([])
  })

  it('opens the picker on its Cover tab from Change cover, and on Avatar from Change picture', async () => {
    data.getOrgPerson = view(COVER)
    at('/admin/people/u1', <OrgPersonPage />, '/admin/people/:userId')
    fireEvent.click(screen.getByRole('button', { name: /Change cover/ }))
    const tabs = await screen.findByRole('tablist', { name: 'Picture' })
    expect(within(tabs).getByRole('tab', { name: 'Cover' }).getAttribute('aria-selected')).toBe('true')
    expect(within(tabs).getByRole('tab', { name: 'Avatar' }).getAttribute('aria-selected')).toBe('false')
  })
})

describe("a person's profile card shows their cover @SC-2022", () => {
  const card = (coverUrl: string | null) => ({
    person: { ...dana, coverUrl }, orgRole: 'MEMBER', timezone: null, viewerTimezone: null, sharedProjects: [], here: null, isMe: false, viewerIsOrgAdmin: false,
  })
  const open = () => render(<MemoryRouter><PersonProfileCard userId="u1" onClose={() => {}} /></MemoryRouter>)

  it('puts it in the band across the top of the card, and leaves the band plain without one', () => {
    data.getPersonCard = card(COVER)
    const { unmount } = open()
    expect(covers(screen.getByRole('dialog'))).toEqual([`/served${COVER}#small`])
    unmount()
    data.getPersonCard = card(null)
    open()
    expect(covers(screen.getByRole('dialog'))).toEqual([])
  })
})

describe("a person's own Settings › Profile opens the picker for their avatar and their cover @SC-2022", () => {
  it('opens it from Change picture with both tabs, and the cover is one of them', async () => {
    const person = { userId: 'u1', name: 'Dana Whitfield', handle: 'dana', avatarUrl: '/people/u1/images/a.webp', coverUrl: COVER }
    render(<PersonNameAndPicture person={person} recipes={{ avatarRecipe: null, coverRecipe: null }} canEdit />)
    fireEvent.click(screen.getByRole('button', { name: 'Change picture' }))
    const tabs = await screen.findByRole('tablist', { name: 'Picture' })
    expect(within(tabs).getAllByRole('tab').map(t => t.textContent)).toEqual(['Avatar', 'Cover'])
    fireEvent.click(within(tabs).getByRole('tab', { name: 'Cover' }))
    expect(await screen.findByRole('radiogroup', { name: 'The cover is' })).toBeTruthy()
  })

  it('offers no picker to someone who may not edit the profile', () => {
    render(<PersonNameAndPicture person={{ userId: 'u1', name: 'Dana Whitfield', handle: 'dana', avatarUrl: null }} canEdit={false} />)
    expect(screen.queryByRole('button', { name: /picture/i })).toBeNull()
  })
})
