import { expect, test } from '@playwright/test'
import { signIn } from './fixtures/auth'
import { callTool } from './fixtures/connection'
import { PEOPLE, SAMPLE_PASSWORD, seedSpacesSample, signedIn } from './fixtures/spacesSample.mjs'

/** A person's connection: what it may do is changed on its own page, and what it does names it and them. */
test('what a connection may do is changed on its page and applies to its next call, and its changes carry its name @SC-2670', async ({ page }) => {
  test.slow()
  const { spaces } = await seedSpacesSample()
  const sam = await signedIn(PEOPLE.sam.username)
  const key = `CN${Date.now().toString(36).slice(-4).toUpperCase().replace(/\d/g, d => 'ABCDEFGHIJ'[Number(d)]!)}`
  const project = await sam<{ id: string }>('create-project', { name: `Connected ${key}`, key, spaceId: spaces.finance, accessLevel: 'PRIVATE' })
  const { token, connection } = await sam<{ token: string; connection: { id: string } }>('create-connection', { name: `Claude Code ${key}`, groups: ['read'] })
  const make = () => callTool(token, 'create_task', { projectId: project.id, title: 'Check the invoices' })
  await expect(make()).rejects.toThrow()

  await signIn(page, { username: PEOPLE.sam.username, password: SAMPLE_PASSWORD })
  await page.goto('/settings/connections')
  await page.getByRole('link', { name: `Claude Code ${key}` }).click()
  await expect(page).toHaveURL(new RegExp(`/settings/connections/${connection.id}$`))
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  await page.getByRole('checkbox', { name: /^Change tasks/ }).check()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. It applies from the next call.')).toBeVisible()

  const made = await make() as { taskId: string }
  await callTool(token, 'add_comment', { taskId: made.taskId, content: 'Two are missing a date.' })
  await page.goto(`/tasks/${key}-1`)
  await expect(page.getByText(`Claude Code ${key}, for Sam`).first()).toBeVisible()
})
