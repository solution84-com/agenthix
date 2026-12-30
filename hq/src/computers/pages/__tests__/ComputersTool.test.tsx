// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ data: {} as Record<string, unknown>, error: null as unknown, calls: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getProjectComputers: 'getProjectComputers', getConversationComputer: 'getConversationComputer', getComputersHere: 'getComputersHere', getComputerSettings: 'getComputerSettings',
  startComputer: 'startComputer', openComputerApp: 'openComputerApp', keepComputer: 'keepComputer', releaseComputer: 'releaseComputer', releaseComputerAnyway: 'releaseComputerAnyway', updateComputerSettings: 'updateComputerSettings',
  useQuery: (q: string) => ({ data: mocks.data[q], error: mocks.error, dataUpdatedAt: Date.now(), refetch: () => {} }),
  useAction: (name: string) => (args: unknown) => mocks.calls(name, args),
}))
const posted = vi.hoisted(() => vi.fn())
vi.mock('../../../workspaceView/appFrame', () => ({ postAppEntry: posted }))
vi.mock('../../../org/pages/OrgAdminPage', () => ({
  OrgAdminPage: ({ children }: { children: React.ReactNode }) => <>{children}</>, OrgAdminHeading: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import type { ProjectComputers, ShownComputer } from '../../operations'
import { ComputersTool } from '../ComputersTool'
import { ThreadNudgesContext } from '../../../conversations/hooks/useThreadNudges'
import { useComputersTool } from '../useComputersTool'
import { ConversationComputerLine } from '../ConversationComputerLine'
import { ComputersSettingsPage } from '../ComputersSettingsPage'
import { endWords, ordinal } from '../computerWords'

const computer = (of: Partial<ShownComputer>): ShownComputer => ({
  id: 'c1', state: 'RUNNING', place: null, shortOfMemory: false, since: new Date(Date.now() - 25 * 60_000), forPerson: 'Ana', byAgent: 'Builder', users: [], apps: [], environment: null, releasedAt: null, problem: null, ...of,
})
const show = (of: Partial<ProjectComputers>, here = 'yes') => {
  mocks.data = { getProjectComputers: { on: true, most: 2, mayWork: true, mayEndAnyway: false, environments: [], computers: [], ended: [], ...of }, getComputersHere: { here } }
  render(<ComputersTool projectId="p" />)
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => { mocks.error = null; mocks.calls.mockReset().mockResolvedValue(undefined); posted.mockReset() })
afterEach(cleanup)

describe("a project's Computers", () => {
  it('has a place in the menu while they are on, or one is left, or that could not be read @SC-2647', () => {
    const there = (data: object | undefined, error: unknown = null) => {
      mocks.data = { getProjectComputers: data }; mocks.error = error
      return renderHook(() => useComputersTool('p')).result.current !== undefined
    }
    expect(there({ on: true, computers: [] })).toBe(true)
    expect(there({ on: false, computers: [] })).toBe(false)
    expect(there({ on: false, computers: [computer({})] })).toBe(true)
    expect(there(undefined)).toBe(false)
    expect(there(undefined, new Error('Failed to fetch'))).toBe(true)
    expect(there(undefined, Object.assign(new Error('No'), { statusCode: 403 }))).toBe(false)
  })

  it('keeps that place while what could not be read is read again, and in no other project @SC-2647', () => {
    mocks.data = {}; mocks.error = new Error('Failed to fetch')
    const { result, rerender } = renderHook(({ id }) => useComputersTool(id), { initialProps: { id: 'p' } })
    mocks.error = null
    rerender({ id: 'p' })
    expect(result.current).toBeDefined()
    rerender({ id: 'other' })
    expect(result.current).toBeUndefined()
  })

  it('shows one that runs, and releases it once confirmed @SC-2649', async () => {
    show({ computers: [computer({})] })
    expect(screen.getByText('Running 25 min')).toBeTruthy()
    expect(screen.getByText(/1 of 2 in use/)).toBeTruthy()
    expect(screen.getByText("Asked for by Ana's agent Builder")).toBeTruthy()
    press('Release')
    expect(mocks.calls).not.toHaveBeenCalled()
    expect(screen.getByText(/Anything else on it is lost/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Release' }).at(-1)!)
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('releaseComputer', { id: 'c1' }))
  })

  it('says who works on it @SC-2649', () => {
    show({ computers: [computer({ users: [{ agent: 'Builder', forPerson: 'Ana', task: 'SHOP-12' }, { agent: 'Scout', forPerson: 'Ben', task: null }] })] })
    expect(screen.getByText('In use by Builder for SHOP-12, Scout for Ben.')).toBeTruthy()
  })

  it('opens an app that runs on it in a new tab, and says why when it cannot', async () => {
    const apps = [{ id: 'app', port: 3000, folder: 'shop-12', branch: 'computer/shop-12', sessionId: 's' }]
    show({ computers: [computer({ apps })] })
    expect(screen.getByText('shop-12 · port 3000')).toBeTruthy()
    mocks.calls.mockResolvedValue({ action: 'https://p-app.example.com/enter' })
    press('Open preview')
    await waitFor(() => expect(posted).toHaveBeenCalledWith({ action: 'https://p-app.example.com/enter' }, '_blank'))
    expect(mocks.calls).toHaveBeenCalledWith('openComputerApp', { appId: 'app' })
    mocks.calls.mockRejectedValue(new Error('Nothing answers on port 3000 of the Computer.'))
    press('Open preview')
    expect(await screen.findByText(/Nothing answers on port 3000/)).toBeTruthy()
    expect(posted).toHaveBeenCalledTimes(1)
  })

  it('asks which environment only when Computers may use more than one', async () => {
    show({ environments: ['Development'] })
    press('Start a Computer')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('startComputer', { projectId: 'p' }))
    cleanup()
    mocks.calls.mockClear()
    show({ environments: ['Development', 'Staging'] })
    press('Start a Computer')
    press('Start')
    expect(screen.getByText('Choose an environment.')).toBeTruthy()
    expect(mocks.calls).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Environment'), { target: { value: 'Staging' } })
    press('Start')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('startComputer', { projectId: 'p', environment: 'Staging' }))
    expect(screen.queryByLabelText('Environment')).toBeNull()
  })

  it('says whose secrets it has, and what to do once these changed', () => {
    show({ computers: [computer({ environment: { name: 'Development', since: 'same' } }), computer({ id: 'c2', environment: { name: 'Staging', since: 'changed' } }), computer({ id: 'c3', environment: { name: 'Production', since: 'refused' } }), computer({ id: 'c4' })] })
    expect(screen.getByText('Environment: Development.')).toBeTruthy()
    expect(screen.getByText(/^Environment: Staging\. Its secrets or variables have changed.* release it and start another/)).toBeTruthy()
    expect(screen.getByText(/^Environment: Production\. Computers may no longer use it, but this one still has its values\. Release it/)).toBeTruthy()
    expect(screen.getByText(/^Environment: none\./)).toBeTruthy()
  })

  it('gives the place in line, says runs go first, and lets them leave @SC-2648', async () => {
    show({ computers: [computer({ state: 'WAITING', place: 2 })] })
    expect(screen.getByText(/It is 2nd in line\. Agents' runs go first\./)).toBeTruthy()
    press('Leave the line')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('releaseComputer', { id: 'c1' }))
  })

  it('says when it waits for a busy machine, and nothing of the hardware @SC-2648', () => {
    show({ computers: [computer({ state: 'WAITING', place: 1, shortOfMemory: true })] })
    expect(screen.getByText(/^It waits until a machine of the site is less busy\. It is 1st in line\./)).toBeTruthy()
  })

  it('offers Keep it before one is released for being unused @SC-2649', async () => {
    show({ computers: [computer({ releasedAt: new Date(Date.now() + 5 * 60_000) })] })
    expect(screen.getByText(/Nobody is using it, so it is released at/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Release now' })).toBeTruthy()
    press('Keep it')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('keepComputer', { id: 'c1' }))
  })

  it('says why work could not be saved, and only an admin may release it anyway @SC-2649', () => {
    const stuck = [computer({ state: 'ENDING', problem: 'shop: no room.' })]
    show({ computers: stuck })
    expect(screen.getByText("Couldn't save your work")).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Release anyway' })).toBeNull()
    cleanup()
    show({ computers: stuck, mayEndAnyway: true })
    expect(screen.getByRole('button', { name: 'Release anyway' })).toBeTruthy()
  })

  it('says of one that ended without its work that this was given up @SC-2649', () => {
    const ended = { id: 'c1', at: new Date(), why: 'released', by: 'Ana', saved: [] }
    show({ ended: [{ ...ended, gaveUpWork: true }, { ...ended, id: 'c2', by: 'Ben', gaveUpWork: false }] })
    expect(screen.getByText(/Released by Ana\. Its unsaved work was given up\.$/)).toBeTruthy()
    expect(screen.getByText(/Released by Ben\.$/)).toBeTruthy()
  })

  it('says why none can be started, before and when it is pressed @SC-2648', async () => {
    show({}, 'none')
    expect(screen.getByText("Computers aren't available yet.")).toBeTruthy()
    press('Start a Computer')
    expect(mocks.calls).not.toHaveBeenCalled()
    expect((await screen.findByRole('dialog')).textContent).toMatch(/Your fleet admin can add one/)
  })

  it("shows a start's failure as it came @SC-2648", async () => {
    show({})
    mocks.calls.mockRejectedValue(new Error('This project has as many Computers as it may. Nothing was started.'))
    press('Start a Computer')
    expect(await screen.findByText(/as many Computers as it may/)).toBeTruthy()
  })

  it('offers a failed press again when HQ did not answer, and not when it said no @SC-2649', async () => {
    show({ computers: [computer({ releasedAt: new Date(Date.now() + 5 * 60_000) })] })
    mocks.calls.mockRejectedValueOnce(new Error('Failed to fetch'))
    press('Keep it')
    expect((await screen.findByRole('dialog')).textContent).toMatch(/was not kept/)
    press('Try again')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    mocks.calls.mockRejectedValueOnce(Object.assign(new Error('It has ended.'), { statusCode: 409 }))
    press('Keep it')
    expect((await screen.findByRole('dialog')).textContent).toMatch(/It has ended\./)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('Organisation › Settings › Computers', () => {
  it('saves the switch, the size and both numbers together', async () => {
    mocks.data = { getComputerSettings: { on: false, perProject: 1, idleMinutes: 60, memoryGb: 4 } }
    render(<ComputersSettingsPage />)
    fireEvent.click(screen.getByRole('switch', { name: 'Projects may have Computers' }))
    fireEvent.click(screen.getByRole('radio', { name: /12 GB of memory/ }))
    fireEvent.change(screen.getByLabelText('At once in a project'), { target: { value: '2' } })
    press('Save')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('updateComputerSettings', { on: true, perProject: 2, idleMinutes: 60, memoryGb: 12 }))
  })

  it('says under its field which number is refused, and saves nothing', () => {
    mocks.data = { getComputerSettings: { on: true, perProject: 1, idleMinutes: 60, memoryGb: 4 } }
    render(<ComputersSettingsPage />)
    fireEvent.change(screen.getByLabelText('At once in a project'), { target: { value: '21' } })
    press('Save')
    expect(screen.getByText('A project may have from 1 to 20 Computers at once.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mocks.calls).not.toHaveBeenCalled()
  })
})

it('puts places and ends into words', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 112].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '112th'])
  expect(endWords({ why: 'idle', by: null, saved: [{ folder: 'shop', branch: 'one' }], gaveUpWork: false })).toBe('Released, since nobody was using it. Its work is on the branch one.')
  expect(endWords({ why: 'withdrawn', by: 'Ana', saved: [], gaveUpWork: false })).toBe('Ana left the line.')
})

describe("a conversation's Computer @SC-2648", () => {
  const line = (of: Partial<ShownComputer> | null) => {
    mocks.data = { getConversationComputer: of && { projectKey: 'SHOP', mayWork: true, computer: computer(of), apps: of.apps ?? [] } }
    render(<MemoryRouter><ConversationComputerLine conversationId="t1" /></MemoryRouter>)
  }

  it('fails as a line of its thread, not as a dialog', async () => {
    const thread = { push: vi.fn(), clear: vi.fn() }
    mocks.data = { getConversationComputer: { projectKey: 'SHOP', mayWork: true, computer: computer({ state: 'WAITING', place: 2 }), apps: [] } }
    render(<ThreadNudgesContext.Provider value={thread}><MemoryRouter><ConversationComputerLine conversationId="t1" /></MemoryRouter></ThreadNudgesContext.Provider>)
    mocks.calls.mockRejectedValueOnce(new Error('Failed to fetch'))
    press('Leave the line')
    await waitFor(() => expect(thread.push).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringMatching(/still in line/), retry: expect.any(Function) })))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is said while it waits, with a way to leave the line', async () => {
    line({ state: 'WAITING', place: 2 })
    expect(screen.getByRole('status').textContent).toContain('2nd in line')
    press('Leave the line')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('releaseComputer', { id: 'c1' }))
  })

  it('is said before it is released, with a way to keep it', async () => {
    line({ releasedAt: new Date(Date.now() + 5 * 60_000) })
    press('Keep it')
    await waitFor(() => expect(mocks.calls).toHaveBeenCalledWith('keepComputer', { id: 'c1' }))
  })

  it('offers the app its agent has running', () => {
    line({ apps: [{ id: 'app', port: 3000, folder: 'chat-1', branch: 'computer/chat-1', sessionId: 's' }] })
    expect(screen.getByRole('button', { name: 'Open preview' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('is not said while it runs as it should, or there is none', () => {
    line({})
    expect(screen.queryByRole('status')).toBeNull()
    cleanup()
    line(null)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
