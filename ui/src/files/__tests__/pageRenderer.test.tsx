/**
 * A page artefact's frame (adr-0202; artefacts spec security rules 7 and 8): sandboxed with scripts alone, and a link
 * opens only through the viewer: straight away for hq and the allow-list with a click, otherwise after the full
 * address is shown and Open is pressed. A real browser's test that a page's fetch, form post, WebRTC, pop-up and
 * self-navigation reach nothing is the lead's, in the end-to-end suite.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ARTEFACT_PAGE_CHANGE_MESSAGE, ARTEFACT_PAGE_LINK_MESSAGE } from '@agenthix/core'
import { PageFrame, pageSource } from '../renderers/page/pageRenderer'
import { DiagramView, diagramViewerSource } from '../renderers/diagram/diagramRenderer'
import { facts } from './testKit'

const LINK = 'https://files.example.org/t/a.b.c/index.html'
const props = (over: Record<string, unknown> = {}) => ({
  facts: facts({ name: 'index.html', kind: 'page' }), bytes: { read: vi.fn() } as never, link: LINK, mode: 'full' as never,
  report: vi.fn(), fact: vi.fn(), ...over,
})

function activation(isActive: boolean) {
  Object.defineProperty(navigator, 'userActivation', { value: { isActive }, configurable: true })
}

function postFromFrame(frame: HTMLIFrameElement, href: string) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: ARTEFACT_PAGE_LINK_MESSAGE, href }, source: frame.contentWindow, origin: 'https://files.example.org' }))
  })
}

afterEach(() => vi.restoreAllMocks())

describe('the page frame @SC-2245', () => {
  it("frames the platform's wrapper at the folder ticket's address, the entry in the fragment, never the page itself", () => {
    const { container } = render(<PageFrame {...props()} />)
    const frame = container.querySelector('iframe')!
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin')
    expect(frame.getAttribute('src')).toBe('https://files.example.org/t/a.b.c#entry=index.html')
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it("never loads a page on hq's own origin, or one that is not a ticket", () => {
    expect(pageSource(LINK, 'https://hq.example.org')?.href).toBe('https://files.example.org/t/a.b.c#entry=index.html')
    expect(pageSource('https://files.example.org/t/a.b.c/pages/two%20words.html', 'https://hq.example.org')?.hash).toBe('#entry=pages%2Ftwo%20words.html')
    expect(pageSource('https://files.example.org/t/a.b.c', 'https://hq.example.org')).toBeNull()
    expect(pageSource('https://hq.example.org/t/a.b.c/index.html', 'https://hq.example.org')).toBeNull()
    expect(pageSource('javascript:alert(1)', 'https://hq.example.org')).toBeNull()
    const report = vi.fn()
    const { container } = render(<PageFrame {...props({ link: 'https://files.example.org/other', report })} />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(report).toHaveBeenCalledWith({ state: 'failed', reason: 'unavailable' })
  })

  it('opens an allow-listed link a person clicked in a new tab at once', () => {
    const openTab = vi.fn()
    activation(true)
    const { container } = render(<PageFrame {...props({ openTab })} />)
    postFromFrame(container.querySelector('iframe')!, 'https://github.com/org/repo/pull/7')
    expect(openTab).toHaveBeenCalledWith('https://github.com/org/repo/pull/7')
  })

  it('shows the full address of anywhere else first, and opens it only on Open', () => {
    const openTab = vi.fn()
    activation(true)
    const { container } = render(<PageFrame {...props({ openTab })} />)
    postFromFrame(container.querySelector('iframe')!, 'https://elsewhere.example/?q=1')
    expect(openTab).not.toHaveBeenCalled()
    expect(screen.getByText('https://elsewhere.example/?q=1')).toBeTruthy()
    fireEvent.click(screen.getByText('Open'))
    expect(openTab).toHaveBeenCalledWith('https://elsewhere.example/?q=1')
  })

  it('asks first even for an allow-listed address when no click came with it, and ignores other windows', () => {
    const openTab = vi.fn()
    activation(false)
    const { container } = render(<PageFrame {...props({ openTab })} />)
    postFromFrame(container.querySelector('iframe')!, 'https://github.com/')
    expect(openTab).not.toHaveBeenCalled()
    expect(screen.getByText('https://github.com/')).toBeTruthy()
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: { type: ARTEFACT_PAGE_LINK_MESSAGE, href: 'https://x.example/' }, source: window, origin: 'https://files.example.org' })) })
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: { type: ARTEFACT_PAGE_LINK_MESSAGE, href: 'https://y.example/' }, source: container.querySelector('iframe')!.contentWindow, origin: 'https://evil.example' })) })
    expect(screen.queryByText('https://y.example/')).toBeNull()
    expect(screen.queryByText('https://x.example/')).toBeNull()
  })
})

describe('the diagram view', () => {
  const DIAGRAM = 'https://files.example.org/t/a.b.c'
  const files = 'https://files.example.org'
  const diagramProps = (over: Record<string, unknown> = {}) => props({ facts: facts({ name: 'flow.mmd', kind: 'diagram' }), link: DIAGRAM, ...over })
  const comments = (picking: boolean) => ({ pins: [], selected: null, picking, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn() })
  const post = (data: unknown, source: unknown, origin = files) => act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source: source as Window, origin }))
  })

  it('has a Diagram · Source switch, starting on Diagram, drawn by the viewer on the files address', () => {
    const { container } = render(<DiagramView {...diagramProps()} />)
    expect(screen.getByText('Diagram')).toBeTruthy()
    expect(screen.getByText('Source')).toBeTruthy()
    const frame = container.querySelector('iframe')!
    expect(frame.getAttribute('src')).toBe(`${files}/viewer/diagram#link=%2Ft%2Fa.b.c&theme=light`)
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin')
    expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('frames a file inside a folder ticket, and never hq\'s own origin, another path or a query', () => {
    expect(diagramViewerSource(`${DIAGRAM}/plans/flow.mmd`, 'dark', 'https://hq.example.org')?.src)
      .toBe(`${files}/viewer/diagram#link=%2Ft%2Fa.b.c%2Fplans%2Fflow.mmd&theme=dark`)
    for (const bad of ['https://hq.example.org/t/a.b.c', `${DIAGRAM}?x=1`, `${files}/other`, `${DIAGRAM}/../x`, 'javascript:alert(1)']) {
      expect(diagramViewerSource(bad, 'light', 'https://hq.example.org'), bad).toBeNull()
    }
  })

  it('takes the viewer\'s report only from its frame on the files address', () => {
    const report = vi.fn()
    const { container } = render(<DiagramView {...diagramProps({ report })} />)
    const frame = container.querySelector('iframe')!
    const ready = { source: 'diagram-viewer', version: 1, report: { state: 'ready' } }
    post(ready, window)
    post(ready, frame.contentWindow, 'https://evil.example')
    post({ ...ready, version: 2 }, frame.contentWindow)
    expect(report).not.toHaveBeenCalled()
    post(ready, frame.contentWindow)
    expect(report).toHaveBeenCalledWith({ state: 'ready' })
  })

  it('says in its own place that a diagram past the limit is too large, and keeps Source a press away', () => {
    const report = vi.fn()
    const { container } = render(<DiagramView {...diagramProps({ report, facts: facts({ name: 'flow.mmd', kind: 'diagram', size: 200 * 1024 }) })} />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByText(/too large to draw here/)).toBeTruthy()
    expect(report).toHaveBeenCalledWith({ state: 'ready' })
    expect(report).not.toHaveBeenCalledWith(expect.objectContaining({ state: 'failed' }))
    expect(screen.getByText('Source')).toBeTruthy()
  })

  it('says a diagram the viewer could not draw cannot be drawn, without failing the view; a relay not answering is the frame\'s', () => {
    const report = vi.fn()
    const { container } = render(<DiagramView {...diagramProps({ report })} />)
    post({ source: 'diagram-viewer', version: 1, report: { state: 'failed', reason: 'unreadable' } }, container.querySelector('iframe')!.contentWindow)
    expect(screen.getByText(/can't be drawn here/)).toBeTruthy()
    expect(report).toHaveBeenLastCalledWith({ state: 'ready' })
    const other = vi.fn()
    const second = render(<DiagramView {...diagramProps({ report: other })} />)
    post({ source: 'diagram-viewer', version: 1, report: { state: 'failed', reason: 'unavailable' } }, second.container.querySelector('iframe')!.contentWindow)
    expect(other).toHaveBeenLastCalledWith({ state: 'failed', reason: 'unavailable' })
  })

  it('takes a box picked in the drawing only while picking, from its frame, as a node part from the page', () => {
    const pick = { type: 'agenthix:comment-pick', part: { kind: 'node', node: 'Coupon', words: 'Send', state: 'resolved' } }
    const off = comments(false)
    const { container, rerender } = render(<DiagramView {...diagramProps({ comments: off })} />)
    const frame = container.querySelector('iframe')!
    post(pick, frame.contentWindow)
    expect(off.onPick).not.toHaveBeenCalled()
    const on = comments(true)
    const told = vi.spyOn(frame.contentWindow!, 'postMessage')
    rerender(<DiagramView {...diagramProps({ comments: on })} />)
    expect(told).toHaveBeenLastCalledWith({ type: 'agenthix:comment-picking', picking: true }, files)
    post(pick, window)
    post({ type: 'agenthix:comment-pick', part: { kind: 'element', element: 'p', text: 'x' } }, frame.contentWindow)
    expect(on.onPick).not.toHaveBeenCalled()
    post(pick, frame.contentWindow)
    expect(on.onPick).toHaveBeenCalledWith({ kind: 'node', node: 'Coupon' }, 'page')
  })
})

describe('a part picked inside a page (comments spec section 7; security rules 11 and 13)', () => {
  const pick = { type: 'agenthix:comment-pick', part: { kind: 'element', element: 'main > h2', text: 'Order summary', says: 'Add it', state: 'resolved' } }
  const comments = (picking: boolean) => ({
    pins: [], selected: null, picking, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(),
  })

  it('takes a pick only from its own frame on the files address, with only the part\'s fields, marked as from the page', () => {
    const c = comments(true)
    const { container } = render(<PageFrame {...props({ comments: c })} />)
    const frame = container.querySelector('iframe')!
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: pick, source: window, origin: 'https://files.example.org' })) })
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: pick, source: frame.contentWindow, origin: 'https://evil.example' })) })
    expect(c.onPick).not.toHaveBeenCalled()
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: pick, source: frame.contentWindow, origin: 'https://files.example.org' })) })
    expect(c.onPick).toHaveBeenCalledWith({ kind: 'element', element: 'main > h2', text: 'Order summary' }, 'page')
  })

  it('ignores a pick while ＋ Add is not picking', () => {
    const c = comments(false)
    const { container } = render(<PageFrame {...props({ comments: c })} />)
    const frame = container.querySelector('iframe')!
    act(() => { window.dispatchEvent(new MessageEvent('message', { data: pick, source: frame.contentWindow, origin: 'https://files.example.org' })) })
    expect(c.onPick).not.toHaveBeenCalled()
  })

  it('tells its frame whether it is picking, again when the frame loads, and that it stopped when Comments mode closes', () => {
    const { container, rerender } = render(<PageFrame {...props({ comments: comments(false) })} />)
    const frame = container.querySelector('iframe')!
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')
    const picking = () => post.mock.calls.filter(([m]) => (m as { type: string }).type === 'agenthix:comment-picking')
    rerender(<PageFrame {...props({ comments: comments(true) })} />)
    expect(picking().at(-1)).toEqual([{ type: 'agenthix:comment-picking', picking: true }, 'https://files.example.org'])
    fireEvent.load(frame)
    expect(picking()).toHaveLength(2)
    rerender(<PageFrame {...props()} />)
    expect(picking().at(-1)).toEqual([{ type: 'agenthix:comment-picking', picking: false }, 'https://files.example.org'])
    expect(post).toHaveBeenLastCalledWith({ type: 'agenthix:comment-pins', parts: [], reveal: null }, 'https://files.example.org')
    post.mockClear()
    // Out of Comments mode, it is told nothing more.
    fireEvent.load(frame)
    expect(post).not.toHaveBeenCalled()
  })
})

describe('a page open while its data changes', () => {
  const NEXT = 'https://files.example.org/t/d.e.f/index.html'
  const SENT = { type: ARTEFACT_PAGE_CHANGE_MESSAGE, at: '/t/d.e.f', paths: ['data.json'] }
  const opened = () => {
    const view = render(<PageFrame {...props()} />)
    const frame = view.container.querySelector('iframe')!
    const post = vi.spyOn(frame.contentWindow!, 'postMessage')
    const said = () => post.mock.calls.filter(c => (c[0] as { type?: string }).type === ARTEFACT_PAGE_CHANGE_MESSAGE)
    return { ...view, frame, said }
  }

  it('keeps the frame where it is and hands it what changed, once', () => {
    const { frame, rerender, said } = opened()
    fireEvent.load(frame)
    rerender(<PageFrame {...props({ link: NEXT, changed: ['data.json'] })} />)
    rerender(<PageFrame {...props({ link: NEXT, changed: ['data.json'] })} />)
    expect(frame.getAttribute('src')).toBe('https://files.example.org/t/a.b.c#entry=index.html')
    expect(said()).toEqual([[SENT, 'https://files.example.org']])
  })
  it('goes to the new address when more than data changed, or before the page has loaded', () => {
    const { frame, rerender, said } = opened()
    rerender(<PageFrame {...props({ link: NEXT, changed: ['data.json'] })} />)
    expect(frame.getAttribute('src')).toBe('https://files.example.org/t/d.e.f#entry=index.html')
    fireEvent.load(frame)
    rerender(<PageFrame {...props()} />)
    expect(frame.getAttribute('src')).toBe('https://files.example.org/t/a.b.c#entry=index.html')
    expect(said()).toEqual([])
  })
})
