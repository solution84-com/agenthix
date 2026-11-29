/**
 * Comments mode on a PDF (comments spec, *the part and re-finding it*, section 1; security rules 11 and 13): the viewer
 * is told whether ＋ Add is picking and each pin's area under its index alone; a pick is taken only from its frame on
 * the files address, only while picking, only as an area of a page, and marked as from the page; hq's pins are drawn
 * over the frame where the viewer says.
 */
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { FileFrame } from '../../../FileFrame'
import { MB, ready } from '../../../__tests__/testKit'
import type { RendererComments } from '../../../comments/rendererComments'
import { pdfParts } from '../pdfComments'

const FILES = 'https://files.example.org'
const pdf = ready({ name: 'q3.pdf', kind: 'pdf', contentType: 'application/pdf', size: 3 * MB })
const comments = (over: Partial<RendererComments> = {}): RendererComments => ({
  pins: [
    { id: 'c1', n: 1, part: { kind: 'area', area: [0.1, 0.1, 0.5, 0.2], page: 2 }, fileState: 'same', words: 'Bigger title' },
    { id: 'c2', n: 2, part: { kind: 'text', page: 1, text: 'thirty days' }, fileState: 'same', words: 'Say 14' },
  ],
  selected: 'c1', picking: false, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(), ...over,
})
const frameOf = () => document.querySelector('iframe')!
const post = (data: unknown, o: { origin?: string; source?: unknown } = {}) => act(() => {
  window.dispatchEvent(new MessageEvent('message', { data, origin: o.origin ?? FILES, source: (o.source === undefined ? frameOf().contentWindow : o.source) as Window }))
})
const pick = { source: 'pdf-viewer', version: 1, pick: { kind: 'area', area: [0.1, 0.2, 0.3, 0.4], page: 3, says: 'Ship it' } }

describe('Comments mode on a PDF @SC-2254', () => {
  it('tells the viewer only each area and its page under its index, and whether it is picking', () => {
    expect(pdfParts(comments())).toEqual({ parts: [{ key: 0, page: 2, area: [0.1, 0.1, 0.5, 0.2] }], keys: ['c1'], reveal: 0, unplaced: ['c2'] })
    render(<FileFrame answer={pdf} name="q3.pdf" onReopen={() => {}} comments={comments({ picking: true })} />)
    const told = vi.spyOn(frameOf().contentWindow!, 'postMessage')
    fireEvent.load(frameOf())
    expect(told).toHaveBeenCalledWith({ source: 'pdf-viewer-host', version: 1, picking: true }, FILES)
    expect(told).toHaveBeenCalledWith({ source: 'pdf-viewer-host', version: 1, pins: [{ key: 0, page: 2, area: [0.1, 0.1, 0.5, 0.2] }], reveal: 0 }, FILES)
    expect(JSON.stringify(told.mock.calls)).not.toMatch(/c1|Bigger title|Say 14/)
  })

  it('takes a pick only from its own frame on the files address, while picking, as an area of a page marked from the page', () => {
    const c = comments({ picking: true })
    render(<FileFrame answer={pdf} name="q3.pdf" onReopen={() => {}} comments={c} />)
    post(pick, { source: window })
    post(pick, { origin: 'https://evil.example' })
    post({ ...pick, pick: { kind: 'text', page: 1, text: 'x' } })
    expect(c.onPick).not.toHaveBeenCalled()
    post(pick)
    expect(c.onPick).toHaveBeenCalledWith({ kind: 'area', area: [0.1, 0.2, 0.3, 0.4], page: 3 }, 'page')
  })

  it('ignores a pick while ＋ Add is not picking', () => {
    const c = comments()
    render(<FileFrame answer={pdf} name="q3.pdf" onReopen={() => {}} comments={c} />)
    post(pick)
    expect(c.onPick).not.toHaveBeenCalled()
  })

  it("draws hq's pin where the viewer says its area is, and presses it", () => {
    const c = comments()
    render(<FileFrame answer={pdf} name="q3.pdf" onReopen={() => {}} comments={c} />)
    post({ source: 'pdf-viewer', version: 1, places: [{ key: 0, rect: [140, 130, 160, 40] }] })
    const pin = screen.getByRole('button', { name: 'Comment 1, Bigger title' })
    // On the area, inside its corner.
    expect([pin.style.top, pin.style.left]).toEqual(['134px', '144px'])
    fireEvent.click(pin)
    expect(c.onPinPress).toHaveBeenCalledWith(['c1'])
    // The text part has no place to find yet: no pin, and it says so (Unpinned), never a pin silently missing.
    expect(screen.queryByRole('button', { name: /Comment 2/ })).toBeNull()
    expect(c.onLost).toHaveBeenLastCalledWith(['c2'])
  })
})

describe("a PDF's part it has no place for", () => {
  it('reads Unpinned: said at once, with no answer from the viewer needed', () => {
    const c = comments()
    render(<FileFrame answer={pdf} name="q3.pdf" onReopen={() => {}} comments={c} />)
    expect(c.onLost).toHaveBeenLastCalledWith(['c2'])
  })
})
