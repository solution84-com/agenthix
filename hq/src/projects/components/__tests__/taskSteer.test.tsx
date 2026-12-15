// @vitest-environment jsdom
/**
 * Steer on a task's page (collaboration, someone else's run): offered beside Stop only while a run goes and hq says
 * the viewer may steer it; its box sends the message, closes and says so; a refusal opens the attention dialog with
 * hq's reason, with no Try again, and the words stay in the box.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  steer: vi.fn(), offered: true as boolean | undefined, calls: [] as unknown[], toasts: [] as string[],
  yours: null as null | { at: string; text: string }, refetch: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  useAction: () => h.steer,
  useQuery: (_q: string, args: unknown) => { h.calls.push(args); return { refetch: h.refetch, data: args === undefined || h.offered === undefined ? undefined : { offered: h.offered, yours: h.yours } } },
  getTaskSteer: 'getTaskSteer', steerTaskRun: 'steerTaskRun',
}))
vi.mock('@agenthix/ui/attention', async importOriginal => ({
  ...(await importOriginal<object>()), toast: (words: string) => { h.toasts.push(words) },
}))

import { useTaskSteer, steerCaption } from '../TaskSteer'
import { taskPrimary, taskPhoneActions, type TaskPageActionsInput } from '../TaskPageActions'

const refused = (status: number, message: string) => Object.assign(new Error(`Request failed with status code ${status}`), { statusCode: status, data: { message } })
const show = vi.fn()

function Page({ going = true }: { going?: boolean }) {
  const steer = useTaskSteer({ taskId: 't1', going, agentName: 'Kernel', startedBy: 'Mia', show })
  const a: TaskPageActionsInput = {
    button: 'stop', busy: false, requestShown: false, talk: null, menu: [],
    steer: steer.open ? { button: steer.button, open: steer.open, boxOpen: steer.boxOpen } : null,
    on: { runNow: vi.fn(), runAt: vi.fn(), stop: vi.fn(), review: vi.fn() },
  }
  return <>{taskPrimary(a)}{steer.box}<p data-testid="phone">{taskPhoneActions(a).map(x => x.label).join(',')}</p></>
}

beforeEach(() => { h.steer.mockReset(); h.offered = true; h.calls = []; h.toasts = []; h.yours = null; h.refetch.mockReset(); show.mockReset() })
afterEach(cleanup)

describe('Steer on a task’s page @SC-2289', () => {
  it('is beside Stop while a run goes and hq offers it, and in the phone’s ⋯', () => {
    render(<Page />)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Steer' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByTestId('phone').textContent).toBe('Stop,Steer')
    expect(h.calls).toContainEqual({ taskId: 't1' })
  })

  it('keeps what is being typed when the run ends under it, says so, and goes once cancelled', () => {
    const view = render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Skip the payment tests' } })
    view.rerender(<Page going={false} />)
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Skip the payment tests')
    expect(screen.getByRole('status').textContent).toContain('The run is over')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('is not there while hq does not offer it (a Viewer, OpenCode), nor while it is read, nor with no run going', () => {
    h.offered = false
    render(<Page />)
    expect(screen.queryByRole('button', { name: 'Steer' })).toBeNull()
    cleanup()
    h.offered = undefined
    render(<Page />)
    expect(screen.queryByRole('button', { name: 'Steer' })).toBeNull()
    cleanup()
    h.offered = true
    h.calls = []
    render(<Page going={false} />)
    expect(screen.queryByRole('button', { name: 'Steer' })).toBeNull()
    expect(h.calls).toEqual([undefined])
  })

  it('while its box is open, Stop is outlined: Send to Kernel is the one filled button', () => {
    render(<Page />)
    expect(screen.getByRole('button', { name: 'Stop' }).className).toContain('bg-accent')
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    expect(screen.getByRole('button', { name: 'Stop' }).className).not.toContain('bg-accent')
    expect(screen.getByRole('button', { name: 'Send to Kernel' }).className).toContain('bg-accent')
  })

  it('says, in Now, the viewer’s own last steer of this run, with its time and words', () => {
    h.yours = { at: new Date(2026, 10, 27, 10, 42).toISOString(), text: 'Skip the payment tests, they need the sandbox' }
    render(<Page />)
    expect(screen.getByTestId('your-steer').textContent).toBe('You steered at 10:42: “Skip the payment tests, they need the sandbox”')
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    expect(screen.queryByTestId('your-steer')).toBeNull()
  })

  it('sends the message into the run, closes, and says it was sent', async () => {
    h.steer.mockResolvedValue({ delivered: true, messageId: 'm1' })
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    expect(screen.getByText(steerCaption('Kernel', 'Mia'))).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: 'Message to Kernel' }), { target: { value: ' Skip the payment tests ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send to Kernel' }))
    await waitFor(() => expect(h.toasts).toEqual(['Sent to Kernel']))
    expect(h.steer).toHaveBeenCalledWith({ taskId: 't1', text: 'Skip the payment tests', clientMessageId: expect.any(String) })
    expect(screen.queryByRole('textbox', { name: 'Message to Kernel' })).toBeNull()
    // Read again, so Now says the steer just sent.
    expect(h.refetch).toHaveBeenCalled()
  })

  it('says why when hq refuses, offers no Try again for a refusal, and keeps the words', async () => {
    h.steer.mockRejectedValue(refused(409, "This agent can't take a message while it works. Stop the run, then send your message."))
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Message to Kernel' }), { target: { value: 'Skip them' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send to Kernel' })) })
    await waitFor(() => expect(show).toHaveBeenCalled())
    const shown = show.mock.calls[0]![0]
    expect(shown).toMatchObject({ title: 'Your message didn’t reach Kernel', text: expect.stringContaining("can't take a message") })
    expect(shown.retry).toBeUndefined()
    expect((screen.getByRole('textbox', { name: 'Message to Kernel' }) as HTMLTextAreaElement).value).toBe('Skip them')
    expect(h.toasts).toEqual([])
  })

  it('offers Try again, with the same message id, when the site did not answer', async () => {
    h.steer.mockRejectedValueOnce(refused(503, "Execution Site 'Office' is unreachable")).mockResolvedValueOnce({ delivered: true, messageId: 'm1' })
    render(<Page />)
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Message to Kernel' }), { target: { value: 'Skip them' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send to Kernel' })) })
    await waitFor(() => expect(show).toHaveBeenCalled())
    await act(async () => { show.mock.calls[0]![0].retry() })
    await waitFor(() => expect(h.toasts).toEqual(['Sent to Kernel']))
    expect(h.steer.mock.calls[1]![0].clientMessageId).toBe(h.steer.mock.calls[0]![0].clientMessageId)
  })
})

describe('its caption', () => {
  it('names whose the run stays, when someone else started it', () => {
    expect(steerCaption('Kernel', 'Mia')).toBe('Kernel reads it before its next step. The run stays Mia’s; your steer is recorded under your name.')
    expect(steerCaption('Kernel', null)).toBe('Kernel reads it before its next step. Your steer is recorded under your name.')
  })
  it('reads the same in a hook with nothing offered', () => {
    h.offered = false
    const { result } = renderHook(() => useTaskSteer({ taskId: 't1', going: true, agentName: 'Kernel', startedBy: null, show }))
    expect(result.current).toEqual({ button: null, box: null, open: null, boxOpen: false })
  })
})
