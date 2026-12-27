// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const h = vi.hoisted(() => ({ change: vi.fn(), revoke: vi.fn(), renew: vi.fn(), query: {} as Record<string, unknown> }))
vi.mock('wasp/client/operations', () => ({ changeConnectionPermissions: h.change, revokeConnection: h.revoke, renewConnection: h.renew, getMyConnections: {}, useQuery: () => h.query }))
vi.mock('../../../settings/pages/SettingsSubpage', () => ({ SettingsSubpage: ({ children }: { children: ReactNode }) => <div>{children}</div> }))

import { ConnectionPage } from '../ConnectionPage'

const connection = { id: 'c1', name: 'Claude Code', tokenPrefix: 'agx_ab', groups: ['read'], projects: null, lastUsedAt: null, expiresAt: '2027-01-01T00:00:00.000Z', revokedAt: null as string | null, createdAt: '2026-12-01T00:00:00.000Z' }

function open(over: Partial<typeof connection> = {}, id = 'c1') {
  h.query = { data: { connections: [{ ...connection, ...over }], mcpUrl: '' }, isLoading: false, error: null, refetch: vi.fn(), dataUpdatedAt: Date.now() }
  render(
    <MemoryRouter initialEntries={[`/settings/connections/${id}`]}>
      <Routes><Route path="/settings/connections/:connectionId" element={<ConnectionPage />} /></Routes>
    </MemoryRouter>,
  )
}
const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement
const save = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement

afterEach(() => { cleanup(); h.change.mockReset(); h.revoke.mockReset(); h.renew.mockReset() })

describe("changing a connection's permissions @SC-2670", () => {
  it('shows what is on, and saves only once something differs', async () => {
    h.change.mockResolvedValue({})
    open()
    expect(box(/^Read(?! pages)/).checked).toBe(true)
    expect(box(/^Change tasks/).checked).toBe(false)
    expect(save().disabled).toBe(true)
    fireEvent.click(box(/^Change tasks/))
    fireEvent.click(save())
    await waitFor(() => expect(h.change).toHaveBeenCalledWith({ id: 'c1', groups: ['read', 'change_tasks'] }))
    await waitFor(() => expect(screen.getByText('Saved. It applies from the next call.')).toBeTruthy())
  })

  it('cannot be left with none', () => {
    open()
    fireEvent.click(box(/^Read(?! pages)/))
    expect(save().disabled).toBe(true)
    expect(screen.getByText(/Leave at least one on/)).toBeTruthy()
  })

  it('keeps what was chosen when the save fails, and says so', async () => {
    h.change.mockRejectedValue(new Error('no'))
    open()
    fireEvent.click(box(/^Manage/))
    fireEvent.click(save())
    expect(await screen.findByText('The permissions were not changed')).toBeTruthy()
    expect(box(/^Manage/).checked).toBe(true)
  })

  it('gives the keyboard back to Save once the message is closed, and offers Try again only where it can help', async () => {
    h.change.mockRejectedValueOnce(new Error('no'))
    open()
    fireEvent.click(box(/^Manage/))
    save().focus()
    fireEvent.click(save())
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).toBe(save())
    h.change.mockRejectedValueOnce(Object.assign(new Error('A revoked connection cannot be changed'), { statusCode: 400 }))
    fireEvent.click(save())
    await screen.findByText(/A revoked connection cannot be changed/)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('gives the keyboard back after a Renew that failed, and takes it to the name once revoked', async () => {
    h.renew.mockRejectedValue(new Error('no'))
    h.revoke.mockResolvedValue({})
    open()
    const renew = screen.getByRole('button', { name: /^Renew/ })
    renew.focus()
    fireEvent.click(renew)
    await screen.findByText('The connection was not renewed')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).toBe(renew)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke Claude Code' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Claude Code' })))
  })

  it('turns on reading pages with writing them, and off together', () => {
    open()
    fireEvent.click(box(/^Write pages/))
    expect(box(/^Read pages/).checked).toBe(true)
    fireEvent.click(box(/^Read pages/))
    expect(box(/^Write pages/).checked).toBe(false)
  })

  it('says an expired one has expired, and what a save there means', async () => {
    h.change.mockResolvedValue({})
    open({ expiresAt: '2026-12-02T00:00:00.000Z' })
    expect(screen.getByText(/This connection expired on/)).toBeTruthy()
    fireEvent.click(box(/^Manage/))
    fireEvent.click(save())
    expect(await screen.findByText('Saved. It applies once you renew the connection.')).toBeTruthy()
  })

  it('offers nothing to change on a revoked one, or one that is not theirs', () => {
    open({ revokedAt: '2026-12-02T00:00:00.000Z' })
    expect(screen.queryByRole('checkbox')).toBeNull()
    cleanup()
    open({}, 'other')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText('You have no connection at this address')).toBeTruthy()
    expect(screen.getByRole('link', { name: /See your connections/ })).toBeTruthy()
  })
})
