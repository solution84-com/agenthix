import { expect, type Page, type TestInfo } from '@playwright/test'
import { signIn, ADMIN } from './auth'

// What the wide-screen shell's specs share (shell.spec.ts, shellDock.spec.ts): the rails, and the sign-in each test
// starts from.

export const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** The right rail: you, Manage, your conversations, Notifications and Runs (polish round 1, G3). */
export const rightRail = (page: Page) => page.getByRole('navigation', { name: 'You and your conversations' })

/** A test that signs in as someone else itself: the administrator's sign-in and Home would be loaded for nothing. */
export const SIGNS_IN_ITSELF = { annotation: { type: 'signs in itself' } }

/** Each test's start, as a `beforeEach`: the e2e admin signed in on Home, unless the test signs in itself. */
export async function signInOnHome({ page }: { page: Page }, info: TestInfo) {
  if (info.annotations.some((a) => a.type === SIGNS_IN_ITSELF.annotation.type)) return
  await signIn(page, ADMIN)
  await page.goto('/')
  await expect(nav(page)).toBeVisible()
}
