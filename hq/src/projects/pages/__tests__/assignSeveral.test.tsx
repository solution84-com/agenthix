// @vitest-environment jsdom
/** Assign agent… over several ticked tasks (Home and Questions spec, O4): nobody's change is undone unseen, and the keyboard goes on. */
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ give: vi.fn(), failure: vi.fn(), readAgain: vi.fn() }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'avery' } }) }))
vi.mock('wasp/client/operations', () => new Proxy({ useQuery: () => ({ data: undefined }), useAction: (a: unknown) => (a === 'updateTask' ? h.give : vi.fn()) }, {
  get: (target, name) => (name in target ? target[name as keyof typeof target] : String(name)), has: () => true,
}))
vi.mock('../../hooks/useProjectAgents', () => ({ useProjectAgents: () => [{ id: 'writer', name: 'Writer' }] }))

import type { TaskListRowData } from '@agenthix/ui/tasks'
import { useTaskSelection } from '../useTaskSelection'

const rows = (over: Record<string, unknown> = {}) => [
  { id: 'a', key: 'WEB-1', agent: { id: 'writer', name: 'Writer' }, connectedAgent: null, ...over }, { id: 'b', key: 'WEB-2', agent: null, connectedAgent: null },
] as unknown as TaskListRowData[]

function List({ lines }: { lines: TaskListRowData[] }) {
  const s = useTaskSelection({ project: { id: 'p1', key: 'WEB', name: 'Web' }, rows: lines, parents: [], enabled: true, onFailure: h.failure, readAgain: h.readAgain })
  return <><div ref={s.list} tabIndex={-1} data-testid="list" />{s.actions.map(a => <button key={a.label} onClick={a.onSelect}>{a.label}</button>)}<button onClick={() => s.toggle(lines[0]!)}>Untick WEB-1</button><p>{[...s.selected].join()}</p>{s.dialog}</>
}
const AGENT = { name: 'Agent' }
const CODEX = { agent: null, connectedAgent: { userId: 'casey', name: 'Casey', via: 'Codex' } }

beforeEach(() => { h.give.mockReset().mockResolvedValue({ ok: true }); h.failure.mockReset(); h.readAgain.mockReset().mockResolvedValue(null) })
afterEach(cleanup)

it('sends the agent each had when the dialog opened, and reads those it did not reach again @SC-2662', async () => {
  h.give.mockImplementation(({ taskId }: { taskId: string }) => (taskId === 'a' ? Promise.reject(Object.assign(new Error('x'), { statusCode: 409 })) : Promise.resolve({ ok: true })))
  const { rerender } = render(<List lines={rows()} />)
  fireEvent.click(screen.getByText('Select all 2'))
  fireEvent.click(screen.getByText('Assign agent…'))
  // A colleague's change arrives while the dialog is open.
  rerender(<List lines={rows(CODEX)} />)
  fireEvent.change(screen.getByRole('combobox', AGENT), { target: { value: 'writer' } })
  fireEvent.click(screen.getByRole('button', { name: 'Assign' }))
  await waitFor(() => expect(h.failure).toHaveBeenCalledWith(expect.stringContaining('WEB-1')))
  expect(h.give.mock.calls.map(c => c[0])).toEqual([
    { taskId: 'a', assignedAgentId: 'writer', agentSeen: 'agent:writer' }, { taskId: 'b', assignedAgentId: 'writer', agentSeen: 'none' },
  ])
  await waitFor(() => expect(h.readAgain).toHaveBeenCalled())
  // The one it did not reach stays ticked, and another try is made over who has it now.
  h.give.mockReset().mockResolvedValue({ ok: true })
  fireEvent.click(screen.getByText('Assign agent…'))
  fireEvent.change(screen.getByRole('combobox', AGENT), { target: { value: 'writer' } })
  fireEvent.click(screen.getByRole('button', { name: 'Assign' }))
  await waitFor(() => expect(h.give.mock.calls.map(c => c[0])).toEqual([{ taskId: 'a', assignedAgentId: 'writer', agentSeen: 'connection:casey:Codex' }]))
})

it('says that all are done and puts the keyboard on the list @SC-2662', async () => {
  render(<List lines={rows()} />)
  const assign = () => {
    fireEvent.click(screen.getByText('Assign agent…'))
    fireEvent.change(screen.getByRole('combobox', AGENT), { target: { value: 'writer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }))
  }
  fireEvent.click(screen.getByText('Select all 2'))
  assign()
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 tasks were assigned.'))
  expect(document.activeElement).toBe(screen.getByTestId('list'))

  // Closed later with nothing done, a dialog gives the keyboard back to its own button.
  fireEvent.click(screen.getByText('Select all 2'))
  screen.getByText('Assign agent…').focus()
  fireEvent.click(screen.getByText('Assign agent…'))
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(document.activeElement).toBe(screen.getByText('Assign agent…'))

  // The same thing done again goes on from the list again.
  assign()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('list')))
})

it('asks first when a connected agent last said it was running one of them @SC-2662', async () => {
  const at = new Date(Date.now() - 3_600_000).toISOString()
  render(<List lines={rows({ agent: null, connectedAgent: { ...CODEX.connectedAgent, report: { state: 'RUNNING', at, where: null, link: null } } })} />)
  const pick = () => {
    fireEvent.click(screen.getByText('Assign agent…'))
    fireEvent.change(screen.getByRole('combobox', AGENT), { target: { value: 'writer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }))
  }
  fireEvent.click(screen.getByText('Select all 2'))
  pick()
  expect(screen.getByText(/WEB-1: Codex, for Casey, last said it was running/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(h.give).not.toHaveBeenCalled()
  pick()
  fireEvent.click(screen.getByRole('button', { name: 'Give to Writer' }))
  await waitFor(() => expect(h.give.mock.calls.map(c => c[0].taskId)).toEqual(['a', 'b']))
})
