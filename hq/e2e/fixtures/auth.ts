import { expect, type Page } from '@playwright/test'
import { SERVER_URL } from './urls'

/**
 * Shared browser-auth helpers for specs that need a signed-in user.
 *
 * The accounts come from `seed-e2e-users.mjs`; see e2e/README.md for setup.
 * Wasp keeps the session id in localStorage and sends it as a Bearer token —
 * it does not use cookies — so signing a second user in requires clearing the
 * first one's token, and operation calls carry it explicitly.
 */

export { SERVER_URL }

export const MEMBER = { username: 'e2e-operator', password: 'E2eOperator!2026' }
export const ADMIN = { username: 'e2e-admin', password: 'E2eAdmin!2026' }

/** An address at hq's web origin that the browser is answered with an empty page for (signIn). */
const BLANK = '/e2e-sign-in-blank'

/**
 * Signs `user` in through hq's API and puts the session where the web app reads it, leaving the page on an empty
 * document at hq's origin: the caller opens the page it tests. Loading the app's sign-in page to fill its form cost
 * two full page loads, several seconds each in CI; signing in through the form is login.spec.ts's own test.
 */
export async function signIn(page: Page, user: { username: string; password: string }): Promise<void> {
  const login = await page.request.post(`${SERVER_URL}/auth/username/login`, { data: user, failOnStatusCode: false })
  if (!login.ok()) throw new Error(`signing ${user.username} in answered ${login.status()}: ${await login.text()}`)
  const { sessionId } = (await login.json()) as { sessionId: string }
  await page.route(`**${BLANK}`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>e2e</title>' }))
  try {
    await page.goto(BLANK)
    // Everything the last person left goes too, as signing out does; otherwise a second person signed in in the same
    // context would keep the first one's remembered state.
    await page.evaluate((id) => {
      localStorage.clear()
      localStorage.setItem('wasp:sessionId', JSON.stringify(id))
    }, sessionId)
  } finally {
    await page.unroute(`**${BLANK}`)
  }
  await expect.poll(() => page.evaluate(() => localStorage.getItem('wasp:sessionId'))).not.toBeNull()
}

export async function sessionToken(page: Page): Promise<string> {
  const raw = await page.evaluate(() => localStorage.getItem('wasp:sessionId'))
  return JSON.parse(raw!)
}

/** Call a Wasp operation directly. Args are superjson-wrapped: the body is `{ json: args }`. */
export function callOperation(page: Page, name: string, token: string, args: unknown) {
  return page.request.post(`${SERVER_URL}/operations/${name}`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    data: { json: args },
    failOnStatusCode: false,
  })
}
