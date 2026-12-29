// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const data = vi.hoisted(() => ({ workflow: null as unknown, version: null as unknown, workflowError: null as unknown, otherError: null as unknown }))
const approve = vi.hoisted(() => vi.fn().mockResolvedValue({ number: 2, enabled: true }))
const decline = vi.hoisted(() => vi.fn().mockResolvedValue({ number: 2 }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args?: { number?: number }) => (op === 'getWorkflow'
    ? { data: data.workflow, error: data.workflowError, dataUpdatedAt: 0, refetch: vi.fn() }
    : op === 'getWorkflowVersion'
      ? (args?.number === 1 ? { data: undefined, error: data.otherError, dataUpdatedAt: 0, refetch: vi.fn() } : { data: data.version, error: null, dataUpdatedAt: 0, refetch: vi.fn() })
      : { data: [] }),
  useAction: (op: string) => (op === 'approveWorkflowVersion' ? approve : decline),
  getWorkflow: 'getWorkflow', getWorkflowVersion: 'getWorkflowVersion', approveWorkflowVersion: 'approveWorkflowVersion',
  declineWorkflowVersion: 'declineWorkflowVersion', getAgents: 'getAgents', getProjectMembers: 'getProjectMembers',
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))

import { VersionReviewView } from '../VersionReviewView'

const HASH = 'a'.repeat(64)
const definition = { name: 'w', description: '', steps: [{ name: 'Restart', run: 'ssh x', secrets: ['KEY'], timeoutSeconds: null }], variables: [], parameters: [], hosts: [], github: {}, timeoutSeconds: 600, files: [] }
const place = { type: 'project' as const, id: 'p1' }
const setup = (mayAdminister: boolean, state = 'PROPOSED') => {
  data.workflow = { name: 'deploy', mayAdminister, versions: [{ number: 2, origin: 'PROPOSED', proposedByAgentId: null }] }
  data.version = {
    number: 2, hash: HASH, state, definition, files: [], approvedNumber: 1, needsApprovalAgain: null,
    reviewLevel: 'LOW', reviewPoints: { points: [{ file: 'workflow.yaml', line: 18, text: 'Adds step 5' }] },
    checkSummary: 'Adds step 5. Gives it KEY.', checkFlags: [{ rule: 3, high: false, message: 'step 5 newly gets KEY' }],
    diff: { files: [{ path: 'workflow.yaml', change: 'changed', modeChanged: false, binary: false, lines: [{ kind: 'same', text: 'a' }, { kind: 'added', text: 'b' }] }], settings: [{ setting: 'steps[0]', before: '', after: 'Restart' }] },
  }
}
const props = { place, workflowId: 'w1', number: 2, against: null, onBack: vi.fn(), onDecided: vi.fn() }

beforeEach(() => { cleanup(); vi.clearAllMocks(); data.workflowError = null; data.otherError = null })

describe('the full review @SC-1289 @SC-1929', () => {
  it('shows the reviewer first, then the checks and the changes', () => {
    setup(true)
    render(<VersionReviewView {...props} />)
    const order = [screen.getByTestId('review-points'), screen.getByTestId('review-checks'), screen.getByTestId('diff-settings')]
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText(/Adds step 5 \(/)).toBeTruthy()
    expect(screen.getByText('step 5 newly gets KEY', { exact: false })).toBeTruthy()
  })

  it('shows the environment and which step gets which secret, and what the environment was', () => {
    setup(true)
    const { unmount } = render(<VersionReviewView {...props} />)
    const card = () => screen.getByTestId('review-environment').textContent
    expect(card()).toContain('EnvironmentDefault')
    expect(card()).toContain('KEY to Restart')
    expect(card()).not.toContain('was')
    unmount()
    const version = data.version as { definition: object; diff: { settings: object[] } }
    data.version = { ...version, definition: { ...definition, environment: 'Production' }, diff: { ...version.diff, settings: [{ setting: 'environment', before: 'Staging', after: 'Production' }] } }
    render(<VersionReviewView {...props} />)
    expect(card()).toContain('Productionwas Staging in version 1')
  })

  it('approves exactly the version shown, by its hash', async () => {
    setup(true)
    render(<VersionReviewView {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve version 2' }))
    await waitFor(() => expect(props.onDecided).toHaveBeenCalled())
    expect(approve).toHaveBeenCalledWith({ workflowId: 'w1', hash: HASH, via: 'review' })
  })

  it('declines by hash', async () => {
    setup(true)
    render(<VersionReviewView {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    await waitFor(() => expect(decline).toHaveBeenCalledWith({ workflowId: 'w1', hash: HASH }))
  })

  it('offers no decision to someone who may not make it, or on a version already decided', () => {
    setup(false)
    const { unmount } = render(<VersionReviewView {...props} />)
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull()
    unmount()
    setup(true, 'APPROVED')
    render(<VersionReviewView {...props} />)
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull()
  })

  it('says a failed workflow read with Try again, not Loading… for ever', () => {
    setup(true)
    data.workflow = undefined
    data.workflowError = new Error('down')
    render(<VersionReviewView {...props} />)
    expect(screen.getByText('The version could not be read')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText('Loading…')).toBeNull()
  })

  it('says a failed read of the version compared with, not Loading… for ever', () => {
    setup(true)
    data.otherError = new Error('down')
    render(<VersionReviewView {...props} against={1} />)
    expect(screen.getByText('The version could not be read')).toBeTruthy()
    expect(screen.queryByText('Loading…')).toBeNull()
  })
})
