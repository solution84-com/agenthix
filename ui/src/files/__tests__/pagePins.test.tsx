/**
 * Pins over a page drawn in its frame (comments spec *Screens*; core's `pagePins.ts`): the frame is told each pin's part
 * under its index alone, never a comment's id or words; where the page says each is drawn is taken only from the
 * wrapper's window on the files address; hq's own pins, outline and card are drawn over the frame there, and a part the
 * page cannot find reads Unpinned.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { RendererComments } from '../comments/rendererComments'
import { PageFrame } from '../renderers/page/pageRenderer'
import { pageParts } from '../renderers/page/PagePins'
import { facts } from './testKit'

const FILES = 'https://files.example.org'
const props = (comments?: RendererComments) => ({
  facts: facts({ name: 'index.html', kind: 'page' }), bytes: { read: vi.fn() } as never, link: `${FILES}/t/a.b.c/index.html`,
  mode: 'full' as never, report: vi.fn(), fact: vi.fn(), ...(comments ? { comments } : {}),
})
const comments = (over: Partial<RendererComments> = {}): RendererComments => ({
  pins: [
    { id: 'c1', n: 1, part: { kind: 'element', element: 'html > body:nth-of-type(1) > h2:nth-of-type(1)', text: 'Order summary', near: [10, 40] }, fileState: 'same', words: 'Make it bigger' },
    { id: 'c2', n: 2, part: { kind: 'area', area: [0.5, 0.5, 0.2, 0.1] }, fileState: 'changed', words: 'This corner' },
    { id: 'c3', n: 3, part: { kind: 'element', element: 'html > p', text: 'Gone' }, fileState: 'changed', words: 'Was here' },
  ],
  selected: 'c1', picking: false, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(), ...over,
})
const places = (frame: HTMLIFrameElement, list: unknown[], source: unknown = frame.contentWindow, origin = FILES) => act(() => {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'agenthix:comment-places', places: list }, source: source as Window, origin }))
})

afterEach(() => vi.restoreAllMocks())

describe("a page's pins @SC-2255", () => {
  it('lets go of the chosen comment when the page takes the focus (a press in it), never while picking', async () => {
    const onDeselect = vi.fn()
    const { container, rerender } = render(<PageFrame {...props(comments({ onDeselect }))} />)
    const frame = container.querySelector('iframe')!
    const pressInPage = async () => {
      frame.focus()
      await act(async () => { window.dispatchEvent(new Event('blur')); await new Promise(r => setTimeout(r, 0)) })
    }
    await pressInPage()
    expect(onDeselect).toHaveBeenCalledTimes(1)
    ;(document.activeElement as HTMLElement | null)?.blur()
    rerender(<PageFrame {...props(comments({ onDeselect, picking: true }))} />)
    await pressInPage()
    expect(onDeselect).toHaveBeenCalledTimes(1)
  })

  it('tells the frame only each part under its index, and which to scroll to', () => {
    const { parts, keys, reveal } = pageParts(comments({ selected: 'c2' }))
    expect(keys).toEqual(['c1', 'c2', 'c3'])
    expect(reveal).toBe(1)
    expect(JSON.stringify(parts)).not.toMatch(/c1|Make it bigger|This corner|Was here/)
    const { container } = render(<PageFrame {...props(comments())} />)
    const frame = container.querySelector('iframe')!
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')
    fireEvent.load(frame)
    const told = post.mock.calls.find(([m]) => (m as { type: string }).type === 'agenthix:comment-pins')!
    expect(told[1]).toBe(FILES)
    expect(JSON.stringify(told[0])).not.toMatch(/"c\d"|Make it bigger|This corner|Was here|"n":/)
  })

  it('draws hq\'s pins where the page says, outlines the selected one, and says which cannot be found', () => {
    const c = comments()
    const { container } = render(<PageFrame {...props(c)} />)
    const frame = container.querySelector('iframe')!
    places(frame, [{ key: 0, rect: [100, 40, 300, 30] }, { key: 1, rect: [400, 500, 120, 60] }, { key: 2, lost: true }])
    const pin = screen.getByRole('button', { name: 'Comment 1, Make it bigger' })
    expect(pin.style.top).toBe('40px')
    expect(pin.style.left).toBe('70px')
    // An area's pin sits on the area, inside its corner.
    expect(screen.getByRole('button', { name: 'Comment 2, This corner' }).style.left).toBe('404px')
    expect(screen.getByRole('button', { name: 'Comment 2, This corner' }).style.top).toBe('504px')
    expect(screen.queryByRole('button', { name: /Comment 3/ })).toBeNull()
    expect(screen.getByTestId('comment-outline').style.width).toBe('300px')
    expect(c.onLost).toHaveBeenLastCalledWith(['c3'])
    const calls = vi.mocked(c.onLost).mock.calls.length
    // The same answer again says nothing new.
    places(frame, [{ key: 0, rect: [100, 41, 300, 30] }, { key: 1, rect: [400, 500, 120, 60] }, { key: 2, lost: true }])
    expect(c.onLost).toHaveBeenCalledTimes(calls)
    fireEvent.click(pin)
    expect(c.onPinPress).toHaveBeenCalledWith(['c1'])
  })

  it('takes places only from its own frame on the files address, and only in their own shape', () => {
    const { container } = render(<PageFrame {...props(comments())} />)
    const frame = container.querySelector('iframe')!
    places(frame, [{ key: 0, rect: [100, 40, 300, 30] }], window)
    places(frame, [{ key: 0, rect: [100, 40, 300, 30] }], frame.contentWindow, 'https://evil.example')
    places(frame, [{ key: 0, rect: [100, 40, -1, 30] }])
    expect(screen.queryByRole('button', { name: /Comment 1/ })).toBeNull()
  })

  it('draws no pin for a part wholly scrolled above the frame, and keeps one partly above where it is', () => {
    const { container } = render(<PageFrame {...props(comments())} />)
    places(container.querySelector('iframe')!, [{ key: 0, rect: [100, -80, 300, 30] }, { key: 1, rect: [400, -20, 120, 60] }])
    expect(screen.queryByRole('button', { name: /Comment 1/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Comment 2, This corner' }).style.top).toBe('-16px')
  })

  it("draws the pin's card under its pin, over the page", () => {
    const { container } = render(<PageFrame {...props(comments({ card: { ids: ['c1'], node: <p>the thread</p> } }))} />)
    places(container.querySelector('iframe')!, [{ key: 0, rect: [100, 40, 300, 30] }])
    const card = screen.getByRole('dialog', { name: 'Comment 1, Make it bigger' })
    expect(card.textContent).toBe('the thread')
    expect(card.style.top).toBe('70px')
  })

  it('draws no pins out of Comments mode', () => {
    const { container } = render(<PageFrame {...props()} />)
    expect(container.querySelector('[data-testid="frame-pins"]')).toBeNull()
  })
})

const element = (text: string) => ({ kind: 'element' as const, element: 'html > body:nth-of-type(1) > h1:nth-of-type(1)', text })
const lineOfSource = { kind: 'lines' as const, lines: [3, 3] as [number, number], text: '<h1>One-page <span class="accent">checkout.</span></h1>' }

describe("a page's part it has no place for", () => {
  it('reads Unpinned at once, with no answer from the page needed, and is not sent to the page', () => {
    const c = comments({ pins: [{ id: 'moved', n: 1, part: lineOfSource, fileState: 'same', words: 'Shorter' }] })
    const { parts, keys } = pageParts(c)
    expect(parts).toEqual([])
    expect(keys).toEqual([])
    render(<PageFrame {...props(c)} />)
    expect(c.onLost).toHaveBeenLastCalledWith(['moved'])
    expect(screen.queryByRole('button', { name: /Comment 1/ })).toBeNull()
  })
})

describe('picking on a page', () => {
  const pointing = (frame: HTMLIFrameElement, rect: unknown, source: unknown = frame.contentWindow, origin = FILES) => act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'agenthix:comment-pointing', rect }, source: source as Window, origin }))
  })

  it("outlines what the pointer is on with hq's own outline, only while picking and only from its own frame", () => {
    const { container, rerender } = render(<PageFrame {...props(comments({ picking: true, selected: null }))} />)
    const frame = container.querySelector('iframe')!
    pointing(frame, [20, 30, 200, 40], window)
    pointing(frame, [20, 30, 200, 40], frame.contentWindow, 'https://evil.example')
    pointing(frame, [20, 30, -5, 40])
    expect(screen.queryByTestId('comment-pointing')).toBeNull()
    pointing(frame, [20, 30, 200, 40])
    const outline = screen.getByTestId('comment-pointing')
    expect([outline.style.left, outline.style.top, outline.style.width, outline.style.height]).toEqual(['20px', '30px', '200px', '40px'])
    // The same outline a selected comment's part has.
    expect(outline.className).toContain('outline-solid')
    pointing(frame, null)
    expect(screen.queryByTestId('comment-pointing')).toBeNull()
    // A move on hq's own page is outside the frame: the outline goes, whatever the page says.
    pointing(frame, [20, 30, 200, 40])
    act(() => { window.dispatchEvent(new MouseEvent('pointermove')) })
    expect(screen.queryByTestId('comment-pointing')).toBeNull()
    pointing(frame, [20, 30, 200, 40])
    rerender(<PageFrame {...props(comments({ picking: false, selected: null }))} />)
    expect(screen.queryByTestId('comment-pointing')).toBeNull()
    pointing(frame, [20, 30, 200, 40])
    expect(screen.queryByTestId('comment-pointing')).toBeNull()
  })

  it('tells the page the picked part under a key of its own, outlines it where the page has it, and never reports it lost', () => {
    const c = comments({ picking: true, picked: element('Faster checkout, one page.'), selected: null })
    const { parts, keys, picked } = pageParts(c)
    expect(picked).toBe(3)
    expect(keys[3]).toBe('')
    expect(parts[3]).toEqual({ key: 3, ...element('Faster checkout, one page.') })
    const { container } = render(<PageFrame {...props(c)} />)
    const frame = container.querySelector('iframe')!
    places(frame, [{ key: 0, rect: [100, 40, 300, 30] }, { key: 1, rect: [400, 500, 120, 60] }, { key: 2, lost: true }, { key: 3, rect: [50, 10, 500, 60] }])
    expect(screen.getByTestId('comment-picked').style.width).toBe('500px')
    places(frame, [{ key: 0, rect: [100, 40, 300, 30] }, { key: 1, rect: [400, 500, 120, 60] }, { key: 2, lost: true }, { key: 3, lost: true }])
    expect(screen.queryByTestId('comment-picked')).toBeNull()
    expect(c.onLost).toHaveBeenLastCalledWith(['c3'])
  })

  it('tells nothing picked once ＋ Add is not picking', () => {
    expect(pageParts(comments({ picking: false, picked: element('x') })).picked).toBeNull()
  })
})

describe('where a pin goes beside its part', () => {
  it('in the gutter to its left; at the left edge, above its start, or in its top right corner at the top too, never over its first letter', async () => {
    const { framePinPlace } = await import('../comments/FramePins')
    expect(framePinPlace([100, 40, 300, 30])).toEqual({ top: 40, left: 70 })
    expect(framePinPlace([0, 120, 600, 40])).toEqual({ top: 90, left: 2 })
    expect(framePinPlace([8, 0, 600, 40])).toEqual({ top: 0, left: 582 })
    expect(framePinPlace([0, -200, 600, 900])).toEqual({ top: -200, left: 574 })
  })
})

describe('pins side by side', () => {
  it('stay apart when each is drawn at its own place, and stack in a gutter', async () => {
    const { stackPins } = await import('../comments/stackPins')
    const pin = (id: string, left: number, free?: boolean) => ({ id, n: Number(id), part: { kind: 'area' as const, area: [0, 0, 0.1, 0.1] as [number, number, number, number] }, fileState: 'same' as const, words: id, top: 10, left, ...(free && { free }) })
    expect(stackPins([pin('1', 10, true), pin('2', 300, true)])).toHaveLength(2)
    expect(stackPins([pin('1', 10, true), pin('2', 14, true)])).toHaveLength(1)
    expect(stackPins([pin('1', 10), pin('2', 300)])).toHaveLength(1)
  })
})

