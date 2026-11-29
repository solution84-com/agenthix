import { test, expect } from '@playwright/test'
import { signIn, ADMIN, callOperation, sessionToken } from './fixtures/auth'
import { skipUnlessSeeded } from './fixtures/seeded'
import { closeRecords, projectByKey } from './fixtures/conversationRecords'
import { seedWorkedIn } from './fixtures/findingRecords'

/**
 * Finding a conversation by where it worked, starting one, and the way-in card (collaboration, *Screens*: the
 * Conversations tab, the chat's right nav, New conversation, An agent not in the project). Records are written straight
 * into hq (fixtures/findingRecords.ts): no model is called. Each main path, and one refusal made on purpose.
 */
const PROJECT_KEY = process.env.E2E_KNOWLEDGE_PROJECT_KEY

test.describe.configure({ mode: 'default' })
skipUnlessSeeded(test, { E2E_KNOWLEDGE_PROJECT_KEY: PROJECT_KEY }, 'needs a project the administrator is in: run seed-e2e-knowledge.mjs and set E2E_KNOWLEDGE_PROJECT_KEY')
test.afterAll(closeRecords)

test.beforeEach(async ({ page }) => { await signIn(page, ADMIN) })

test("the project's Conversations tab lists a conversation homed elsewhere that worked there", async ({ page }) => {
  const seeded = await seedWorkedIn(PROJECT_KEY!)
  await page.goto(`/projects/${PROJECT_KEY}?tool=conversations`)
  const tab = page.getByTestId('project-conversations')
  await expect(tab.getByText('Only your own conversations. Other people’s aren’t listed here.')).toBeVisible()
  const row = tab.getByTestId('project-conversation-row').filter({ hasText: seeded.title })
  // The row names where it is homed, who is in it, and where it worked: "Your space · Kernel · worked in …".
  await expect(row).toContainText(new RegExp(`Your space · .+ · worked in ${seeded.projectName}`))
  await tab.getByRole('tab', { name: 'My agent conversations' }).click()
  await expect(tab.getByText('No agent conversations yet')).toBeVisible()
  await tab.getByRole('tab', { name: 'My conversations' }).click()
  await row.click()
  await expect(page).toHaveURL(new RegExp(`c=${seeded.conversationId}`))
})

test("a pinned project's list in the chat's right nav; access lost empties it at once", async ({ page }) => {
  const seeded = await seedWorkedIn(PROJECT_KEY!)
  // Pinned through hq's own operation (pinning again leaves it as it is).
  const pinned = await callOperation(page, 'pin-item', await sessionToken(page), { kind: 'PROJECT', itemId: (await projectByKey(PROJECT_KEY!)).id })
  expect(pinned.ok(), await pinned.text()).toBe(true)
  await page.goto(`/projects/${PROJECT_KEY}`)
  const tile = page.locator(`[data-testid="dock-place-tile"][aria-label^="${seeded.projectName}"]`)
  await tile.click()
  const list = page.getByTestId('dock-place-conversations')
  await expect(list.getByRole('button', { name: new RegExp(seeded.title) })).toBeVisible()
  // Refused on purpose, as for someone who lost access to the project: the rows go, and the reason is said in place.
  await page.route('**/operations/get-project-conversations', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Project not found' }) }))
  await tile.click()
  await tile.click()
  await expect(list.getByRole('button', { name: new RegExp(seeded.title) })).toHaveCount(0)
})

test('New conversation: With filled in, Where once an agent is in it, its list of places', async ({ page }) => {
  await page.goto(`/projects/${PROJECT_KEY}`)
  await page.getByTestId('dock-bar').getByRole('button', { name: 'New conversation' }).click()
  const draft = page.getByTestId('dock-new-conversation')
  await expect(draft.getByTestId('draft-with')).toBeVisible()
  await expect(draft.getByTestId('draft-where')).toBeVisible()
  await expect(draft.getByTestId('draft-from')).toContainText('work goes there unless you say otherwise.')
  await draft.getByTestId('draft-where').click()
  await draft.getByRole('option', { name: /Your space/ }).click()
  await expect(draft.getByTestId('draft-where')).toContainText('Your space')
  await expect(draft.getByTestId('draft-from')).toHaveCount(0)
})

test('the way-in card: Add to the project for an admin; a press that fails is a line in the thread', async ({ page }) => {
  const seeded = await seedWorkedIn(PROJECT_KEY!, { wayIn: true })
  await page.goto(`/chat?c=${seeded.conversationId}`)
  const card = page.getByTestId('way-in-card')
  await expect(card).toContainText(`Scout can't access ${seeded.projectName}.`)
  const add = card.getByRole('button', { name: `Add to ${seeded.projectName}` })
  await expect(add).toBeVisible()
  // Made to fail on purpose: the press never reaches HQ.
  await page.route('**/operations/answer-way-in', (r) => r.abort())
  await add.click()
  await expect(page.getByText(`Scout was not added to ${seeded.projectName}`, { exact: false })).toBeVisible()
  await expect(add).toBeVisible()
})
