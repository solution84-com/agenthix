import type { RendererComments } from './rendererComments'
import { CommentPin } from './CommentPin'
import { PinCardBox } from './PinCardBox'
import { pinLabel, stackPins, type PlacedPin } from './stackPins'

type Rect = [number, number, number, number]
const PIN = 24
const GAP = 6
/** How far inside an area's corner its pin sits. */
export const AREA_INSET = 4

/**
 * Where a pin goes beside its part: in the gutter to its left, level with its top. A part at the frame's left edge
 * (a framed page has no gutter) has its pin just above its start instead, or, at the frame's top too (or scrolled
 * partly above it), inside its top right corner, level with its top as before: never over the part's first letter.
 */
export function framePinPlace([x, y, w]: Rect): { top: number; left: number } {
  if (x - PIN - GAP >= 2) return { top: y, left: x - PIN - GAP }
  if (y - PIN - GAP >= 2) return { top: y - PIN - GAP, left: Math.max(2, x) }
  return { top: y, left: Math.max(2, x + w - PIN - 2) }
}

/** An area's pin: on the area, inside its top left corner, beside its outline. */
export function areaPinPlace([x, y]: Rect): { top: number; left: number } {
  return { top: y + AREA_INSET, left: x + AREA_INSET }
}

const OUTLINE = 'pointer-events-none absolute rounded-sm outline-2 -outline-offset-1 outline-solid outline-text-primary'

/**
 * The pins over a renderer drawn in its own frame (a page, a PDF; the reference's 03 A, D): hq's own numbered pins,
 * beside where the frame says each part is, an outline on the selected one and the pin's card under its pin. Only the
 * pins and the card take a press; everything else reaches the frame. Pins of parts scrolled out of it are clipped.
 * `keys` names the comment of each index the frame was told. While ＋ Add is picking, what the pointer is on
 * (`pointing`) and the part picked (`picked`, the index the frame was told it under) are outlined as a selected
 * comment's part is: hq's own outline, before Add.
 */
export function FramePinsOverlay({ comments, places, keys, picked = null, pointing = null }: {
  comments: RendererComments
  places: ReadonlyMap<number, Rect | 'lost'>
  keys: readonly string[]
  picked?: number | null
  pointing?: Rect | null
}) {
  const placed: PlacedPin[] = []
  let outline: Rect | null = null
  for (const pin of comments.pins) {
    const at = places.get(keys.indexOf(pin.id))
    if (!at || at === 'lost') continue
    // A part wholly above the frame gets no pin (rather than all piling up at its top); one partly above is clipped.
    if (at[1] + at[3] < 0) continue
    placed.push({ ...pin, ...(pin.part.kind === 'area' ? areaPinPlace(at) : framePinPlace(at)), free: true })
    if (pin.id === comments.selected) outline = at
  }
  const pickedAt = comments.picking && picked !== null ? places.get(picked) : undefined
  const pickedBox = pickedAt && pickedAt !== 'lost' ? pickedAt : null
  const pointingBox = comments.picking ? pointing : null
  const box = (r: Rect) => ({ left: r[0], top: r[1], width: r[2], height: r[3] })
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md" data-testid="frame-pins">
      {outline && <span aria-hidden data-testid="comment-outline" className={OUTLINE} style={box(outline)} />}
      {pickedBox && <span aria-hidden data-testid="comment-picked" className={OUTLINE} style={box(pickedBox)} />}
      {pointingBox && <span aria-hidden data-testid="comment-pointing" className={OUTLINE} style={box(pointingBox)} />}
      {stackPins(placed).map(stack => {
        const card = comments.card && stack.ids.includes(comments.card.ids[0] ?? '') ? comments.card : null
        return (
          <div key={stack.ids.join(' ')}>
            <CommentPin placed stack={stack} selected={stack.ids.includes(comments.selected ?? '')} onPress={() => comments.onPinPress(stack.ids)} />
            {card && (
              <div className="pointer-events-auto">
                <PinCardBox pin={stack} label={pinLabel(stack)}>{card.node}</PinCardBox>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
