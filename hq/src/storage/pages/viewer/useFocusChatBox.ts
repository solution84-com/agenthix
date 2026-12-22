import { useCallback, useEffect, useRef } from 'react'

const BOX = '[data-testid="pinned-chat"] textarea:not([disabled])'

/**
 * Puts the keyboard in the pinned chat's message box, as soon as it is drawn: a chat just opened reads its conversation
 * first. A press or a key meanwhile is the person going on to something else, and ends the wait.
 */
export function useFocusChatBox(): () => void {
  const stopWaiting = useRef<(() => void) | null>(null)
  useEffect(() => () => stopWaiting.current?.(), [])
  return useCallback(() => {
    stopWaiting.current?.()
    const focus = () => {
      const box = document.querySelector<HTMLTextAreaElement>(BOX)
      box?.focus()
      return !!box
    }
    if (focus()) return
    const stop = () => {
      drawn.disconnect()
      document.removeEventListener('pointerdown', stop, true)
      document.removeEventListener('keydown', stop, true)
      stopWaiting.current = null
    }
    const drawn = new MutationObserver(() => { if (focus()) stop() })
    drawn.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('pointerdown', stop, true)
    document.addEventListener('keydown', stop, true)
    stopWaiting.current = stop
  }, [])
}
