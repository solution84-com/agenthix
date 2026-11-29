/**
 * What the viewer and its drawing frame say to each other: both are the relay's own, shipped together, so these carry
 * no version. The drawing says it is waiting, then that it drew or failed, and proposes a pick (core's pick message);
 * the viewer hands it the text and the theme once, and whether ＋ Add is picking (core's picking message).
 */
export const DRAW_STATE = 'agenthix:diagram-draw-state'
export const DRAW_SOURCE = 'agenthix:diagram-draw-source'

export type DrawState = { type: typeof DRAW_STATE; state: 'waiting' | 'drawn' | 'failed'; reason?: 'unreadable' | 'too-large' }
export type DrawSource = { type: typeof DRAW_SOURCE; text: string; theme: 'light' | 'dark' }

export function readDrawState(data: unknown): DrawState | null {
  const m = data as Partial<DrawState> | null
  if (!m || typeof m !== 'object' || m.type !== DRAW_STATE) return null
  if (m.state === 'waiting' || m.state === 'drawn') return { type: DRAW_STATE, state: m.state }
  if (m.state === 'failed') return { type: DRAW_STATE, state: 'failed', reason: m.reason === 'too-large' ? 'too-large' : 'unreadable' }
  return null
}

export function readDrawSource(data: unknown): DrawSource | null {
  const m = data as Partial<DrawSource> | null
  if (!m || typeof m !== 'object' || m.type !== DRAW_SOURCE || typeof m.text !== 'string') return null
  return { type: DRAW_SOURCE, text: m.text, theme: m.theme === 'dark' ? 'dark' : 'light' }
}
