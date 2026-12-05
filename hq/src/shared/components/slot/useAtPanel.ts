import { useEffect, useState } from 'react'

/** Focus the keyboard put there, not a click's. */
function keyboardFocus(el: Element | null): boolean {
  if (!el) return false
  try { return el.matches(':focus-visible') } catch { return true /* a browser that can't say: focus holds */ }
}

/**
 * Whether the person is at the panel that holds the element given to the returned ref: the pointer over it, or keyboard focus within it. A list
 * panel keeps its order only then (places.md L13), so nothing moves under the pointer or the keyboard, and takes the
 * latest order once they leave. Focus a click left on a row is not the keyboard's (`:focus-visible` says which): the
 * pointer leaving lets go, or a mouse user who opened a row would hold the order until they clicked elsewhere.
 */
export function useAtPanel(): [boolean, (el: HTMLElement | null) => void] {
  const [at, setAt] = useState(false)
  const [inside, setInside] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const panel = inside?.closest<HTMLElement>('[data-testid="place-menu"]')
    if (!panel) return
    let pointer = false
    try { pointer = panel.matches(':hover') } catch { /* a browser that can't say: the pointer is taken as away */ }
    const focus = () => panel.contains(document.activeElement) && keyboardFocus(document.activeElement)
    const update = () => setAt(pointer || focus())
    const enter = () => { pointer = true; update() }
    const leave = () => { pointer = false; update() }
    // Focus moving within the panel is settled by the focusin that follows; to the page, it lets go.
    const blur = (e: FocusEvent) => { if (!panel.contains(e.relatedTarget as Node | null)) setAt(pointer) }
    update()
    panel.addEventListener('pointerenter', enter)
    panel.addEventListener('pointerleave', leave)
    panel.addEventListener('focusin', update)
    panel.addEventListener('focusout', blur)
    return () => {
      panel.removeEventListener('pointerenter', enter)
      panel.removeEventListener('pointerleave', leave)
      panel.removeEventListener('focusin', update)
      panel.removeEventListener('focusout', blur)
    }
  }, [inside])
  return [at, setInside]
}
