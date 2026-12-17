import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, callOperation, sessionToken } from './fixtures/auth'
import { closeRecords, seedConversation } from './fixtures/conversationRecords'
import { REPLY } from './fixtures/standInModel'

// The header every conversation shares, Members and Adding someone (the unit's collaboration members spec): the
// administrator starts a conversation, opens ⋯ › Members, sees themselves as its admin, and adds the e2e operator, who
// then shows in the header's second line. An add that does not reach hq opens the dialog that says so, and nothing is
// added. Needs a site that answers for the administrator's own space, as conversationPhotos.spec.ts does.

async function startConversation(page: Page) {
  await signIn(page, ADMIN)
  await page.goto('/space')
  await page.waitForLoadState('networkidle')
  const thread = page.getByRole('complementary', { name: 'Conversation' })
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

async function openMembers(thread: ReturnType<Page['getByRole']>) {
  await thread.getByRole('button', { name: 'Conversation menu' }).click()
  await thread.getByRole('menuitem', { name: 'Members' }).click()
  const panel = thread.getByTestId('members-panel')
  await expect(panel).toBeVisible()
  return panel
}

async function pickOperator(page: Page, panel: ReturnType<Page['getByTestId']>) {
  await panel.getByRole('button', { name: 'Add people' }).click()
  const pick = page.getByRole('dialog').filter({ has: page.getByTestId('add-person-pick') })
  await pick.getByLabel('Find someone').fill('operator')
  await pick.getByRole('list', { name: 'People' }).getByRole('button').first().click()
  return page.getByRole('dialog').filter({ has: page.getByTestId('add-person-confirm') })
}

test.afterAll(closeRecords)

/** A conversation of the administrator's that the operator was added to through hq's own operation. */
async function withOperator(page: Page) {
  await signIn(page, ADMIN)
  const seeded = await seedConversation(`Members ${Date.now()}`)
  const token = await sessionToken(page)
  const found = await callOperation(page, 'get-org-people-to-choose', token, { search: 'operator' })
  const { json } = await found.json() as { json: { people: { id: string; name: string }[] } }
  const operator = json.people.find(p => /operator/i.test(p.name))!
  const added = await callOperation(page, 'add-conversation-member', token, { conversationId: seeded.id, personId: operator.id })
  expect(added.ok(), await added.text()).toBe(true)
  await page.goto(`/chat?c=${seeded.id}`)
  const thread = page.getByRole('complementary', { name: 'Conversation' })
  await expect(thread.getByText(seeded.text)).toBeVisible()
  return { thread, operator }
}

test.describe('the header, Members and adding someone @SC-2275', () => {
  test('the starter is its admin, adds a person, and the header names them', async ({ page }) => {
    test.setTimeout(90_000)
    const thread = await startConversation(page)
    await expect(thread.getByTestId('conversation-header-line')).toHaveText(/^Your space · /)
    const panel = await openMembers(thread)
    await expect(panel.getByRole('list', { name: 'People' }).getByTestId('member-row').first()).toContainText('Admin')

    const confirm = await pickOperator(page, panel)
    await confirm.getByRole('button', { name: /^Add / }).click()
    await expect(confirm).toBeHidden()
    await expect(panel.getByRole('list', { name: 'People' }).getByTestId('member-row')).toHaveCount(2)
    await panel.getByRole('button', { name: 'Back to the conversation' }).click()
    await expect(thread.getByTestId('conversation-header-line')).toContainText('operator')
    // hq's membership line, named on screen from its ids.
    await expect(thread.getByTestId('membership-line').last()).toContainText(/^You added /)
  })

  test('the admin turns on Agents answer only when mentioned; a change that does not reach hq says so', async ({ page }) => {
    test.setTimeout(90_000)
    const thread = await startConversation(page)
    const panel = await openMembers(thread)
    const sw = panel.getByRole('switch', { name: 'Agents answer only when mentioned' })
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await page.route('**/operations/set-agents-answer-only-when-mentioned', route => route.abort())
    await sw.click()
    await expect(page.getByText('The setting was not changed')).toBeVisible()
    await page.unroute('**/operations/set-agents-answer-only-when-mentioned')
  })

  test('a conversation of people only starts from With: the agent removed, a person added', async ({ page }) => {
    test.setTimeout(90_000)
    await signIn(page, ADMIN)
    await page.goto('/space')
    await page.waitForLoadState('networkidle')
    const thread = page.getByRole('complementary', { name: 'Conversation' })
    await page.getByRole('navigation', { name: 'You and your conversations' }).getByRole('button', { name: /^New conversation/ }).click()
    const draft = thread.getByTestId('dock-draft')
    await draft.getByRole('button', { name: /^Remove / }).first().click()
    await expect(draft.getByTestId('draft-where')).toHaveCount(0)
    await draft.getByTestId('draft-with').getByRole('button', { name: 'Add' }).click()
    const picker = draft.getByTestId('draft-with-picker')
    await picker.getByLabel('Search agents and people').fill('operator')
    await picker.getByRole('button', { name: /Person/ }).first().click()
    await expect(draft.getByTestId('draft-readers')).toContainText(/^Only you and /)
    const input = draft.getByRole('textbox', { name: /^Message / })
    await input.fill('Lunch on Friday?')
    await input.press('Enter')
    await expect(page).toHaveURL(/[?&]c=/, { timeout: 15_000 })
    await expect(thread.getByTestId('conversation-header-line')).toContainText('operator')
  })

  test('an add that does not reach hq says so, and adds nobody', async ({ page }) => {
    test.setTimeout(90_000)
    const thread = await startConversation(page)
    const panel = await openMembers(thread)
    await page.route('**/operations/add-conversation-member', route => route.abort())
    const confirm = await pickOperator(page, panel)
    await confirm.getByRole('button', { name: /^Add / }).click()
    await expect(page.getByText(/was not added$/)).toBeVisible()
    await page.unroute('**/operations/add-conversation-member')
    await page.keyboard.press('Escape')
    await expect(panel.getByRole('list', { name: 'People' }).getByTestId('member-row')).toHaveCount(1)
  })

  test('an admin makes a member admin, then removes them', async ({ page }) => {
    const { thread, operator } = await withOperator(page)
    const panel = await openMembers(thread)
    const row = panel.getByRole('list', { name: 'People' }).getByTestId('member-row').filter({ hasText: operator.name })
    await row.getByRole('button', { name: `${operator.name}: actions` }).click()
    await row.getByRole('menuitem', { name: 'Make admin' }).click()
    await expect(row).toContainText('Admin')
    await row.getByRole('button', { name: `${operator.name}: actions` }).click()
    await row.getByRole('menuitem', { name: 'Remove from the conversation' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(panel.getByRole('list', { name: 'People' }).getByTestId('member-row')).toHaveCount(1)
  })

  test('Make admin that does not reach hq says so, changes nothing, and Try again makes them admin', async ({ page }) => {
    const { thread, operator } = await withOperator(page)
    const panel = await openMembers(thread)
    const row = panel.getByRole('list', { name: 'People' }).getByTestId('member-row').filter({ hasText: operator.name })
    await page.route('**/operations/set-conversation-member-role', route => route.abort())
    await row.getByRole('button', { name: `${operator.name}: actions` }).click()
    await row.getByRole('menuitem', { name: 'Make admin' }).click()
    await expect(page.getByText(`${operator.name} was not made admin`)).toBeVisible()
    await page.unroute('**/operations/set-conversation-member-role')
    await expect(row).not.toContainText('Admin')
    await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).click()
    await expect(row).toContainText('Admin')
  })

  test('Remove that does not reach hq keeps its confirmation open, and Try again removes them', async ({ page }) => {
    const { thread, operator } = await withOperator(page)
    const panel = await openMembers(thread)
    const people = panel.getByRole('list', { name: 'People' }).getByTestId('member-row')
    const row = people.filter({ hasText: operator.name })
    await page.route('**/operations/remove-conversation-member', route => route.abort())
    await row.getByRole('button', { name: `${operator.name}: actions` }).click()
    await row.getByRole('menuitem', { name: 'Remove from the conversation' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText(`${operator.name} was not removed`)).toBeVisible()
    await page.unroute('**/operations/remove-conversation-member')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(people).toHaveCount(1)
  })
})
