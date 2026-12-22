// @vitest-environment jsdom
/**
 * After GitHub sends a person back, the GitHub page asks GitHub again every few seconds, for up to a minute, until a new
 * installation appears, saying it is waiting, and has no Refresh button (G1). It starts when the page opens and again
 * when an install link is followed. Time is faked; the server's pace is the one `accountViews.ts` gives.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'

const check = vi.hoisted(() => vi.fn())
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: [], isLoading: false }),
  useAction: () => vi.fn(),
  checkForGitHubAccounts: check,
  getProjects: 'getProjects', getOrgPeople: 'getOrgPeople', ignoreGitHubAccount: 'ignoreGitHubAccount',
}))

import { AccountsSection, type AccountsData } from '../AccountsSection'
import { POLL_WORDS } from '../githubWords'
import { GITHUB_POLL } from '../../accountViews'

const known = { id: 'a', installationId: 1, login: 'acme', type: 'Organization', state: 'ALLOWED', projectRule: 'EVERY_PROJECT', projectIds: [], userIds: [], decidedAt: null,
  acceptedPermissions: { contents: 'write' }, reach: { selection: 'all', canCreateRepository: true, words: '' } }
const data = { slug: 'agenthix-1', appPermissions: { contents: 'write' }, accounts: [known], poll: GITHUB_POLL } as unknown as AccountsData

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  check.mockReset()
  check.mockResolvedValue({ accounts: [], newInstallationIds: [] })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the GitHub page waits for a new installation @SC-1312', () => {
  it('asks every few seconds from when the page opens, for a minute, then stops, saying it is waiting meanwhile', async () => {
    render(<AccountsSection data={data} onChanged={vi.fn()} />)
    expect(check).not.toHaveBeenCalled()
    expect(screen.getByText(POLL_WORDS)).toBeTruthy()
    await tick(GITHUB_POLL.everyMs - 1)
    expect(check).not.toHaveBeenCalled()
    await tick(1)
    expect(check).toHaveBeenCalledTimes(1)
    expect(check).toHaveBeenCalledWith({ knownInstallationIds: [1] })
    await tick(GITHUB_POLL.forMs)
    const asked = check.mock.calls.length
    expect(asked).toBe(GITHUB_POLL.forMs / GITHUB_POLL.everyMs)
    expect(screen.queryByText(POLL_WORDS)).toBeNull()
    await tick(GITHUB_POLL.forMs)
    expect(check).toHaveBeenCalledTimes(asked)
  })

  it('stops as soon as a new installation appears, and tells the page to read the accounts again', async () => {
    const onChanged = vi.fn()
    check.mockResolvedValueOnce({ accounts: [], newInstallationIds: [] }).mockResolvedValue({ accounts: [], newInstallationIds: [2] })
    render(<AccountsSection data={data} onChanged={onChanged} />)
    await tick(GITHUB_POLL.everyMs * 2)
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(POLL_WORDS)).toBeNull()
    await tick(GITHUB_POLL.forMs)
    expect(check).toHaveBeenCalledTimes(2)
  })

  it('starts again when an install link is followed, for a minute from then, and has no Refresh button', async () => {
    render(<AccountsSection data={data} onChanged={vi.fn()} />)
    await tick(GITHUB_POLL.forMs + GITHUB_POLL.everyMs)
    const before = check.mock.calls.length
    expect(screen.queryByText(POLL_WORDS)).toBeNull()
    expect(screen.queryByRole('button', { name: /Refresh/ })).toBeNull()
    const link = screen.getByRole('link', { name: /Install on one of your GitHub accounts/ })
    link.addEventListener('click', e => e.preventDefault())
    fireEvent.click(link)
    expect(screen.getByText(POLL_WORDS)).toBeTruthy()
    await tick(GITHUB_POLL.everyMs)
    expect(check.mock.calls.length).toBe(before + 1)
    await tick(GITHUB_POLL.forMs)
    expect(check.mock.calls.length).toBe(before + GITHUB_POLL.forMs / GITHUB_POLL.everyMs)
  })
})
