import { FOCUS_RING } from '../../primitives/controlStyles'
import { pinLabel, type PinStack } from './stackPins'

/**
 * A comment's numbered pin beside its part (the reference's 03 A and 05 C): ink on the page's surface, its number in
 * it, and for comments at one spot a count at its corner. Pressing it selects its row in the panel.
 */
export function CommentPin({ stack, selected, onPress, placed = false }: {
  stack: PinStack
  selected: boolean
  onPress: () => void
  /** Drawn at the stack's own left too (over a framed page), not in the gutter. */
  placed?: boolean
}) {
  const label = pinLabel(stack)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={selected}
      data-testid="comment-pin"
      onPointerDown={e => e.stopPropagation()}
      onPointerUp={e => e.stopPropagation()}
      onClick={onPress}
      style={placed ? { top: stack.top, left: stack.left } : { top: stack.top }}
      className={`absolute ${placed ? 'pointer-events-auto' : 'left-0.5'} z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface-1 bg-text-primary text-micro font-medium text-surface-1 shadow-pop max-lg:h-8 max-lg:w-8 ${selected ? 'ring-2 ring-text-primary ring-offset-1 ring-offset-surface-1' : ''} ${FOCUS_RING}`}
    >
      {stack.n}
      {stack.count > 1 && (
        <span aria-hidden className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full border border-surface-1 bg-surface-1 px-1 text-micro font-medium leading-none text-text-primary ring-1 ring-text-primary">
          {stack.count}
        </span>
      )}
    </button>
  )
}
