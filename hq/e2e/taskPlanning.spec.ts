import { test, expect, type Browser, type Page } from '@playwright/test'
import { signIn, sessionToken, callOperation, ADMIN, MEMBER } from './fixtures/auth'
import { closeRecords, database } from './fixtures/conversationRecords'
import { generalSpaceId } from './fixtures/generalSpace'

/**
 * Planning on a task's page (tasks.md T1 to T17), with two projects of its own: one the administrator and a Planner plan
 * in, and one only the administrator sees. Subtasks in either, what is out of the Planner's sight, a parent, comments by
 * topic with someone named, and New task as a Planner.
 */
test.describe.configure({ mode: 'serial' })

const run = Date.now().toString(36)
const key = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const SHARED = { key: key(), name: `E2E plan ${run}` }, HIDDEN = { key: key(), name: `E2E hidden ${run}` }
const ids: Record<string, string> = {}

async function call<T>(page: Page, name: string, args: unknown): Promise<T> {
  const answer = await callOperation(page, name, await sessionToken(page), args)
  if (answer.status() !== 200) throw new Error(`${name} answered ${answer.status()}: ${await answer.text()}`)
  return ((await answer.json()) as { json: T }).json
}

/** The task's page, with the docked chat out of the way. */
async function open(page: Page, taskKey: string) {
  await page.goto(`/tasks/${taskKey}`)
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
}
const subtasks = (page: Page) => page.getByRole('list', { name: 'Subtasks' })
const as = async (browser: Browser, who: typeof ADMIN) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
  await signIn(page, who)
  return page
}

// Made in hq's database, not through it, so no Execution Site has to answer: nothing here reaches one.
type Rows = Record<'user' | 'authIdentity' | 'executionSite' | 'project' | 'task', { findFirst(args: object): Promise<any>; create(args: object): Promise<any>; deleteMany(args: object): Promise<unknown> }> // eslint-disable-line @typescript-eslint/no-explicit-any -- rows of the running hq, read by field
const rows = () => database() as unknown as Rows
const personOf = async (username: string): Promise<string> =>
  (await rows().authIdentity.findFirst({ where: { providerName: 'username', providerUserId: username }, select: { auth: { select: { userId: true } } } })).auth.userId

const COLUMNS = [['Backlog', 'BACKLOG'], ['To do', 'TODO'], ['In progress', 'IN_PROGRESS'], ['Done', 'DONE']]
const type = (name: string, kind: string, order: number) => ({
  name, kind, order, icon: name.toLowerCase(), columns: { create: COLUMNS.map(([column, state], at) => ({ name: column, state, order: at, colour: 'neutral', defaultForState: true })) },
})

test.beforeAll(async () => {
  const [admin, planner, site, spaceId] = [await personOf(ADMIN.username), await personOf(MEMBER.username), await rows().executionSite.findFirst({ where: { isDefault: true } }), await generalSpaceId()]
  for (const p of [SHARED, HIDDEN]) {
    const made = await rows().project.create({
      data: {
        ...p, slug: `e2e-plan-${p.key.toLowerCase()}`, spaceId, executionSiteId: site.id, leadUserId: admin,
        members: { create: [{ userId: admin, role: 'ADMIN' }, ...(p === SHARED ? [{ userId: planner, role: 'PLANNER' }] : [])] },
        taskTypes: { create: [type('Task', 'TASK', 0), type('Epic', 'EPIC', 1)] },
      },
    })
    ids[p.key] = made.id
  }
})

test.afterAll(async () => {
  const projectId = { in: Object.values(ids) }
  await rows().task.deleteMany({ where: { projectId } })
  await rows().project.deleteMany({ where: { id: projectId } })
  await closeRecords()
})

test('a subtask is added by its name, in any project the person plans in, and counts in Progress @SC-2446 @SC-2448', async ({ browser }) => {
  const page = await as(browser, ADMIN)
  await call(page, 'create-task', { projectId: ids[SHARED.key], title: 'Open the shop' })
  await open(page, `${SHARED.key}-1`)
  const box = page.getByRole('textbox', { name: 'Add a subtask' })
  await box.fill('Paint the wall')
  await box.press('Enter')
  await expect(subtasks(page).getByRole('link', { name: 'Paint the wall' })).toBeVisible()
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('')

  await page.getByRole('button', { name: `Project: ${SHARED.name}` }).click()
  await page.getByRole('menuitemradio', { name: new RegExp(HIDDEN.name) }).click()
  await box.fill('Sign the lease')
  await box.press('Enter')
  const lease = subtasks(page).getByRole('listitem').filter({ hasText: 'Sign the lease' })
  await expect(lease).toContainText(`${HIDDEN.key}-1`)
  await expect(lease).toContainText('Backlog')
  await expect(page.getByRole('region', { name: 'Progress' })).toContainText('0 of 2 subtasks done')
  await page.context().close()
})

test('a Planner sees the same total, how much is out of sight and no trace of the work, and takes it off @SC-2415 @SC-2411', async ({ browser }) => {
  const page = await as(browser, MEMBER)
  await open(page, `${SHARED.key}-1`)
  const progress = page.getByRole('region', { name: 'Progress' })
  await expect(progress).toContainText('0 of 2 subtasks done')
  await expect(subtasks(page).getByRole('listitem')).toHaveCount(1)
  await expect(page.locator('main')).not.toContainText(HIDDEN.name)
  await expect(page.getByRole('tab').filter({ hasText: /Runs|Files/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Agent: No agent' })).toBeDisabled()

  await progress.getByRole('button', { name: "1 in a project you can't see" }).click()
  await page.getByRole('button', { name: /^Remove what .* added$/ }).click()
  await page.getByRole('dialog', { name: /^Remove what/ }).getByRole('button', { name: 'Remove' }).click()
  await expect(progress).toContainText('0 of 1 subtask done')
  await page.context().close()
})

test('a parent is found by its name, says what its project’s people will see, and is shown by name alone to who can’t open it @SC-2447', async ({ browser }) => {
  const admin = await as(browser, ADMIN)
  await open(admin, `${SHARED.key}-1`)
  await admin.getByRole('button', { name: /^Parent: None/ }).click()
  await admin.getByRole('combobox', { name: 'Name or key' }).fill('Sign the')
  await expect(admin.getByText(`People in ${SHARED.name} will see its name and date.`)).toBeVisible()
  await admin.getByRole('option', { name: /Sign the lease/ }).click()
  await expect(admin.getByRole('link', { name: `Open ${HIDDEN.key}-1` })).toBeVisible()

  const planner = await as(browser, MEMBER)
  await open(planner, `${SHARED.key}-1`)
  await expect(planner.getByRole('button', { name: 'Parent: Sign the lease', exact: true })).toBeVisible()
  await expect(planner.locator('main')).not.toContainText(HIDDEN.key)
  await Promise.all([admin.context().close(), planner.context().close()])
})

test('a topic is answered with someone named, arrives live, and is resolved @SC-2450 @SC-2451', async ({ browser }) => {
  const [admin, planner] = [await as(browser, ADMIN), await as(browser, MEMBER)]
  await open(planner, `${SHARED.key}-1`)
  await open(admin, `${SHARED.key}-1`)
  await planner.getByRole('button', { name: 'Start a new topic' }).click()
  await planner.getByRole('textbox', { name: 'Start a new topic' }).fill('Which colour for the wall?')
  await planner.getByRole('button', { name: 'Comment', exact: true }).click()

  const topic = admin.getByTestId('comment-thread').filter({ hasText: 'Which colour for the wall?' })
  await expect(topic).toBeVisible()
  await topic.getByRole('button', { name: 'Reply, or @ someone' }).click()
  await admin.keyboard.type('Green, @')
  await admin.getByRole('listbox', { name: 'People' }).getByRole('option').first().click()
  await topic.getByRole('button', { name: 'Reply', exact: true }).click()
  await expect(planner.getByTestId('comment-replies')).toContainText('Green, @')

  await topic.getByRole('button', { name: 'Resolve' }).click()
  await expect(planner.getByRole('button', { name: /Which colour for the wall\?.*1 reply · Resolved/ })).toBeVisible()
  await Promise.all([admin.context().close(), planner.context().close()])
})

test('New task offers a Planner the plan alone, and makes the task under its parent @SC-2449', async ({ browser }) => {
  const page = await as(browser, MEMBER)
  await page.goto(`/projects/${SHARED.key}/tasks/new`)
  const details = page.getByRole('complementary', { name: 'Details' })
  await expect(details.getByLabel('Project')).toBeEnabled()
  await expect(details.getByRole('button', { name: /^Agent/ })).toHaveCount(0)
  await expect(details.getByLabel('Workspace')).toHaveCount(0)
  await details.getByRole('button', { name: /^Parent: None/ }).click()
  await page.getByRole('option', { name: /Paint the wall/ }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill('Buy the paint')
  await page.getByRole('button', { name: 'Create task' }).click()
  await expect(page).toHaveURL(new RegExp(`/tasks/${SHARED.key}-\\d+$`))
  await expect(page.getByRole('button', { name: /^Parent: .* Paint the wall/ })).toBeVisible()
  await page.context().close()
})
