import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CommentPart } from '@agenthix/core'
import { FileFrame } from '../FileFrame'
import { locatePart, findLines } from '../comments/locate'
import { stackPins, pinLabel } from '../comments/stackPins'
import { readPagePickMessage, PAGE_PICK_MESSAGE } from '../comments/pagePick'
import { areaPlacing } from '../comments/areaPlacing'
import { rendererTakesComments } from '../registry'
import type { RendererComments } from '../comments/rendererComments'
import { ready, relayServing } from './testKit'

const source = (text: string) => new TextEncoder().encode(text)

describe('finding a part again (comments-parts section 2) @SC-2254', () => {
  const file = 'a\nb\nif (coupon)\n  apply()\nc\nif (coupon)\n  apply()\n'

  it('keeps the stored lines while the file is as it was', () => {
    expect(locatePart({ kind: 'lines', lines: [3, 4], text: 'whatever' }, file, 'same')).toEqual({ kind: 'lines', lines: [3, 4] })
  })

  it('finds the same text as a whole, nearest the old lines, after a change', () => {
    const part: CommentPart = { kind: 'lines', lines: [7, 8], text: 'if (coupon)\n  apply()' }
    expect(locatePart(part, file, 'changed')).toEqual({ kind: 'lines', lines: [6, 7] })
    expect(locatePart({ ...part, lines: [1, 2] }, file, 'changed')).toEqual({ kind: 'lines', lines: [3, 4] })
  })

  it('reads Unpinned (null) when the text is not there as a whole', () => {
    expect(locatePart({ kind: 'block', lines: [3, 3], text: 'if (coupon) {' }, file, 'changed')).toBeNull()
    expect(findLines(file, '   ', 1)).toBeNull()
  })

  it('finds a JSON path, a CSV cell by its header and value, a diagram node; never searches an area', () => {
    expect(locatePart({ kind: 'path', path: 'orders[1].total', value: '5' }, '{"orders":[{},{"total":5}]}', 'changed')).toEqual({ kind: 'path', path: 'orders[1].total' })
    expect(locatePart({ kind: 'path', path: 'gone', value: '5' }, '{"orders":[]}', 'changed')).toBeNull()
    const csv = 'plan,price\nStarter,9\nTeam,29\n'
    expect(locatePart({ kind: 'cell', row: 1, column: 'price', text: '29' }, csv, 'changed')).toEqual({ kind: 'cell', row: 2, column: 1 })
    expect(locatePart({ kind: 'cell', row: 1, column: 'cost', text: '9' }, csv, 'changed')).toBeNull()
    expect(locatePart({ kind: 'node', node: 'Coupon' }, 'graph TD\n  Coupon --> Pay\n', 'changed')).toEqual({ kind: 'node', node: 'Coupon' })
    expect(locatePart({ kind: 'area', area: [0.1, 0.1, 0.2, 0.2] }, '', 'changed')).toMatchObject({ kind: 'area', changedSince: true })
  })
})

describe('pins at one spot', () => {
  it('stacks pins that would overlap into one, numbered by the lowest, with a count', () => {
    const pin = (id: string, n: number, top: number) => ({ id, n, top, left: 0, part: { kind: 'area', area: [0, 0, 1, 1] } as CommentPart, fileState: 'same' as const, words: `words ${n}` })
    const stacks = stackPins([pin('a', 3, 100), pin('b', 1, 104), pin('c', 2, 300)])
    expect(stacks.map(s => [s.n, s.count])).toEqual([[1, 2], [2, 1]])
    expect(pinLabel(stacks[0])).toBe('Comments 1 and 1 more here, words 3')
  })
})

describe('a pick proposed from inside a page (security rules 11 and 13)', () => {
  it('takes only an element or an area, with only its kind\'s fields', () => {
    expect(readPagePickMessage({ type: PAGE_PICK_MESSAGE, part: { kind: 'element', element: 'h1', text: 'Order summary', says: 'injected', state: 'resolved' } }))
      .toEqual({ kind: 'element', element: 'h1', text: 'Order summary' })
    expect(readPagePickMessage({ type: PAGE_PICK_MESSAGE, part: { kind: 'lines', lines: [1, 2], text: 'x' } })).toBeNull()
    expect(readPagePickMessage({ type: 'agenthix:page-link', href: 'https://x' })).toBeNull()
    expect(readPagePickMessage({ type: PAGE_PICK_MESSAGE, part: { kind: 'element', element: '', text: 'x' } })).toBeNull()
  })
})

describe('an area drawn on a picture', () => {
  it('is the fractions of the drawn picture, and a press is the whole picture', () => {
    const picture = { getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 100, right: 300, bottom: 150 }) } as unknown as Element
    const placing = areaPlacing(() => picture)
    expect(placing.pickArea!({ x: 160, y: 80 }, { x: 220, y: 115 })).toEqual({ kind: 'area', area: [0.3, 0.3, 0.3, 0.35] })
    expect(placing.pickArea!({ x: 150, y: 60 }, { x: 151, y: 61 })).toEqual({ kind: 'area', area: [0, 0, 1, 1] })
    expect(placing.pickArea!({ x: 10, y: 10 }, { x: 11, y: 11 })).toBeNull()
  })
})

describe('Comments mode in the code and text renderers', () => {
  let rect: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    // jsdom lays nothing out: each drawn line sits 20 px under the one before.
    rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const line = Number(this.getAttribute('data-line') ?? 0)
      return { top: line * 20, left: 40, width: 400, height: line ? 20 : 1000, right: 440, bottom: line ? line * 20 + 20 : 1000, x: 40, y: line * 20, toJSON: () => ({}) } as DOMRect
    })
  })
  afterEach(() => { rect.mockRestore(); vi.unstubAllGlobals() })

  const comments = (over: Partial<RendererComments> = {}): RendererComments => ({
    pins: [], selected: null, picking: false, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(), ...over,
  })

  it('picks a run of lines by a drag, quoting them from the file', async () => {
    const body = 'one\ntwo\nthree\n'
    relayServing(source(body))
    const c = comments({ picking: true })
    const { container } = render(<FileFrame answer={ready({ name: 'a.ts', kind: 'code', language: 'typescript', size: body.length })} name="a.ts" onReopen={() => {}} comments={c} />)
    await screen.findByText(/three/)
    const rows = container.querySelectorAll('[data-line]')
    fireEvent.pointerDown(rows[0])
    fireEvent.pointerUp(rows[1])
    expect(c.onPick).toHaveBeenCalledWith({ kind: 'lines', lines: [1, 2], text: 'one\ntwo' })
  })

  it('draws a numbered pin at a comment\'s lines, says which cannot be found, and a pin press selects it', async () => {
    const body = 'alpha\nbeta\ngamma\n'
    relayServing(source(body))
    const c = comments({
      selected: 'c1',
      pins: [
        { id: 'c1', n: 1, part: { kind: 'lines', lines: [5, 5], text: 'beta' }, fileState: 'changed', words: 'Rename it' },
        { id: 'c2', n: 2, part: { kind: 'lines', lines: [1, 1], text: 'delta' }, fileState: 'changed', words: 'Gone' },
      ],
    })
    render(<FileFrame answer={ready({ name: 'notes.txt', kind: 'text', size: body.length })} name="notes.txt" onReopen={() => {}} comments={c} />)
    const pin = await screen.findByRole('button', { name: 'Comment 1, Rename it' })
    expect(pin.style.top).toBe('40px')
    await waitFor(() => expect(c.onLost).toHaveBeenCalledWith(['c2']))
    expect(screen.getByTestId('comment-outline')).toBeTruthy()
    fireEvent.click(pin)
    expect(c.onPinPress).toHaveBeenCalledWith(['c1'])
  })

  it('lets go of the chosen comment on a press on the file away from its pins, never on a pin, nor while picking', async () => {
    const body = 'alpha\nbeta\ngamma\n'
    relayServing(source(body))
    const onDeselect = vi.fn()
    const pins = [{ id: 'c1', n: 1, part: { kind: 'lines', lines: [2, 2], text: 'beta' } as CommentPart, fileState: 'same' as const, words: 'Rename it' }]
    const { rerender } = render(<FileFrame answer={ready({ name: 'notes.txt', kind: 'text', size: body.length })} name="notes.txt" onReopen={() => {}} comments={comments({ selected: 'c1', pins, onDeselect })} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Comment 1, Rename it' }))
    expect(onDeselect).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText(/gamma/))
    expect(onDeselect).toHaveBeenCalledTimes(1)
    rerender(<FileFrame answer={ready({ name: 'notes.txt', kind: 'text', size: body.length })} name="notes.txt" onReopen={() => {}} comments={comments({ selected: 'c1', pins, onDeselect, picking: true })} />)
    fireEvent.click(screen.getByText(/gamma/))
    expect(onDeselect).toHaveBeenCalledTimes(1)
  })

  it("draws a pin's card under its pin, after it in order, and a press in the card picks nothing", async () => {
    const body = 'alpha\nbeta\ngamma\n'
    relayServing(source(body))
    const c = comments({
      picking: true,
      pins: [
        { id: 'c1', n: 1, part: { kind: 'lines', lines: [2, 2], text: 'beta' }, fileState: 'same', words: 'Rename it' },
        { id: 'c2', n: 2, part: { kind: 'lines', lines: [3, 3], text: 'gamma' }, fileState: 'same', words: 'Other' },
      ],
      card: { ids: ['c2'], node: <button type="button">Reply here</button> },
    })
    render(<FileFrame answer={ready({ name: 'notes.txt', kind: 'text', size: body.length })} name="notes.txt" onReopen={() => {}} comments={c} />)
    const pin = await screen.findByRole('button', { name: 'Comment 2, Other' })
    const card = screen.getByRole('dialog', { name: 'Comment 2, Other' })
    expect(card.style.top).toBe(`${parseInt(pin.style.top, 10) + 30}px`)
    expect(pin.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByTestId('comment-card')).toHaveLength(1)
    const inside = screen.getByRole('button', { name: 'Reply here' })
    fireEvent.pointerDown(inside)
    fireEvent.pointerUp(inside)
    fireEvent.click(inside)
    expect(c.onPick).not.toHaveBeenCalled()
  })

  it('draws nothing of Comments mode without it, and an embedded file never gets it', async () => {
    const body = 'alpha\n'
    relayServing(source(body))
    const { container } = render(<FileFrame answer={ready({ name: 'notes.txt', kind: 'text', size: body.length })} name="notes.txt" onReopen={() => {}} />)
    await screen.findByText('alpha')
    expect(container.querySelector('[data-testid="comment-layer"]')).toBeNull()
  })

  it('picks a key of a JSON tree by its path, quoting its value from the file', async () => {
    const body = '{"orders":[{"total":5}],"name":"Shop"}'
    relayServing(source(body))
    const c = comments({ picking: true })
    const { container } = render(<FileFrame answer={ready({ name: 'a.json', kind: 'json', size: body.length })} name="a.json" onReopen={() => {}} comments={c} />)
    await screen.findByText('"Shop"')
    const name = container.querySelector('[data-json-path="name"]')!
    fireEvent.pointerDown(name)
    fireEvent.pointerUp(name)
    expect(c.onPick).toHaveBeenCalledWith({ kind: 'path', path: 'name', value: 'Shop' })
  })

  it('says which renderers take comments', () => {
    expect(rendererTakesComments('code')).toBe(true)
    expect(rendererTakesComments('markdown')).toBe(true)
    expect(rendererTakesComments('image')).toBe(true)
    expect(rendererTakesComments('json')).toBe(true)
    expect(rendererTakesComments('csv')).toBe(true)
    // A PDF proposes an area of a page from its viewer (core's pdfViewer.ts).
    expect(rendererTakesComments('pdf')).toBe(true)
    // A page proposes its pick from inside, through the platform's script (core's pagePick.ts).
    expect(rendererTakesComments('page')).toBe(true)
    // A diagram proposes a box or an arrow from its drawing, passed on by the viewer (core's diagramViewer.ts).
    expect(rendererTakesComments('diagram')).toBe(true)
    expect(rendererTakesComments(undefined)).toBe(false)
  })
})
