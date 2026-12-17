import { expect, type Locator, type Page } from '@playwright/test'
import { signIn, ADMIN } from './auth'
import { REPLY } from './standInModel'

/**
 * Helpers for the specs of a conversation's photos and files and its artefacts: the dock's thread, a new conversation
 * on the stand-in model (as `conversationPhotos.spec.ts` opens one), photos and files added with ＋, and an operation
 * answered by the spec itself, to make a failure on purpose.
 */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

export type PickedFile = { name: string; mimeType: string; buffer: Buffer }

/** The dock's thread: the one region named "Conversation" (an artefact's pinned chat is named otherwise). */
export const dockThread = (page: Page): Locator => page.getByRole('complementary', { name: 'Conversation', exact: true })

/** The conversation's id, from the address the dock keeps it in (`?c=`). */
export const conversationIdOf = (page: Page): string => {
  const id = new URL(page.url()).searchParams.get('c')
  if (!id) throw new Error(`no conversation in the address ${page.url()}`)
  return id
}

/** A name of this run's own, so a file left by an earlier run is never the one found. */
export const runName = (stem: string, ext: string) => `${stem}-${Date.now().toString(36)}.${ext}`

/** Signs in as the e2e administrator and starts a conversation on the stand-in model; answers once it has replied. */
export async function startConversation(page: Page): Promise<Locator> {
  await signIn(page, ADMIN)
  await page.goto('/space')
  await page.waitForLoadState('networkidle')
  const thread = dockThread(page)
  await page.getByRole('navigation', { name: 'You and your conversations' }).getByRole('button', { name: /^New conversation/ }).click()
  const draft = thread.getByTestId('dock-draft')
  const input = draft.getByRole('textbox', { name: 'Ask any agent…' })
  await input.fill('Hello.')
  await expect(draft.getByRole('button', { name: 'Send' })).toBeEnabled()
  await input.press('Enter')
  await expect(page).toHaveURL(/[?&]c=/, { timeout: 15_000 })
  await expect(thread.getByText(REPLY).first()).toBeVisible({ timeout: 30_000 })
  return thread
}

/** ＋ › Photo or file, with these files picked. */
export async function pickFiles(page: Page, thread: Locator, files: PickedFile[]): Promise<void> {
  await thread.getByRole('button', { name: 'Add', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await thread.getByRole('menuitem', { name: /Photo or file/ }).click()
  await (await chooser).setFiles(files)
}

export type SentFiles = { thread: Locator; photo: string; file: string; note: string }

/** A conversation whose second message carries a photo and a text file, sent and shown in the message. */
export async function sendPhotoAndFile(page: Page): Promise<SentFiles> {
  const thread = await startConversation(page)
  const photo = runName('e2e-shot', 'png')
  const file = runName('e2e-notes', 'txt')
  const note = `Notes written by the end-to-end run ${file}.`
  await pickFiles(page, thread, [
    { name: photo, mimeType: 'image/png', buffer: PNG },
    { name: file, mimeType: 'text/plain', buffer: Buffer.from(note, 'utf8') },
  ])
  const tray = thread.getByTestId('shared-tray')
  await expect(tray.getByRole('img', { name: photo })).toBeVisible()
  await expect(tray.getByText(file)).toBeVisible()
  await thread.getByRole('button', { name: 'Send' }).click()
  const sent = thread.getByTestId('shared-in-message').last()
  await expect(sent.getByRole('button', { name: `Open ${file}` })).toBeVisible({ timeout: 20_000 })
  await expect(thread.getByTestId('shared-tray')).toHaveCount(0)
  return { thread, photo, file, note }
}

/** Answers one of hq's operations in the browser (`/operations/<name>`), as HQ would: a result, or a refusal in words. */
export async function answerOperation(page: Page, name: string, answer: { json: unknown } | { status: number; message: string }): Promise<void> {
  await page.route(`**/operations/${name}`, route => route.fulfill('json' in answer
    ? { status: 200, contentType: 'application/json', body: JSON.stringify({ json: answer.json }) }
    : { status: answer.status, contentType: 'application/json', body: JSON.stringify({ message: answer.message }) }))
}
