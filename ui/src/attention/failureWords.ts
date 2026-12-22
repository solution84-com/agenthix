import { statusOf } from './retry'

/**
 * The words for a failure (DESIGN-SYSTEM.md, *Messages*: words say what is true), for a press and for a read alike:
 *
 * - no answer at all (the network, a timeout), or a gateway's 502, 503 or 504 with no words of the server's own →
 *   "<server> did not answer.";
 * - the server's own error (5xx) with no words of its own → "Something went wrong in <server>.";
 * - a refusal (4xx) with no words of its own → the caller's `fallback`, else what its status means;
 * - any answer the server wrote words for (a final answer, or a 5xx it explains) → those words.
 *
 * Never the request's address or a status line. `server` is who was asked: "HQ" in hq.
 */

const GATEWAY = new Set([502, 503, 504])

const STATUS_LINE = /^Request failed with status code/i

/** The words the server wrote: its JSON answer's `message` (Wasp puts the answer in `data`). */
function serverWords(error: { data?: unknown }): string | null {
  const data = error.data
  if (data && typeof data === 'object' && typeof (data as { message?: unknown }).message === 'string') {
    return (data as { message: string }).message.trim() || null
  }
  return null
}

/** A request that got no answer: the browser's fetch (`TypeError`), or a client library's network error or timeout. */
function unanswered(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'NetworkError' || error.name === 'TimeoutError' || error.name === 'AbortError'
    || (error.name === 'TypeError' && /fetch|network|load failed/i.test(error.message))
}

/** A fault in the page itself, or an answer that could not be read: its message is for a developer. */
const isFault = (error: Error) => ['TypeError', 'SyntaxError', 'ReferenceError', 'RangeError'].includes(error.name)

const sentence = (server: string) => server.charAt(0).toUpperCase() + server.slice(1)

/** What a refusal without words of the server's own means. */
function refusedWords(status: number, server: string): string {
  if (status === 401) return 'You are signed out. Sign in again.'
  if (status === 403) return 'You do not have access to this.'
  if (status === 404) return 'This could not be found.'
  return `${sentence(server)} refused this.`
}

export function failureWords(error: unknown, server: string, fallback?: string): string {
  const wrong = `Something went wrong in ${server}.`
  const status = statusOf(error)
  if (status === undefined) {
    if (unanswered(error)) return `${sentence(server)} did not answer.`
    if (error instanceof Error && error.message && !isFault(error)) return error.message
    if (typeof error === 'string' && error) return error
    return fallback ?? wrong
  }
  const own = serverWords(error as { data?: unknown })
  if (own) return own
  if (status >= 500) return GATEWAY.has(status) ? `${sentence(server)} did not answer.` : wrong
  // A refusal without words of the server's own (a front door's 413, say): its message, never a status line.
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && message && !STATUS_LINE.test(message) ? message : fallback ?? refusedWords(status, server)
}
