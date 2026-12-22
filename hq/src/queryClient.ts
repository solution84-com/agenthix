import { getSessionId } from 'wasp/client/api'
import { configureQueryClient, queryClientInitialized } from 'wasp/client/operations'
import { backgroundRetryDelay } from '@agenthix/ui/attention'
import { siteReadRetry } from './shared/siteRead'
import { SIGNED_IN, keepSignedInPerson } from './shared/signedInPerson'
import { initTheme } from './shared/theme'

type KeyedQuery = { queryKey: readonly unknown[] }

/**
 * Whether a query may read again on its own (on a page opening, the window's focus, a reconnect). The signed-in
 * person is read once, and again only when they sign in or out or an action that changes people ends: nothing on a
 * screen waits for it. That later read may fail without replacing the page (`keepSignedInPerson`).
 */
export const readsOnItsOwn = (query: KeyedQuery): boolean => query.queryKey[0] !== SIGNED_IN

// React Query pauses fetches when navigator.onLine is false.
// Chrome can incorrectly report offline for localhost origins due to WebSocket
// timing. Setting networkMode: 'always' ensures queries always fire regardless
// of online status — requests fail naturally if the server is unreachable.
// Every read retries quietly by the one policy (ui/DESIGN-SYSTEM.md, *Messages*), except a site that did not answer:
// HQ already waited for it, so it is said at once. A query with a rule of its own keeps it.
export function setupClient(): void {
  initTheme()
  void queryClientInitialized.then(client => keepSignedInPerson(client, () => getSessionId() !== null))
  configureQueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        retry: siteReadRetry,
        retryDelay: attempt => backgroundRetryDelay(attempt),
        refetchOnMount: readsOnItsOwn,
        refetchOnWindowFocus: readsOnItsOwn,
        refetchOnReconnect: readsOnItsOwn,
      },
      mutations: {
        networkMode: 'always',
      },
    },
  })
}
