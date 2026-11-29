import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { skipUnlessSeeded } from './fixtures/seeded'

/**
 * Agent conversations on screen (agent conversations spec, *Screens*): an open ask's card on its task with hq's line
 * and the way into the agent conversation for someone in it, the same card for anyone else (hq's line only), a failed
 * ask's reason, and *My agent conversations* in the project's Conversations tab. hq's answers about the asks are
 * given here, so no model, site or agent conversation is needed; the task is the first of a seeded project the
 * administrator works in (E2E_TASK_FILES_PROJECT_KEY).
 */
const PROJECT_KEY = process.env.E2E_TASK_FILES_PROJECT_KEY

type Card = Record<string, unknown>
const asked = (over: Card = {}): Card => ({
  id: 'e2e-ask', state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Ledger', person: 'Mia', place: 'Storefront',
  line: 'Kernel asked Ledger in Storefront. Waiting for the answer · Kernel’s run is paused.',
  failure: null, conversationId: null, askedAt: new Date().toISOString(), ...over,
})

async function answer(page: Page, op: string, json: unknown, status = 200) {
  await page.route(`**/operations/${op}`, r => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? { json } : json) }))
}

test.describe('agent conversations on screen @SC-2293', () => {
  skipUnlessSeeded(test, { E2E_TASK_FILES_PROJECT_KEY: PROJECT_KEY }, 'needs a project with a task: run seed-e2e-knowledge.mjs and set E2E_TASK_FILES_PROJECT_KEY')
  test.beforeEach(async ({ page }) => { await signIn(page, ADMIN) })

  test("someone in the agent conversation: hq's line and the way in", async ({ page }) => {
    await answer(page, 'get-agent-ask-cards', [asked({ conversationId: 'e2e-a1' })])
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    const card = page.getByTestId('agent-ask-line')
    await expect(card).toContainText('Kernel asked Ledger in Storefront. Waiting for the answer')
    await expect(card.getByRole('button', { name: 'Open the agent conversation' })).toBeVisible()
  })

  test("anyone else reads hq's line only", async ({ page }) => {
    await answer(page, 'get-agent-ask-cards', [asked({ place: null, line: 'Kernel asked Ledger. Waiting for the answer · Kernel’s run is paused.' })])
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    await expect(page.getByTestId('agent-ask-line')).toHaveText('Kernel asked Ledger. Waiting for the answer · Kernel’s run is paused.')
    await expect(page.getByRole('button', { name: 'Open the agent conversation' })).toHaveCount(0)
  })

  test("a failed ask: its person reads hq's reason", async ({ page }) => {
    const text = "Architect's project has no working model for Architect to answer with. An organisation admin can set one up under Manage organisation › AI."
    await answer(page, 'get-agent-ask-cards', [asked({ state: 'FAILED', askedAgent: 'Architect', place: 'Payments', failure: { reason: 'no_model', text }, line: 'Kernel asked Architect in Payments, and carried on without the answer.' })])
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    const failed = page.getByTestId('agent-ask-failed')
    await expect(failed).toContainText('Architect did not answer')
    await expect(failed).toContainText(text)
  })

  test('My agent conversations: the count, the rows, stopped at the limit first', async ({ page }) => {
    const at = new Date().toISOString()
    await answer(page, 'get-my-agent-conversations', [
      {
        conversationId: 'e2e-a1', title: 'Kernel on QR-14', taskKey: 'QR-14', exchanges: 4, cap: 20, stopped: false, lastMessageAt: at,
        ask: { state: 'ASKED', askingAgent: 'Kernel', askedAgent: 'Architect' }, lastBy: { kind: 'agent', name: 'Kernel' },
      },
      {
        conversationId: 'e2e-a2', title: 'Kernel on QR-9', taskKey: 'QR-9', exchanges: 20, cap: 20, stopped: true, lastMessageAt: at,
        ask: { state: 'ANSWERED', askingAgent: 'Kernel', askedAgent: 'Architect' }, lastBy: { kind: 'agent', name: 'Architect' },
      },
    ])
    await page.goto(`/projects/${PROJECT_KEY}?tool=conversations`)
    const tab = page.getByTestId('project-conversations')
    await tab.getByRole('tab', { name: 'My agent conversations · 1' }).click()
    const rows = tab.getByTestId('agent-conversation-row')
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toContainText('Kernel asked Architect · from QR-9')
    await expect(rows.first()).toContainText('Architect wrote last · 20 of 20 exchanges')
    await expect(rows.first()).toContainText('Needs a look: stopped at the limit')
    // The newest ask's state, and who wrote last: never the line's own words (hq does not give them).
    await expect(rows.nth(1)).toContainText('Kernel wrote last · 4 of 20 exchanges')
    await expect(rows.nth(1)).toContainText('Waiting for Architect')
    await rows.nth(1).click()
    await expect(page).toHaveURL(/c=e2e-a1/)
  })
})
