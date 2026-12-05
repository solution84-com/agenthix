// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const ops = vi.hoisted(() => ({ orgLoading: false, cloud: { connected: false, linked: false, asked: false, cloudOrigin: 'https://cloud.test' } as any }))
vi.mock('wasp/client/operations', async () => {
  const { featuresAnswer } = await import('../../../../test/featuresAnswer')
  return {
    useQuery: (q: string) => ({ data: q === 'getFeatures' ? featuresAnswer() : q === 'getOrgIdentity' ? (ops.orgLoading ? undefined : { id: 'o1', name: 'Acme Robotics', avatarUrl: null }) : ops.cloud }),
    getOrgIdentity: 'getOrgIdentity',
    getMyCloudSignIn: 'getMyCloudSignIn',
    getFeatures: 'getFeatures',
  }
})
vi.mock('../../AuthedImg', () => ({ AuthedImg: () => null }))

import { OrgSwitcher } from '../OrgSwitcher'
import { withFeature } from '@agenthix/core/testing'

beforeEach(() => { ops.orgLoading = false; ops.cloud = { connected: false, linked: false, asked: false, cloudOrigin: 'https://cloud.test' } })
afterEach(cleanup)

function open(path = '/projects') {
  render(<MemoryRouter initialEntries={[path]}><OrgSwitcher collapsed={false} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Acme Robotics, organisations' }))
}

describe('the organisation switcher while Agenthix Cloud is off (adr-0189) @SC-2124', () => {
  it('lists only this organisation, and names no Cloud, no way to switch and no way to start another', () => {
    ops.cloud = { ...ops.cloud, connected: true, linked: true }
    open()
    const menu = screen.getByRole('menu', { name: 'Organisations' })
    expect(menu.textContent).not.toContain('Cloud')
    expect(screen.queryByText(/Switch organisation/)).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /Start your own organisation/ })).toBeNull()
  })
})

withFeature('cloud', () => {
  describe('the organisation switcher @SC-1114', () => {
    it('lists only this organisation, and not connected says other organisations need Agenthix Cloud and where to ask', () => {
      open()
      const menu = screen.getByRole('menu', { name: 'Organisations' })
      expect(menu.textContent).toContain('Other organisations need Agenthix Cloud')
      expect(screen.getByRole('link', { name: /Ask for it in Settings › Sign-in/ }).getAttribute('href')).toBe('/settings')
      expect(screen.queryByText(/Switch organisation/)).toBeNull()
    })

    it('connected but not linked points to linking in Settings', () => {
      ops.cloud = { ...ops.cloud, connected: true }
      open()
      expect(screen.getByRole('link', { name: /Link it in Settings › Sign-in/ })).toBeTruthy()
      expect(screen.queryByText(/Switch organisation/)).toBeNull()
    })

    it('connected and linked opens the switcher on Cloud, carrying only the entry point and the page to return to', () => {
      ops.cloud = { ...ops.cloud, connected: true, linked: true }
      open('/projects')
      const url = new URL(screen.getByRole('menuitem', { name: /Switch organisation/ }).getAttribute('href')!)
      expect(url.origin).toBe('https://cloud.test')
      expect([...url.searchParams.keys()].sort()).toEqual(['from', 'return'])
      expect(url.searchParams.get('return')).toBe('/projects')
    })

    it('always holds Start your own organisation, and drops it only when hq does not know where Cloud is', () => {
      open()
      expect(screen.getByRole('menuitem', { name: /Start your own organisation/ }).getAttribute('href')).toContain('https://cloud.test/')
      cleanup()
      ops.cloud = { ...ops.cloud, cloudOrigin: null }
      open()
      expect(screen.queryByRole('menuitem', { name: /Start your own organisation/ })).toBeNull()
    })
  })
})

describe('the switcher while its organisation is read', () => {
  it('keeps its place in the rail, so the rail places under it do not move when it comes', () => {
    ops.orgLoading = true
    render(<MemoryRouter><OrgSwitcher collapsed /></MemoryRouter>)
    const kept = screen.getByTestId('org-switcher-placeholder')
    expect(kept.getAttribute('aria-hidden')).toBe('true')
    expect(kept.innerHTML).toContain('h-9 w-9')
  })
})
