// @vitest-environment jsdom
/**
 * Someone else's task run on its page (collaboration, someone else's run): who started it, the request answered by
 * another member with its person told, and an approval refused with the reason and nothing changed.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  approve: vi.fn(), reject: vi.fn(), me: 'sam' as string | null,
  members: undefined as unknown, calls: [] as [string, unknown][],
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: h.me ? { id: h.me } : null }) }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: string) => (a === 'approveManifest' ? h.approve : h.reject),
  useQuery: (q: string, args: unknown) => { h.calls.push([q, args]); return { data: args === undefined ? undefined : h.members } },
  approveManifest: 'approveManifest', rejectManifest: 'rejectManifest', getProjectMembers: 'getProjectMembers',
}))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { TaskWaiting, answerRefusedWords } from '../TaskWaiting'
import { useRunPeople } from '../useRunPeople'
import { TaskNow } from '../TaskNow'
import { taskPageWords } from '../taskPageState'

const pending = { runId: 'r7', sessionId: 's1', summary: null, pendingManifest: { tools: [{ name: 'web_fetch', reason: 'https://example.com' }], bashPatterns: [] } }
const session = { id: 's1', agentName: 'Kernel', runCount: 7 }
const refused = (status: number, message: string) => Object.assign(new Error(`Request failed with status code ${status}`), { statusCode: status, data: { message } })

beforeEach(() => {
  h.approve.mockReset(); h.reject.mockReset(); h.me = 'sam'; h.calls = []
  h.members = [{ userId: 'mia', person: { name: 'Mia' } }, { userId: 'sam', person: { name: 'Sam' } }]
})
afterEach(cleanup)

describe('whose run it is @SC-2289', () => {
  it('names the person who started it, and the same person as notified', () => {
    const { result } = renderHook(() => useRunPeople({ projectId: 'p1', onBehalfOfUserId: 'leo', runOnBehalfOfUserId: 'mia' }))
    expect(result.current).toEqual({ startedBy: 'Mia', notified: 'Mia' })
    expect(h.calls).toContainEqual(['getProjectMembers', { projectId: 'p1' }])
  })

  it('says no one started a run no person started, and notifies the task’s person', () => {
    const { result } = renderHook(() => useRunPeople({ projectId: 'p1', onBehalfOfUserId: 'mia', runOnBehalfOfUserId: null }))
    expect(result.current).toEqual({ startedBy: null, notified: 'Mia' })
  })

  it('says nothing for the viewer’s own run, and reads nobody for it', () => {
    const { result } = renderHook(() => useRunPeople({ projectId: 'p1', onBehalfOfUserId: 'sam', runOnBehalfOfUserId: 'sam' }))
    expect(result.current).toEqual({ startedBy: null, notified: null })
    expect(h.calls.filter(([, a]) => a !== undefined)).toEqual([])
  })

  it('names someone the project no longer lists as a teammate, and nobody while the members are read', () => {
    expect(renderHook(() => useRunPeople({ projectId: 'p1', onBehalfOfUserId: 'gone' })).result.current.notified).toBe('A teammate')
    h.members = undefined
    expect(renderHook(() => useRunPeople({ projectId: 'p1', onBehalfOfUserId: 'mia', runOnBehalfOfUserId: 'mia' })).result.current).toEqual({ startedBy: null, notified: null })
  })

  it('says in Now that the live run was started by them', () => {
    const NOW = new Date(2026, 10, 27, 10, 43)
    const latest = { id: 'r7', number: 7, status: 'RUNNING' as const, agent: { name: 'Kernel' }, startedAt: new Date(2026, 10, 27, 10, 31).toISOString(), endedAt: null, createdAt: new Date(2026, 10, 27, 10, 31).toISOString() }
    const words = taskPageWords({ runState: 'RUN_ACTIVE', runStateReason: null, state: 'IN_PROGRESS' }, { hasPendingApproval: false, readOnly: false, runs: [latest], now: NOW })
    render(<TaskNow kind="live" words={words} latest={latest} result={null} agentName="Kernel" now={NOW} startedBy="Mia" onDismiss={vi.fn()} onSeeRun={vi.fn()} renderMarkdown={s => <p>{s}</p>} />)
    expect(screen.getByText('Started by Mia at 10:31')).toBeTruthy()
  })
})

describe('the request of someone else’s run', () => {
  it('is answered by another member, and says its person was notified', async () => {
    h.approve.mockResolvedValue(undefined)
    const onSettled = vi.fn()
    render(<TaskWaiting session={session} pending={pending} onSettled={onSettled} runPerson="Mia" />)
    expect(screen.getByTestId('run-person-notified').textContent).toBe('Mia was notified')
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(screen.getByTestId('request-outcome').textContent).toMatch(/^✓ You approved it · /))
    expect(h.approve).toHaveBeenCalledWith({ runId: 'r7', sessionId: 's1' })
    expect(onSettled).toHaveBeenCalled()
  })

  it('says nobody was notified on the viewer’s own run', () => {
    render(<TaskWaiting session={session} pending={pending} onSettled={vi.fn()} />)
    expect(screen.queryByTestId('run-person-notified')).toBeNull()
  })

  it('refused, says the reason and that nothing changed, and the request still waits', async () => {
    h.approve.mockRejectedValue(refused(409, 'The person this run is on behalf of can no longer work in its project'))
    const onSettled = vi.fn()
    render(<TaskWaiting session={session} pending={pending} onSettled={onSettled} runPerson="Mia" />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect((await screen.findByRole('alert')).textContent).toContain('The person this run is on behalf of can no longer work in its project. Nothing was changed.')
    expect(screen.getByTestId('request-card').getAttribute('data-state')).toBe('waiting')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
    expect(onSettled).not.toHaveBeenCalled()
  })

  it('words a refusal whatever its punctuation, and a failure with no words of hq’s own', () => {
    expect(answerRefusedWords(refused(403, 'Approving this needs the Member role.'), 'It was not approved.')).toBe('Approving this needs the Member role. Nothing was changed.')
    expect(answerRefusedWords(new Error('HQ did not answer.'), 'It was not approved.')).toBe('HQ did not answer. Nothing was changed.')
  })
})
