import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER, sessionToken, callOperation } from './fixtures/auth'
import { closeRecords, database, projectByKey } from './fixtures/conversationRecords'
import { skipUnlessSeeded } from './fixtures/seeded'

/**
 * Steer on a task's page (collaboration, someone else's run): beside Stop while a run goes, a box under the header,
 * and Send puts the message into the run. A task of its own is made through hq's operation and marked as running in
 * hq's database; no site runs it, so the main path's delivery is answered here, and the refusal is hq's own (no run of
 * it going on a site). A Viewer of the project is offered no Steer.
 */
const PROJECT_KEY = process.env.E2E_TASK_FILES_PROJECT_KEY

type Db = { task: { findFirstOrThrow(a: object): Promise<{ id: string; number: number }>; update(a: object): Promise<unknown> } }

test.describe.configure({ mode: 'default' })
skipUnlessSeeded(test, { E2E_TASK_FILES_PROJECT_KEY: PROJECT_KEY }, 'needs a project the administrator works in and the operator views: run seed-e2e-knowledge.mjs and set E2E_TASK_FILES_PROJECT_KEY')
test.afterAll(closeRecords)

const made: string[] = []

// The database is the whole run's: each task made here is put back to no run once its test is done.
test.afterEach(async () => {
  const db = database() as unknown as Db
  for (const id of made.splice(0)) await db.task.update({ where: { id }, data: { runState: 'RUN_NONE', runId: null } })
})

/** A task of the project whose run hq holds as going. */
async function runningTask(page: Page): Promise<string> {
  const project = await projectByKey(PROJECT_KEY!)
  const title = `A task with a run going ${Date.now()}`
  const created = await callOperation(page, 'create-task', await sessionToken(page), { projectId: project.id, title })
  expect(created.ok(), await created.text()).toBe(true)
  const db = database() as unknown as Db
  const task = await db.task.findFirstOrThrow({ where: { projectId: project.id, title }, select: { id: true, number: true } })
  await db.task.update({ where: { id: task.id }, data: { runState: 'RUN_ACTIVE', runId: `e2e-run-${task.number}` } })
  made.push(task.id)
  return `${PROJECT_KEY}-${task.number}`
}

test('Steer opens a box beside Stop, and Send says it reached the agent @SC-2289', async ({ page }) => {
  await signIn(page, ADMIN)
  const key = await runningTask(page)
  await page.route('**/operations/steer-task-run', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: { delivered: true, messageId: null } }) }))
  await page.goto(`/tasks/${key}`)
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Steer', exact: true }).click()
  const box = page.getByRole('region', { name: /^Steer / })
  await expect(box).toContainText('reads it before its next step')
  await box.getByRole('textbox').fill('Skip the payment tests')
  const sent = page.waitForRequest('**/operations/steer-task-run')
  await box.getByRole('button', { name: /^Send to / }).click()
  await sent
  await expect(page.getByText(/^Sent to /)).toBeVisible()
  await expect(box).toBeHidden()
})

test("refused: with no run of it going on a site, hq's reason is given and the words stay", async ({ page }) => {
  await signIn(page, ADMIN)
  const key = await runningTask(page)
  await page.goto(`/tasks/${key}`)
  await page.getByRole('button', { name: 'Steer', exact: true }).click()
  const box = page.getByRole('region', { name: /^Steer / })
  await box.getByRole('textbox').fill('Skip the payment tests')
  await box.getByRole('button', { name: /^Send to / }).click()
  await expect(page.getByText(/didn’t reach/)).toBeVisible()
  // hq's refusal, final: no Try again.
  await expect(page.getByTestId('attention-text')).toContainText('No run of this task is going now, so your message wasn\'t sent.')
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(box.getByRole('textbox')).toHaveValue('Skip the payment tests')
})

test('a Viewer of the project is offered no Steer', async ({ page }) => {
  await signIn(page, ADMIN)
  const key = await runningTask(page)
  await signIn(page, MEMBER)
  await page.goto(`/tasks/${key}`)
  await expect(page.getByRole('heading', { name: /A task with a run going/ }).first()).toBeVisible()
  // The page is whole once its Details are: then no Steer is not merely Steer not drawn yet.
  await expect(page.getByRole('complementary', { name: 'Details' }).getByText('Status', { exact: true })).toBeVisible()
  for (const name of ['Steer', 'Stop', 'Run']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Runs' })).toHaveCount(0)
})
