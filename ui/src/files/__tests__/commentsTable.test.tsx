/**
 * A table's part in Comments mode (comments-parts section 1): a cell, a row by its number or a column by its header,
 * quoted from the file; pins at the row in the file, not where a sort puts it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FileFrame } from '../FileFrame'
import type { RendererComments } from '../comments/rendererComments'
import { ready, relayServing } from './testKit'

const csv = 'name,qty,\nbolt,10,x\nnut,9,y\n'
const comments = (over: Partial<RendererComments> = {}): RendererComments => ({
  pins: [], selected: null, picking: false, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(), ...over,
})
const open = (c: RendererComments) =>
  render(<FileFrame answer={ready({ name: 'stock.csv', kind: 'csv', contentType: 'text/csv', size: csv.length })} name="stock.csv" onReopen={() => {}} comments={c} />)
const press = (el: Element) => { fireEvent.pointerDown(el); fireEvent.pointerUp(el) }

let rect: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  // jsdom lays nothing out: each row sits 20 px under the one before.
  rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const cell = this.getAttribute('data-cell') ?? this.getAttribute('data-row-head')
    const row = cell ? Number(cell.split(',')[0]) : 0
    return { top: row * 20, left: 40, width: 100, height: 20, right: 140, bottom: row * 20 + 20, x: 40, y: row * 20, toJSON: () => ({}) } as DOMRect
  })
  relayServing(new TextEncoder().encode(csv))
})
afterEach(() => { rect.mockRestore(); vi.unstubAllGlobals() })

describe('Comments mode in the table renderer @SC-2254', () => {
  it('picks a cell, a row and a column, each quoted from the file', async () => {
    const c = comments({ picking: true })
    const { container } = open(c)
    await screen.findByText('bolt')
    press(container.querySelector('[data-cell="2,1"]')!)
    expect(c.onPick).toHaveBeenLastCalledWith({ kind: 'cell', row: 2, column: 'qty', text: '9' })
    press(container.querySelector('[data-row-head="1"]')!)
    expect(c.onPick).toHaveBeenLastCalledWith({ kind: 'cell', row: 1, text: 'bolt, 10, x' })
    press(container.querySelector('[data-column-head="0"]')!)
    expect(c.onPick).toHaveBeenLastCalledWith({ kind: 'cell', column: 'name', text: 'name' })
    // A column with no header cannot be named, so none of its cells is a part.
    c.onPick = vi.fn()
    press(container.querySelector('[data-cell="1,2"]')!)
    press(container.querySelector('[data-column-head="2"]')!)
    expect(c.onPick).not.toHaveBeenCalled()
  })

  it('pins a cell found again by its value when its row moved, and says which cannot be found', async () => {
    const c = comments({
      pins: [
        { id: 'c1', n: 1, part: { kind: 'cell', row: 1, column: 'qty', text: '9' }, fileState: 'changed', words: 'Check the count' },
        { id: 'c2', n: 2, part: { kind: 'cell', row: 1, column: 'price', text: '4' }, fileState: 'changed', words: 'Gone' },
      ],
    })
    open(c)
    const pin = await screen.findByRole('button', { name: 'Comment 1, Check the count' })
    // Row 2 now holds 9.
    expect(pin.style.top).toBe('40px')
    await waitFor(() => expect(c.onLost).toHaveBeenCalledWith(['c2']))
  })

  it('pins a row at its row in the file after a sort', async () => {
    const c = comments({ pins: [{ id: 'c1', n: 1, part: { kind: 'cell', row: 1, text: 'bolt, 10, x' }, fileState: 'same', words: 'Bolt' }] })
    const { container } = open(c)
    await screen.findByText('bolt')
    fireEvent.click(screen.getByRole('button', { name: /^qty/ }))
    const pin = await screen.findByRole('button', { name: 'Comment 1, Bolt' })
    expect(pin.style.top).toBe('20px')
    expect(container.querySelector('[data-row-head="1"]')).toBeTruthy()
  })
})

describe('the pins follow the drawn rows', () => {
  it('measures again when a sort moves the rows, so each pin sits beside its own row', async () => {
    rect.mockImplementation(function (this: Element) {
      // Laid out by where the row is drawn now: a sort moves a row's cells down or up.
      const tr = this.closest('tbody tr')
      const index = tr ? [...tr.parentElement!.children].indexOf(tr) + 1 : 0
      return { top: index * 20, left: 40, width: 100, height: 20, right: 140, bottom: index * 20 + 20, x: 40, y: index * 20, toJSON: () => ({}) } as DOMRect
    })
    const c = comments({ pins: [{ id: 'c1', n: 1, part: { kind: 'cell', row: 1, text: 'bolt, 10, x' }, fileState: 'same', words: 'Bolt' }] })
    open(c)
    await screen.findByText('bolt')
    const pin = await screen.findByRole('button', { name: 'Comment 1, Bolt' })
    expect(pin.style.top).toBe('20px')
    // Sorted by qty, ascending: nut (9) is drawn first, bolt (10) second.
    fireEvent.click(screen.getByRole('button', { name: /^qty/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Comment 1, Bolt' }).style.top).toBe('40px'))
  })
})
