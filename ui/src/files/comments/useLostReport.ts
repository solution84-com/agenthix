import { useEffect, useRef } from 'react'
import type { RendererComments } from './rendererComments'

/**
 * Says which comments have no pin because their part cannot be found (they read *Unpinned*), once each time the
 * set changes, for a renderer drawn in its own frame: the parts it cannot even ask its frame about included, so a part
 * of a kind the renderer does not point at never goes silently without a pin.
 */
export function useLostReport(comments: RendererComments | undefined, lost: readonly string[]) {
  const onLost = useRef(comments?.onLost)
  onLost.current = comments?.onLost
  const said = useRef<string | null>(null)
  const key = lost.join('\n')
  const inComments = !!comments
  useEffect(() => {
    if (!inComments || key === said.current) return
    said.current = key
    onLost.current?.(key ? key.split('\n') : [])
  }, [inComments, key])
}
