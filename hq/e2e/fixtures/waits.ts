import type { Page } from '@playwright/test'

/**
 * How long to wait for what arrives over hq's socket (another person's change, or one made through the API), or what
 * a page reads again after a reload: on a loaded CI machine that takes longer than expect's default five seconds, and
 * none of it is in the test's hands. Only those assertions wait so long; the default stays for everything else.
 */
export const LIVE = { timeout: 15_000 }

/**
 * Resolves once the page has asked hq's socket for a room (its `event` sent, such as `subscribeToTask`); fails, saying
 * so, if it has not within LIVE's time. A change made before the page joined its room never reaches it, so a test that
 * makes one elsewhere waits for this first. hq joins the room a moment after the ask (it checks the person may), so this
 * narrows that window rather than closing it. Call it before the page loads: it listens on the sockets the page opens
 * from then on (hq's client speaks WebSocket only, so every ask is a frame).
 */
export function subscribed(page: Page, event: string): Promise<void> {
  const asked = new Promise<void>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error(`the page did not send ${event} within ${LIVE.timeout} ms`)), LIVE.timeout)
    page.on('websocket', (socket) => {
      socket.on('framesent', (frame) => {
        if (typeof frame.payload === 'string' && frame.payload.includes(`"${event}"`)) {
          clearTimeout(late)
          resolve()
        }
      })
    })
  })
  // Awaited later, after the page loads: not an unhandled rejection meanwhile if the test has already failed.
  asked.catch(() => {})
  return asked
}
