/**
 * Comments mode on a picture: the box being dragged is drawn while dragging, as the area it
 * would pick; an area's pin sits on the area, inside its corner, not in the gutter outside the picture; and two areas
 * side by side keep a pin each.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { COMMENT_PARTS_BY_KIND, FILE_KINDS } from '@agenthix/core'
import { FileFrame } from '../FileFrame'
import { withMarkdown } from '../registry'
import type { RendererComments } from '../comments/rendererComments'
import { ready } from './testKit'

const comments = (over: Partial<RendererComments> = {}): RendererComments => ({
  pins: [], selected: null, picking: false, picked: null, onPick: vi.fn(), onPinPress: vi.fn(), onLost: vi.fn(), ...over,
})
const open = (c: RendererComments) => (
  <FileFrame answer={ready({ name: 'robots.png', kind: 'image', contentType: 'image/png', size: 2048 })} name="robots.png" onReopen={() => {}} comments={c} />
)

describe('an area on a picture @SC-2254', () => {
  let rect: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    // jsdom lays nothing out: the layer starts at 0, the picture at (32, 0) and 400 × 200, a mark at its own fractions.
    rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const box = (left: number, top: number, width: number, height: number) =>
        ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
      if (this.tagName === 'IMG') return box(32, 0, 400, 200)
      const area = this.getAttribute('data-area')
      if (area) {
        const [l, t, w, h] = area.split(',').map(Number)
        return box(32 + l * 400, t * 200, w * 400, h * 200)
      }
      return box(0, 0, 432, 200)
    })
  })
  afterEach(() => rect.mockRestore())

  it('is drawn while it is dragged, as the area it would pick, and picked on release', () => {
    const c = comments({ picking: true })
    render(open(c))
    const img = screen.getByRole('img', { name: 'robots.png' })
    fireEvent.pointerDown(img, { clientX: 72, clientY: 20 })
    expect(screen.queryByTestId('comment-dragging')).toBeNull()
    fireEvent.pointerMove(img, { clientX: 192, clientY: 120 })
    const box = screen.getByTestId('comment-dragging')
    expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(['72px', '20px', '120px', '100px'])
    fireEvent.pointerUp(img, { clientX: 192, clientY: 120 })
    expect(screen.queryByTestId('comment-dragging')).toBeNull()
    expect(c.onPick).toHaveBeenCalledWith({ kind: 'area', area: [0.1, 0.1, 0.3, 0.5] })
  })

  it('stops drawing a drag the browser cancels, and picks nothing', () => {
    const c = comments({ picking: true })
    render(open(c))
    const img = screen.getByRole('img', { name: 'robots.png' })
    fireEvent.pointerDown(img, { clientX: 72, clientY: 20 })
    fireEvent.pointerMove(img, { clientX: 192, clientY: 120 })
    fireEvent.pointerCancel(img)
    expect(screen.queryByTestId('comment-dragging')).toBeNull()
    fireEvent.pointerUp(img, { clientX: 192, clientY: 120 })
    expect(c.onPick).not.toHaveBeenCalled()
  })

  it("has its pin on the area, inside its corner, and two areas side by side keep a pin each", () => {
    render(open(comments({
      pins: [
        { id: 'a', n: 1, part: { kind: 'area', area: [0.5, 0, 0.25, 0.5] }, fileState: 'same', words: 'The halo' },
        { id: 'b', n: 2, part: { kind: 'area', area: [0, 0, 0.25, 0.5] }, fileState: 'same', words: 'The bow tie' },
      ],
    })))
    const halo = screen.getByRole('button', { name: 'Comment 1, The halo' })
    expect([halo.style.left, halo.style.top]).toEqual(['236px', '4px'])
    const tie = screen.getByRole('button', { name: 'Comment 2, The bow tie' })
    expect([tie.style.left, tie.style.top]).toEqual(['36px', '4px'])
  })
})

describe("the parts each kind of file takes (hq's move check reads core's table)", () => {
  it("is each renderer's own list", () => {
    for (const kind of FILE_KINDS) {
      expect([...(withMarkdown(() => null).find(kind)?.comments?.parts ?? [])].sort(), kind).toEqual([...COMMENT_PARTS_BY_KIND[kind]].sort())
    }
  })
})
