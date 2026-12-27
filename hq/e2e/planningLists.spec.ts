import { test, expect, type Browser, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER } from './fixtures/auth'
import { closeRecords, database } from './fixtures/conversationRecords'
import { generalSpaceId } from './fixtures/generalSpace'

/**
 * Planning in the lists, on a board, in a sprint and on the timeline (tasks.md T22, T23), with two projects of its own:
 * one the administrator works in and a Planner plans in, and one only the administrator sees, which holds a parent.
 */
test.describe.configure({ mode: 'serial' })

const run = Date.now().toString(36)
const key = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const SHARED = { key: key(), name: `E2E lists ${run}` }, HIDDEN = { key: key(), name: `E2E far ${run}` }
const ids: Record<string, string> = {}

const as = async (browser: Browser, who: typeof ADMIN) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
  await signIn(page, who)
  return page
}

// Made in hq's database, not through it, so no Execution Site has to answer: nothing here reaches one.
type Rows = Record<'authIdentity' | 'executionSite' | 'project' | 'task' | 'sprint' | 'milestone' | 'taskType' | 'agent', { findFirst(args: object): Promise<any>; create(args: object): Promise<any>; deleteMany(args: object): Promise<unknown> }> // eslint-disable-line @typescript-eslint/no-explicit-any -- rows of the running hq, read by field
const rows = () => database() as unknown as Rows
const personOf = async (username: string): Promise<string> =>
  (await rows().authIdentity.findFirst({ where: { providerName: 'username', providerUserId: username }, select: { auth: { select: { userId: true } } } })).auth.userId

const STATUSES = [['Backlog', 'BACKLOG'], ['To do', 'TODO'], ['In progress', 'IN_PROGRESS'], ['Done', 'DONE']]
const type = (name: string, kind: string, order: number, statuses = STATUSES) => ({
  name, kind, order, icon: 'task', columns: { create: statuses.map(([column, state], at) => ({ name: column, state, order: at, colour: 'neutral', defaultForState: true })) },
})
const DAY = 86_400_000

test.beforeAll(async () => {
  const [admin, planner, site, spaceId] = [await personOf(ADMIN.username), await personOf(MEMBER.username), await rows().executionSite.findFirst({ where: { isDefault: true } }), await generalSpaceId()]
  for (const p of [SHARED, HIDDEN]) {
    const made = await rows().project.create({
      data: {
        ...p, slug: `e2e-lists-${p.key.toLowerCase()}`, spaceId, executionSiteId: site.id, leadUserId: admin,
        members: { create: [{ userId: admin, role: 'ADMIN' }, ...(p === SHARED ? [{ userId: planner, role: 'PLANNER' }] : [])] },
        taskTypes: { create: [type('Task', 'TASK', 0), type('Epic', 'EPIC', 1), type('Contract', 'CUSTOM', 2, [['Wanted', 'BACKLOG'], ['To do', 'TODO'], ['With legal', 'IN_PROGRESS'], ['Signed', 'DONE']])] },
      },
    })
    ids[p.key] = made.id
  }
  const statusOf = async (projectKey: string, typeName: string, state: string) => {
    const t = await rows().taskType.findFirst({ where: { projectId: ids[projectKey], name: typeName }, include: { columns: true } })
    return { typeId: t.id, columnId: t.columns.find((c: { state: string }) => c.state === state).id, state }
  }
  const task = async (projectKey: string, number: number, title: string, typeName: string, state: string, more: object = {}) =>
    (await rows().task.create({ data: { projectId: ids[projectKey], number, title, rank: `a${number}`, onBehalfOfUserId: admin, ...(await statusOf(projectKey, typeName, state)), ...more } })).id as string
  const sprint = await rows().sprint.create({ data: { projectId: ids[SHARED.key], number: 1, startDate: new Date(), finishDate: new Date(Date.now() + 13 * DAY), startedAt: new Date() } })
  const milestone = await rows().milestone.create({ data: { projectId: ids[HIDDEN.key], number: 9, name: 'Second shop opens', date: new Date(Date.now() + 20 * DAY) } })
  const far = await task(HIDDEN.key, 1, 'Open the second shop', 'Epic', 'IN_PROGRESS', { milestoneId: milestone.id })
  const near = await task(SHARED.key, 1, 'Fit out the shop', 'Epic', 'IN_PROGRESS', { planStart: new Date(), planFinish: new Date(Date.now() + 10 * DAY) })
  await task(SHARED.key, 2, 'Paint the wall', 'Task', 'BACKLOG', { parentId: near })
  await task(SHARED.key, 4, 'Order the shelves', 'Task', 'TODO', { parentId: near, planStart: new Date(), planFinish: new Date(Date.now() + 5 * DAY) })
  await task(SHARED.key, 3, 'Sign the lease', 'Contract', 'IN_PROGRESS', { parentId: far, sprintId: sprint.id })
})

test.afterAll(async () => {
  const projectId = { in: Object.values(ids) }
  await rows().task.deleteMany({ where: { projectId } })
  await rows().project.deleteMany({ where: { id: projectId } })
  await closeRecords()
})

/** Adds the Parent column, which a list starts without. */
async function showParents(page: Page) {
  await expect(page.getByTestId('list-header')).toBeVisible()
  await expect(page.getByTestId('list-header').getByText('Parent')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fields', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Parent' }).click()
  await page.keyboard.press('Escape')
}

test('Fields adds an Owner column between Status and Agent, and Filter narrows the list to one owner @SC-2459', async ({ browser }) => {
  const page = await as(browser, ADMIN)
  await page.goto(`/projects/${SHARED.key}?tool=tasks`)
  const header = page.getByTestId('list-header')
  await expect(header).toBeVisible()
  await expect(header.getByText('Owner')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fields', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Owner' }).click()
  await page.keyboard.press('Escape')
  await expect(header.locator('span')).toContainText(['Status', 'Owner', 'Agent', 'Due'])
  const lines = page.getByTestId('task-line')
  const all = await lines.count()
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('menuitem', { name: 'Owner' }).click()
  await page.getByRole('menu', { name: 'Owner' }).getByRole('menuitem').last().click()
  const clear = page.getByRole('button', { name: /^Clear Owner: / })
  await expect(clear).toBeVisible()
  await clear.click()
  await expect(lines).toHaveCount(all)
  await page.context().close()
})

test('Fields adds a Parent column to the list, which has a search for a parent in any project, and one Status filter @SC-2459', async ({ browser }) => {
  const page = await as(browser, ADMIN)
  await page.goto(`/projects/${SHARED.key}?tool=tasks`)
  const lines = page.getByTestId('task-line')
  await showParents(page)
  // With the chat docked beside it, as it opens.
  for (const column of ['Status', 'Parent', 'Agent', 'Due']) await expect(page.getByTestId('list-header').getByText(column)).toBeVisible()
  await expect(lines).toHaveCount(4)

  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('menuitem', { name: 'Status' }).click()
  await page.getByRole('menuitem', { name: 'With legal' }).click()
  await expect(lines).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear Status: In progress · With legal' }).click()

  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('menuitem', { name: 'Parent' }).click()
  await page.getByRole('combobox', { name: 'Name or key' }).fill(`${HIDDEN.key}-1`)
  await page.getByRole('option', { name: /Open the second shop/ }).click()
  await expect(page.getByRole('button', { name: 'Clear Parent: Open the second shop' })).toBeVisible()
  await expect(lines).toHaveCount(1)
  await expect(lines).toContainText('Sign the lease')
  await page.context().close()
})

test('a Planner sees a parent they can’t open by its name alone, ticks tasks and sets their parent; the agent isn’t theirs to choose @SC-2459 @SC-2460', async ({ browser }) => {
  const page = await as(browser, MEMBER)
  await page.goto(`/projects/${SHARED.key}?tool=tasks`)
  const main = page.getByRole('main')
  await expect(main.getByTestId('task-line').first()).toBeVisible()
  await expect(main).not.toContainText('Open the second shop')
  await showParents(page)
  await expect(main.getByTitle('Open the second shop', { exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Open the parent, Open the second shop' })).toHaveCount(0)
  await expect(main).not.toContainText(HIDDEN.key)
  await expect(page.getByRole('button', { name: 'Talk about tasks' })).toHaveCount(0)

  await page.getByRole('group', { name: 'Tasks by state' }).getByRole('button', { name: /^Backlog/ }).click()
  await page.getByRole('checkbox', { name: 'Select Paint the wall' }).click()
  // Not theirs to choose: left out, and the page says why once (tasks.md T5b).
  await expect(page.getByRole('button', { name: 'Assign agent…' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Set parent…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set the parent of 1 task' })
  await dialog.getByRole('searchbox', { name: 'Name or key' }).fill('lease')
  await dialog.getByRole('radio', { name: /Sign the lease/ }).check()
  await dialog.getByRole('button', { name: 'Set parent' }).click()
  await expect(page.getByRole('button', { name: 'Open the parent, Sign the lease' })).toBeVisible()
  await page.context().close()
})

test('on a board a Planner moves a card and filters by a parent, and nothing says what an agent is doing @SC-2460', async ({ browser }) => {
  const page = await as(browser, MEMBER)
  await page.goto(`/projects/${SHARED.key}?tool=boards`)
  await expect(page.getByRole('button', { name: 'Open Task state' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Execution' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Open Task state' }).click()
  const card = page.getByTestId('board-card').filter({ hasText: 'Paint the wall' })
  await card.hover()
  await card.getByRole('button', { name: /^Actions for/ }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Open', 'Move to', 'Sprint'])
  await page.getByRole('menuitem', { name: 'Move to' }).click()
  await page.getByRole('menuitemradio', { name: 'To do' }).click()
  await expect(page.getByRole('region', { name: 'To do', exact: true })).toContainText('Paint the wall')
  await page.getByRole('button', { name: /^Columns:/ }).click()
  await expect(page.getByRole('menuitemradio', { name: /Execution state/ })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.getByRole('toolbar', { name: 'Columns, filters and search' }).getByRole('button', { name: 'Parent', exact: true }).click()
  await page.getByRole('option', { name: /Sign the lease/ }).click()
  await expect(page.getByTestId('board-card')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Clear Parent' })).toBeVisible()
  await page.context().close()
})

test('a Planner plans the sprint, and their old Timeline’s address opens the roadmap’s, whose rows open and whose milestones elsewhere are by name and date alone @SC-570 @SC-2460 @SC-2474', async ({ browser }) => {
  const page = await as(browser, MEMBER)
  await page.goto(`/projects/${SHARED.key}?tool=sprints`)
  await expect(page.getByRole('heading', { name: 'Sprint 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Finish sprint…' }).first()).toBeEnabled()
  await expect(page.getByText(/At work now|Workroom/)).toHaveCount(0)
  await page.goto(`/projects/${SHARED.key}?tool=timeline`)
  await expect(page).toHaveURL(/tool=roadmap&view=timeline/)
  await expect(page.getByTitle(/^Sprint 1 · /)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Fit out the shop, .* to .*, open$/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Order the shelves' })).toHaveCount(0)
  const opener = page.getByRole('button', { name: 'Subtasks of Fit out the shop' })
  await opener.click()
  await expect(page.getByRole('button', { name: /^Order the shelves, .*, open$/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Order the shelves' }).locator('..').getByTestId('type-pill')).toHaveText('Task')
  await expect(opener).toBeFocused()
  // Due for the hidden project's milestone, through what it is under, and in no card of this project's.
  const elsewhere = page.getByRole('region', { name: 'Second shop opens' })
  await expect(elsewhere.getByText(/Another project/)).toBeVisible()
  await elsewhere.getByRole('button', { name: 'Ungrouped tasks' }).click()
  await expect(elsewhere.getByRole('link', { name: 'Sign the lease' })).toBeVisible()
  const timeline = page.getByRole('region', { name: 'Roadmap over dates' })
  await expect(timeline).not.toContainText(HIDDEN.key)
  await expect(timeline).not.toContainText(HIDDEN.name)
  // What is added in a row stands in it at once.
  await page.getByTestId('timeline-task').filter({ hasText: 'Fit out the shop' }).hover()
  await page.getByRole('button', { name: 'Add to Fit out the shop' }).click()
  await page.getByRole('textbox', { name: 'Add a subtask' }).fill('Hang the sign')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: 'Hang the sign' })).toBeVisible()
  await page.getByRole('radio', { name: 'Quarter' }).click()
  await expect(page).toHaveURL(/scale=quarter/)
  await page.context().close()
})
