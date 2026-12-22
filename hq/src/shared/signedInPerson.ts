import type { queryClientInitialized } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import { siteReadRetry } from './siteRead'

/** Wasp's query of the signed-in person (`useAuth`), as its key is registered. */
export const SIGNED_IN = 'auth/me'

type Client = Awaited<typeof queryClientInitialized>

/**
 * Keeps the signed-in person when reading them again fails, so the page they are on stays. Wasp reads them again after
 * every action that declares `User`, failed ones included, and its page wrapper replaces the whole app with an error
 * box while that read has failed, even with the person already known.
 *
 * - The person is known and the browser still holds their session: a failure that is not HQ's final answer (no answer,
 *   HQ's own error) is put aside before any screen draws it, and they stay as last read.
 * - The browser holds no session (they signed out, or HQ said the session has ended, on which Wasp drops it): nobody is
 *   signed in, whatever the read came to, so the wrapper sends them to the sign-in page.
 * - The person is known: a read of them that fails is not retried by the page. Wasp holds back a press's failure until
 *   the reads after it have ended, and nothing on the screen waits for this one.
 * - Anything else stays the failure it is: the first read, or a final answer to a session the browser still holds.
 *
 * Returns how to stop.
 */
export function keepSignedInPerson(client: Client, holdsSession: () => boolean): () => void {
  client.setQueryDefaults([SIGNED_IN], { retry: (count, error) => !client.getQueryData([SIGNED_IN]) && siteReadRetry(count, error) })
  // The cache tells its listeners inside the same batch that will redraw the screens, so none draws the failure.
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'error' || event.query.queryKey[0] !== SIGNED_IN) return
    const { query } = event
    if (!holdsSession()) query.setState({ data: null, error: null, status: 'success', dataUpdatedAt: Date.now() })
    else if (query.state.data && !isFinal(query.state.error)) query.setState({ error: null, status: 'success' })
  })
}
