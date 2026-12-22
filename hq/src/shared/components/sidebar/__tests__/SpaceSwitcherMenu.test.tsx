// @vitest-environment jsdom
/**
 * A space's menu beside the rail (N4, N5), the switcher's foot, and on a phone the switcher as the drawer's second
 * layer, its pins always shown; continued from SpaceSwitcher.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => import('./spaceSwitcherFakes').then((m) => m.operations))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('../../AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { PhoneLayerContext, type PhoneSwitcher } from '../../slot/SlotContext'
import { spaceNavOf } from '../spaceNav'
import { member, Where, SpaceMenu, showMenu, openSwitcher, switcher, opened, resetReads } from './spaceSwitcherHarness'

beforeEach(resetReads)
afterEach(cleanup)

describe('a space’s menu (N4, N5) @SC-2299', () => {
  it('heads with the space’s name ▾, then the sections the view sends, the one shown marked', () => {
    showMenu()
    const menu = screen.getByRole('navigation', { name: 'Shop menu' })
    expect(within(menu).getByRole('button', { name: 'Shop, switch space' }).getAttribute('aria-expanded')).toBe('false')
    const links = within(within(menu).getByRole('list', { name: 'Shop sections' })).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Overview', '/spaces/shop'], ['Projects', '/spaces/shop/projects'], ['People', '/spaces/shop/people'], ['Settings', '/spaces/shop/settings'],
    ])
    expect(links[1].getAttribute('aria-current')).toBe('page')
  })

  it('a landing page’s menu is its Overview alone', () => {
    showMenu(spaceNavOf({ id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', sections: ['overview'] }, 'overview'))
    expect(within(screen.getByRole('list', { name: 'Leadership sections' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Overview'])
  })
})

describe('no Pin / Unpin row at the switcher’s foot (owner’s decision, 5 Dec) @SC-2301', () => {
  it('a team space’s switcher has no row pinning the space shown: its page carries that pin', () => {
    showMenu()
    openSwitcher()
    expect(switcher().queryByTestId('pin-current')).toBeNull()
  })
})

describe('on a phone, the switcher replaces the drawer’s second layer (L15, N24) @SC-2301', () => {
  const showInDrawer = () => {
    const shown: { current: PhoneSwitcher | null } = { current: null }
    const close = vi.fn()
    const api = { back: vi.fn(), close, showSwitcher: (sw: PhoneSwitcher) => { shown.current = sw } }
    render(
      <MemoryRouter initialEntries={['/spaces/shop/projects']}>
        <PhoneLayerContext.Provider value={api}><SpaceMenu nav={member} /></PhoneLayerContext.Provider>
        <Where />
      </MemoryRouter>,
    )
    return { shown, close }
  }
  const showList = (sw: PhoneSwitcher) => render(<MemoryRouter initialEntries={['/spaces/shop/projects']}>{sw.list}<Where /></MemoryRouter>)

  it('the name ▾ opens no pop-up: it hands the drawer the switcher, titled Switch space', () => {
    const { shown } = showInDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shown.current?.title).toBe('Switch space')
  })

  it('a phone shows no pin on any row, the row’s room being the name’s; choosing a space closes the drawer', () => {
    opened('lead')
    const { shown, close } = showInDrawer()
    fireEvent.click(screen.getByRole('button', { name: 'Shop, switch space' }))
    cleanup()
    showList(shown.current!)
    expect(screen.queryByRole('button', { name: /^(Pin|Unpin) / })).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Leadership' }))
    expect(close).toHaveBeenCalled()
    expect(screen.getByTestId('where').textContent).toBe('/spaces/leadership')
  })
})
