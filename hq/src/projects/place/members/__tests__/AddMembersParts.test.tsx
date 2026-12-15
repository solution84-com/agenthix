// @vitest-environment jsdom
/** The Add members dialog's frame: as tall as its content, or kept inside the window with Done in view. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { AddMembersFrame } from '../AddMembersParts'

afterEach(cleanup)

describe('the Add members dialog', () => {
  const frame = (bounded?: boolean) => {
    const on = { onTab: vi.fn(), onClose: vi.fn() }
    render(<AddMembersFrame projectName="Shop" tab="people" tabs={['people', 'agents']} bounded={bounded} {...on}><p>list</p></AddMembersFrame>)
    return on
  }
  it('has its tabs, its content and one Done', () => {
    const on = frame()
    expect(screen.getByRole('dialog', { name: 'Add to Shop' })).toBeTruthy()
    expect(screen.queryByTestId('modal-footer')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Agents' }))
    expect(on.onTab).toHaveBeenCalledWith('agents')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(on.onClose).toHaveBeenCalled()
  })
  it('keeps Done in view under a tall list', () => {
    frame(true)
    expect(screen.getAllByRole('button', { name: 'Done' })).toHaveLength(1)
    expect(within(screen.getByTestId('modal-footer')).getByRole('button', { name: 'Done' })).toBeTruthy()
  })
})
