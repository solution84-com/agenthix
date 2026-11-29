import { expect, type Locator, type Page } from '@playwright/test'
import { signIn, ADMIN } from './auth'
import { runName } from './conversationFiles'
import { seedConversation } from './conversationRecords'
import { placeFileAddress, writePlaceFile, type PlaceFile } from './placeFiles'

/**
 * Helpers for the comments specs (the unit's comments spec, section 6 and *Screens*): a place's file opened in the
 * full-screen view from a conversation, Comments mode's panel, and ＋ Add with a part picked and words written.
 */
export const panel = (page: Page): Locator => page.getByTestId('comments-panel')
export const layer = (page: Page): Locator => page.getByTestId('comment-layer')
export const pins = (page: Page): Locator => page.getByTestId('comment-pin')
export const rows = (page: Page): Locator => panel(page).getByTestId('comment-row')
/** The bar's *Comments · n*, in a file's or an artefact's view. */
export const commentsButton = (page: Page): Locator => page.getByRole('button', { name: /^Comments · \d+$/ })

export const PRICING = (extra = '') => [
  ...(extra ? [extra, ''] : []),
  '# Pricing', '',
  'The starter plan costs ten a month.', '',
  'The team plan costs forty a month.', '',
].join('\n')

/**
 * Signs in, writes a file of this run's own name into the administrator's own space, and opens it in the full-screen
 * view from `conversationId` (a new conversation of theirs, made present, when none is given).
 */
export async function openPlaceFile(page: Page, stem: string, ext: string, content: string, conversationId?: string): Promise<PlaceFile> {
  const id = conversationId ?? (await seedConversation(`E2E comments ${Date.now().toString(36)}`)).id
  const file = await writePlaceFile(runName(stem, ext), content)
  if (!conversationId) await signIn(page, ADMIN)
  await page.goto(placeFileAddress(file, id))
  await expect(page.getByTestId('file-view')).toBeVisible({ timeout: 20_000 })
  return file
}

/** Comments mode opened from the bar, its list read. */
export async function openComments(page: Page): Promise<Locator> {
  const button = commentsButton(page)
  await expect(button).toBeVisible({ timeout: 20_000 })
  if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click()
  await expect(panel(page)).toBeVisible()
  await expect(panel(page).getByRole('tab', { name: /^Open · / })).toBeVisible({ timeout: 20_000 })
  return panel(page)
}

/** ＋ Add, then `pick` presses the part, then the words and Add: the new comment's row is listed. */
export async function addComment(page: Page, pick: () => Promise<void>, words: string): Promise<void> {
  const before = await rows(page).count()
  await panel(page).getByRole('button', { name: 'Add a comment' }).click()
  const form = panel(page).getByTestId('add-comment-form')
  await expect(form).toBeVisible()
  await pick()
  await expect(form.getByTestId('picked-quote')).toBeVisible()
  await form.getByRole('textbox', { name: 'What should change' }).fill(words)
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(form).toHaveCount(0, { timeout: 20_000 })
  await expect(rows(page)).toHaveCount(before + 1)
}

/** A row's button that opens its thread, by its number. */
export const rowOpener = (page: Page, n: number): Locator =>
  panel(page).getByRole('button', { name: new RegExp(`^Comment ${n}, .*: open its thread$`) })
