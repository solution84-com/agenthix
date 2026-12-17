import type { Page } from '@playwright/test'

/**
 * How long to wait for what arrives over hq's socket (another person's change, or one made through the API), or what
 * a page reads again after a reload: on a loaded CI machine that takes longer than expect's default five seconds, and
 * none of it is in the test's hands. Only those assertions wait so long; the default stays for everything else.
 */
export const LIVE = { timeout: 15_000 }

/**
 * Resolves once the page has asked hq's socket for a room (its `event` sent, such as `subscribeToTask`). A change made
 * before the page joined its room never reaches it, so a test that makes one elsewhere waits for this first. Call it
 * before the page loads: it listens on the sockets the page opens from then on.
 */
export function subscribed(page: Page, event: string): Promise<void> {
  return new Promise((resolve) => {
    page.on('websocket', (socket) => {
      socket.on('framesent', (frame) => {
        if (typeof frame.payload === 'string' && frame.payload.includes(`"${event}"`)) resolve()
      })
    })
  })
}
