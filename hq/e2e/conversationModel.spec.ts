import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { closeRecords, seedConversation } from './fixtures/conversationRecords'

/**
 * The model picker in a conversation (collaboration, *Which model answers*): anywhere but a task's conversation the
 * pick is the viewer's own, and its first entry is *Automatic*. Picking a model of the organisation's (the stand-in
 * the run adds) shows it on the button; a change that does not reach hq is a line in the thread, and the pick stays.
 * Seeds its own conversation; no turn is run.
 */
test.afterAll(closeRecords)

async function open(page: Page) {
  await signIn(page, ADMIN)
  const c = await seedConversation(`Model ${Date.now()}`)
  await page.goto(`/chat?c=${c.id}`)
  const thread = page.getByRole('complementary', { name: 'Conversation' })
  await expect(thread.getByText(c.text)).toBeVisible()
  const button = thread.getByRole('button', { name: 'Model', exact: true })
  await expect(button).toContainText('Automatic')
  await button.click()
  const list = page.getByRole('listbox', { name: 'Models' })
  await expect(list.getByRole('option', { selected: true })).toContainText('Automatic')
  const other = list.getByRole('option', { selected: false }).first()
  return { thread, button, other }
}

test('Automatic first; picking a model shows it on the button @SC-2291', async ({ page }) => {
  const { button, other } = await open(page)
  const changed = page.waitForResponse(r => r.url().includes('/operations/set-conversation-model'))
  await other.click()
  expect((await changed).ok()).toBe(true)
  await expect(button).not.toContainText('Automatic')
})

test('a change that does not reach hq says so in the thread, and the pick stays Automatic', async ({ page }) => {
  await page.route('**/operations/set-conversation-model', route => route.abort())
  const { thread, button, other } = await open(page)
  await other.click()
  await expect(thread.getByText('The model was not changed')).toBeVisible()
  await expect(button).toContainText('Automatic')
})
