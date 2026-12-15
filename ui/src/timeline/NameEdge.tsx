import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { NAME_DEFAULT_PX, NAME_MIN_PX } from './layout'

const STEP_PX = 24

/**
 * The edge of the name column, over the chart: dragged, or moved with the arrow keys, it makes the names wider or
 * narrower; pressed twice it goes back to how it started. `save` comes with the end of a drag and with each key.
 */
export function NameEdge({ width, max, onWidth }: { width: number; max: number; onWidth: (width: number, save: boolean) => void }) {
  const from = useRef<{ x: number; width: number } | null>(null)
  const set = (next: number, save: boolean) => onWidth(Math.round(Math.max(NAME_MIN_PX, Math.min(max, next))), save)
  const at = (e: PointerEvent) => from.current!.width + e.clientX - from.current!.x
  const end = (e: PointerEvent) => {
    if (!from.current) return
    const next = at(e)
    from.current = null
    set(next, true)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const next = e.key === 'ArrowRight' ? width + STEP_PX : e.key === 'ArrowLeft' ? width - STEP_PX : e.key === 'Home' ? NAME_MIN_PX : e.key === 'End' ? max : null
    if (next === null) return
    e.preventDefault()
    set(next, true)
  }
  return (
    <div
      role="separator" aria-orientation="vertical" aria-label="Width of the names" aria-valuenow={width} aria-valuemin={NAME_MIN_PX} aria-valuemax={max}
      tabIndex={0} title="Drag to resize; double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // Keeps the page's text from being selected under the drag.
        e.preventDefault()
        from.current = { x: e.clientX, width }
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => { if (from.current) set(at(e), false) }}
      onPointerUp={end} onPointerCancel={end}
      onDoubleClick={() => set(NAME_DEFAULT_PX, true)} onKeyDown={onKeyDown}
      className="absolute inset-y-0 z-[3] -ml-1 w-2 cursor-col-resize touch-none transition-colors hover:bg-border-strong focus-visible:bg-border-strong focus-visible:outline-none"
      style={{ left: width }}
    />
  )
}
