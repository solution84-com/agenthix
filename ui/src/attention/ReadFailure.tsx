import { createContext, useContext, type ReactNode } from 'react'
import { failureWords } from './failureWords'
import { useFailureServer } from './failureServer'
import { Nudge } from './Nudge'
import { isFinal } from './retry'

/**
 * True while the frame line says HQ is not answering: one cause, said once, so each screen's own "could not be read"
 * nudges are held back. The frame provides it; a screen never does.
 */
export const ReadNudgesHeld = createContext(false)

/**
 * A read that did not come back, with nothing on screen yet: render it in place of the content that could not be
 * shown, instead of the empty state or "Loading…" (never beside it). It goes by itself when the read next works and
 * the caller stops rendering it.
 *
 * - `error`: the read's failure, as it was thrown. `failureWords` says it for the server the app's root named, so only
 *   a read that got no answer says "HQ did not answer.", with Try again; a final answer (not found, not allowed; see
 *   `isFinal`) is said in its own words instead, without Try again, since asking again cannot change it.
 * - `because`: the cause in the caller's words, for a read that goes elsewhere, with Try again.
 * - `final`: a final answer in the caller's words, as "There is no such page here."
 *
 * One of the three is required: there is no default cause, so none is ever claimed that is not known.
 */
export function ReadFailure(props: { what: string; retry: () => void; error: unknown } | { what: string; retry: () => void; because: string } | { what: string; final: string }): ReactNode {
  const held = useContext(ReadNudgesHeld)
  const server = useFailureServer() ?? 'HQ'
  if ('final' in props) return <Nudge place="content" title={props.final} />
  if ('error' in props && isFinal(props.error)) return <Nudge place="content" title={failureWords(props.error, server)} />
  if (held) return null
  const because = 'error' in props ? failureWords(props.error, server) : props.because
  return <Nudge place="content" title={`${props.what} could not be read`} action={{ label: 'Try again', onClick: props.retry }}>{because}</Nudge>
}
