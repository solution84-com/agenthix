// @vitest-environment jsdom
/**
 * Losing HQ during a press keeps the page; a sign-out and an ended session still sign out. Wasp's own client, page
 * wrapper and actions are the real ones: only the network is replaced.
 */
import { useState, type ComponentType } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, configure, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { logout } from 'wasp/client/auth'
import { getSessionId, setSessionId } from 'wasp/client/api'
import { initializeQueryClient, queryClientInitialized, uploadPersonPicture } from 'wasp/client/operations'
import { setupClient } from '../queryClient'
import { pressFailureWords } from '../shared/failureWords'

/** What HQ does with a request to this path: an answer, or none. */
type Hq = (path: string) => Response
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const away: Hq = () => { throw new TypeError('Failed to fetch') }
const avery = { json: { id: 'u1', identities: {} } }
let hq: Hq
const asked = vi.fn()

// Wasp's client makes a failed read twice more, within a second.
configure({ asyncUtilTimeout: 5000 })

let client: Awaited<typeof queryClientInitialized>
beforeAll(async () => {
  setupClient()
  initializeQueryClient()
  client = await queryClientInitialized
  client.setDefaultOptions({ ...client.getDefaultOptions(), queries: { ...client.getDefaultOptions().queries, retryDelay: 0 } })
})
beforeEach(() => {
  asked.mockReset()
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url)
    asked(pathname)
    return hq(pathname)
  })
  hq = path => (path === '/auth/me' ? json(avery) : json({ json: null }))
  setSessionId('session-1')
})
afterEach(() => { cleanup(); client.clear() })
afterAll(() => vi.unstubAllGlobals())

// Not a plain import: Wasp compiles this file into the package that one would read its types from.
const { createAuthRequiredPage } = await vi.importActual<{ createAuthRequiredPage: (page: ComponentType) => ComponentType }>('wasp/client/app')
const Page = createAuthRequiredPage(function Profile() {
  const [failure, setFailure] = useState('')
  return (
    <main>
      <input aria-label="Name" />
      <button type="button" onClick={() => { uploadPersonPicture({ userId: 'u1', dataUrl: 'data:' }).catch(e => setFailure(pressFailureWords(e))) }}>Use picture</button>
      <p>{failure}</p>
    </main>
  )
})

async function open() {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/me']}>
        <Routes><Route path="/me" element={<Page />} /><Route path="/login" element={<h1>Sign in</h1>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('button', { name: 'Use picture' })
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Avery' } })
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Use picture' }))
const readsOfPerson = () => asked.mock.calls.filter(([path]) => path === '/auth/me').length

describe('the signed-in person when HQ cannot be reached @SC-1938', () => {
  it.each<[string, Hq, string]>([
    ['no answer', away, 'HQ did not answer.'],
    ['a gateway’s 502', () => new Response('', { status: 502 }), 'HQ did not answer.'],
    ['HQ’s own error', () => new Response('', { status: 500 }), 'Something went wrong in HQ.'],
  ])('a press that fails with %s says so where it was pressed, and the page and what was typed stay', async (_, failing, words) => {
    await open()
    hq = failing
    press()
    expect(await screen.findByText(words)).toBeTruthy()
    // The person was read again, and that read failed too: the action declares `User`.
    expect(readsOfPerson()).toBeGreaterThan(1)
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Avery')
    expect(screen.queryByText(/Failed to load user data/)).toBeNull()
    expect(getSessionId()).toBe('session-1')
  })

  it('reads them again on the next press once HQ is back', async () => {
    await open()
    hq = away
    press()
    await screen.findByText('HQ did not answer.')
    hq = path => (path === '/auth/me' ? json({ json: { id: 'u1', identities: {}, isAdmin: true } }) : json({ json: null }))
    press()
    await vi.waitFor(() => expect(client.getQueryData(['auth/me'])).toMatchObject({ isAdmin: true }), 5000)
  })

  it.each<[string, Hq]>([
    ['with HQ answering', path => (path === '/auth/me' ? json({ json: null }) : json({ success: true }))],
    ['with HQ away', away],
  ])('signing out %s goes to the sign-in page', async (_, answers) => {
    await open()
    hq = answers
    await act(async () => { await logout().catch(() => {}) })
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(getSessionId()).toBeNull()
    expect(client.getQueryData(['auth/me']) ?? null).toBeNull()
  })

  it('a session that ended goes to the sign-in page, whichever request heard it', async () => {
    await open()
    // The press gets no answer, so the read of the person is the first to hear that the session has ended.
    hq = path => (path === '/auth/me' ? json({ message: 'Invalid credentials' }, 401) : away(path))
    press()
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(getSessionId()).toBeNull()
  })

  it('a session that ended before a press goes to the sign-in page, not to an error', async () => {
    await open()
    // With the session dropped after the press's own 401, HQ answers that nobody is signed in.
    hq = path => (path === '/auth/me' ? json({ json: null }) : json({ message: 'Invalid credentials' }, 401))
    press()
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
  })

  it('a first read that fails is not hidden: nobody is known yet', async () => {
    hq = away
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/me']}><Routes><Route path="/me" element={<Page />} /></Routes></MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText(/Failed to load user data/)).toBeTruthy()
  })
})
