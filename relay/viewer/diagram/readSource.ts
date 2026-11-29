/**
 * The diagram's text, read once from the ticket on this origin, with no credentials, and never more than the limit:
 * the first bytes past it are asked for too, so a longer file is known as such without reading it whole.
 */
import { DIAGRAM_PREVIEW_LIMIT } from '@agenthix/core/diagram-viewer'
import type { RendererFailure } from '@agenthix/core'

export type SourceRead = { ok: true; text: string } | { ok: false; reason: RendererFailure }

export async function readSource(url: string, fetchIt: typeof fetch = (input, init) => fetch(input, init)): Promise<SourceRead> {
  let response: Response
  try {
    response = await fetchIt(url, {
      headers: { Range: `bytes=0-${DIAGRAM_PREVIEW_LIMIT}` }, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    })
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
  if (response.status === 416) return { ok: true, text: '' }
  if (response.status !== 200 && response.status !== 206) return { ok: false, reason: response.status === 409 ? 'changed' : 'unavailable' }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > DIAGRAM_PREVIEW_LIMIT) return { ok: false, reason: 'too-large' }
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } catch {
    return { ok: false, reason: 'unreadable' }
  }
}
