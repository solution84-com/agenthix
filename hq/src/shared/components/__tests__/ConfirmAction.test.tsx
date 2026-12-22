// @vitest-environment jsdom
/** A confirm whose action fails: the question closes, the failure is said once, with a way on. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConfirmAction, type ConfirmActionProps } from '../ConfirmAction'
import { READ_FAILURES } from '../../testing/readFailures'

afterEach(cleanup)
const down = () => Object.assign(new Error('Request failed: POST http://hq/operations/x'), { name: 'NetworkError' })

/** As its callers do: drawn while open, and gone once closed. */
function Caller(props: Partial<ConfirmActionProps<unknown>> & { act: () => Promise<unknown>; closed?: () => void }) {
  const [open, setOpen] = React.useState(true)
  if (!open) return <p>closed</p>
  return (
    <ConfirmAction title="Delete it?" description="Its record stays." confirmLabel="Delete" destructive failedTitle="It was not deleted" {...props}
      onClose={() => { props.closed?.(); setOpen(false) }} />
  )
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('a confirm and what it does @SC-1936', () => {
  it('asks first, does nothing on Cancel, and closes once it worked', async () => {
    const act = vi.fn(async () => 'done')
    render(<Caller act={act} />)
    expect(screen.getByText('Its record stays.')).toBeTruthy()
    press('Cancel')
    expect(act).not.toHaveBeenCalled()
    cleanup()
    render(<Caller act={act} />)
    press('Delete')
    expect(await screen.findByText('closed')).toBeTruthy()
    expect(act).toHaveBeenCalledOnce()
  })

  it.each(READ_FAILURES)('after %s, closes the question and says the failure once', async (_name, error, words, canRetry) => {
    const closed = vi.fn()
    render(<Caller act={() => Promise.reject(error)} closed={closed} />)
    press('Delete')
    expect((await screen.findByRole('alert')).textContent).toBe(words)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'It was not deleted' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(canRetry)
    expect(closed).not.toHaveBeenCalled()
    press('Close')
    expect(screen.getByText('closed')).toBeTruthy()
    expect(closed).toHaveBeenCalledOnce()
  })

  it('Try again acts at once, says a second failure too, and closes once it works', async () => {
    const act = vi.fn().mockRejectedValueOnce(down()).mockRejectedValueOnce(down()).mockResolvedValue(undefined)
    render(<Caller act={act} />)
    press('Delete')
    await screen.findByRole('alert')
    press('Try again')
    await waitFor(() => expect(act).toHaveBeenCalledTimes(2))
    await screen.findByRole('alert')
    expect(screen.queryByText('Delete it?')).toBeNull()
    press('Try again')
    expect(await screen.findByText('closed')).toBeTruthy()
    expect(act).toHaveBeenCalledTimes(3)
  })
})
