import { test, expect, type Locator, type Page } from '@playwright/test'
import { signIn, ADMIN, callOperation, sessionToken } from './fixtures/auth'
import { at } from './fixtures/address'
import { memberProjectKey } from './fixtures/memberProject'

// The places' list panels in the slot (navigation spec, places.md §4, L10–L13b; panel-slot.md P3, P16, P17, P20, T10,
// T11): one shape for Boards, Your tasks and the other places; Find, Pinned and Recent by date, read from HQ's record.
// A built-in board (`<projectId>:state`) is the item opened, so a spec depends on no board it did not make.

const rail = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const panel = (page: Page, title: string) => page.getByRole('navigation', { name: `${title} menu` })
/** A list panel's row by its name and the project its second line names (L11). Inside `filter({ has })`, pass `page`:
 *  that locator is looked for within the outer one, so it must not start from the panel. */
const row = (scope: Page | Locator, name: string, project: string) => scope.getByRole('link', { name, exact: true }).filter({ hasText: project })

/** The member project's id and name, and its two built-in boards recorded as opened, Execution last (newest). */
async function openedBoards(page: Page): Promise<{ key: string; name: string; stateId: string }> {
  const key = await memberProjectKey(page)
  const token = await sessionToken(page)
  const listed = await callOperation(page, 'get-projects', token, undefined)
  const { json } = await listed.json() as { json: Array<{ id: string; key: string; name: string }> }
  const project = json.find((p) => p.key === key)!
  for (const board of ['state', 'execution']) {
    const done = await callOperation(page, 'record-open', token, { kind: 'BOARD', itemId: `${project.id}:${board}` })
    expect(done.status()).toBe(200)
  }
  return { key, name: project.name, stateId: `${project.id}:state` }
}

async function unpinAll(page: Page) {
  const token = await sessionToken(page)
  const pins = await callOperation(page, 'get-pins', token, undefined)
  const { json } = await pins.json() as { json: Array<{ kind: string; itemId: string }> }
  for (const p of json.filter((x) => x.kind === 'BOARD')) await callOperation(page, 'unpin-item', token, { kind: p.kind, itemId: p.itemId })
}

test.describe('the list panels on a wide window', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await signIn(page, ADMIN)
    await unpinAll(page)
  })

  test('Boards: its name, keep-open, Find, Recent by date, and New board and All boards at its foot (L11, P16) @SC-2382', async ({ page }) => {
    const project = await openedBoards(page)
    await page.goto('/boards')
    const boards = panel(page, 'Boards')
    await expect(boards).toHaveAttribute('data-mode', 'docked')
    await expect(boards.getByTestId('place-menu-header')).toContainText('Boards')
    await expect(boards.getByRole('button', { name: 'Let the panel float' })).toHaveAttribute('aria-pressed', 'true')
    await expect(boards.getByRole('searchbox', { name: 'Find a board' })).toBeVisible()
    const today = boards.getByRole('region', { name: 'Today' })
    await expect(today.getByRole('heading', { name: 'Today' })).toBeVisible()
    const rows = today.getByRole('link')
    await expect(rows.nth(0)).toHaveAccessibleName('Execution')
    await expect(rows.nth(0)).toHaveAccessibleDescription(project.name)
    await expect(rows.nth(1)).toHaveAccessibleName('Task state')
    await expect(rows.nth(1)).toHaveAccessibleDescription(project.name)
    const foot = boards.getByTestId('panel-foot')
    await expect(foot.getByRole('link', { name: 'New board' })).toHaveAttribute('href', '/boards?new=board')
    await expect(foot.getByRole('link', { name: 'All boards →' })).toHaveAttribute('href', '/boards')
  })

  test('choosing a board opens it under its project, keeps the Boards panel and does not move its row while the pointer is on it (P3, L13) @SC-2379', async ({ page }) => {
    const project = await openedBoards(page)
    await page.goto('/boards')
    const today = panel(page, 'Boards').getByRole('region', { name: 'Today' })
    const state = row(today, 'Task state', project.name)
    // Read the order once the panel has drawn HQ's list: Execution, opened last, first.
    await expect(today.getByRole('link').first()).toHaveAccessibleName('Execution')
    await expect(state).toBeVisible()
    const before = await today.getByRole('link').allTextContents()
    const recorded = page.waitForResponse('**/operations/record-open')
    await state.click()
    await expect(page).toHaveURL(new RegExp(`/projects/${project.key}\\?tool=boards&board=state`))
    await expect(panel(page, 'Boards')).toHaveAttribute('data-mode', 'docked')
    await expect(state).toHaveAttribute('aria-current', 'page')
    // Task state's open is recorded while the pointer is still on the panel: its rows keep the order they had.
    await recorded
    expect(await today.getByRole('link').allTextContents()).toEqual(before)
    // The pointer leaves the docked panel: it takes the new order, Task state opened last (its page records it).
    await page.mouse.move(900, 500)
    await expect(today.getByRole('link').first()).toHaveAccessibleName('Task state')
    // Drawn again, the same.
    await callOperation(page, 'record-open', await sessionToken(page), { kind: 'BOARD', itemId: project.stateId })
    await page.goto('/boards')
    await expect(panel(page, 'Boards').getByRole('region', { name: 'Today' }).getByRole('link').first()).toHaveAccessibleName('Task state')
  })

  test('Find searches HQ, and its results replace the list while it holds text (§4 item 2) @SC-2376', async ({ page }) => {
    await openedBoards(page)
    await page.goto('/boards')
    const boards = panel(page, 'Boards')
    const find = boards.getByRole('searchbox', { name: 'Find a board' })
    await find.fill('Task st')
    const found = boards.getByRole('region', { name: 'Found' })
    await expect(found.getByRole('link', { name: 'Task state' }).first()).toBeVisible()
    await expect(found.getByRole('link', { name: 'Execution' })).toHaveCount(0)
    await expect(boards.getByRole('region', { name: 'Today' })).toHaveCount(0)
    await find.fill('no board is called this')
    await expect(boards.getByTestId('panel-no-match')).toHaveText('No board matches.')
    await find.fill('')
    await expect(boards.getByRole('region', { name: 'Today' })).toBeVisible()
  })

  test('a row’s pin shows on hover and pins it without opening it; Pinned is in pin order, never in Recent (P20, L12) @SC-2377', async ({ page }) => {
    const project = await openedBoards(page)
    await page.goto('/boards')
    const boards = panel(page, 'Boards')
    const today = () => boards.getByRole('region', { name: 'Today' })
    const listItem = today().getByRole('listitem').filter({ has: row(page, 'Task state', project.name) })
    const pin = listItem.getByRole('button', { name: 'Pin Task state' })
    await expect(pin).toHaveCSS('opacity', '0')
    await listItem.hover()
    await expect(pin).toHaveCSS('opacity', '1')
    const url = page.url()
    await pin.click()
    expect(page.url()).toBe(url)
    const pinned = boards.getByRole('region', { name: 'Pinned' })
    await expect(row(pinned, 'Task state', project.name)).toBeVisible()
    await expect(row(today(), 'Task state', project.name)).toHaveCount(0)
    const pinnedRow = pinned.getByRole('listitem').filter({ has: row(page, 'Task state', project.name) })
    await pinnedRow.hover()
    await pinnedRow.getByRole('button', { name: 'Unpin Task state' }).click()
    await expect(row(today(), 'Task state', project.name)).toBeVisible()
  })

  test('Your tasks: its filters above the list, and New task asking where, to the right of the panel (§4 item 3, P16) @SC-2382', async ({ page }) => {
    await memberProjectKey(page)
    await page.goto('/tasks')
    const tasks = panel(page, 'Your tasks')
    await expect(tasks).toHaveAttribute('data-mode', 'docked')
    await expect(tasks.getByRole('list', { name: 'Your tasks filters' }).getByRole('link')).toHaveCount(6)
    const foot = tasks.getByTestId('panel-foot')
    await expect(foot.getByRole('link', { name: 'Your tasks →' })).toHaveAttribute('href', '/tasks')
    await foot.getByRole('button', { name: 'New task' }).click()
    const where = page.getByRole('dialog', { name: 'New task in' })
    await expect(where.getByRole('link').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(where).toHaveCount(0)
    await expect(tasks).toBeVisible()
  })

  test('a rest on a rail place floats its panel; each place has its own, with Find (T10)', async ({ page }) => {
    // A rest floats a panel only while the slot floats (P8).
    await page.evaluate(() => localStorage.setItem('panelSlotDocked', '0'))
    await page.goto('/')
    for (const [name, find] of [['Boards', 'Find a board'], ['Your tasks', 'Find a task'], ['Your artefacts', 'Find an artefact'], ['Workspaces', 'Find a workspace'], ['Routines', 'Find a routine'], ['Workrooms', 'Find a workroom']]) {
      await rail(page).getByRole('link', { name, exact: true }).hover()
      await expect(panel(page, name)).toHaveAttribute('data-mode', 'floating')
      await expect(panel(page, name).getByTestId('panel-loading')).toHaveCount(0)
      await expect(panel(page, name).getByRole('searchbox', { name: find })).toBeVisible()
      await expect(panel(page, name).getByTestId('panel-foot')).toBeVisible()
    }
  })

  test('a failed read says so with Try again, and the floating panel stays when the pointer leaves (P17) @SC-2348', async ({ page }) => {
    await page.route('**/operations/get-panel-list', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '' }) }))
    // A rest floats a panel only while the slot floats (P8).
    await page.evaluate(() => localStorage.setItem('panelSlotDocked', '0'))
    await page.goto('/')
    // The caret on the rail item, where a press leaves it (P10): not in the dock's new conversation, which fills itself
    // while the admin has no conversation yet and has Esc to itself, to cancel it.
    await rail(page).getByRole('link', { name: 'Boards', exact: true }).focus()
    await rail(page).getByRole('link', { name: 'Boards', exact: true }).hover()
    const boards = panel(page, 'Boards')
    await expect(boards.getByTestId('panel-failed')).toContainText('Your boards could not be read', { timeout: 20_000 })
    await expect(boards.getByRole('button', { name: 'Try again' })).toBeVisible()
    await page.mouse.move(900, 600)
    await page.waitForTimeout(600)
    await expect(boards).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(boards).toHaveCount(0)
  })

  test('the landing pages are unchanged (L13a) @SC-2366', async ({ page }) => {
    await page.goto('/tasks')
    await expect(page.getByRole('heading', { level: 1, name: 'Your tasks' })).toBeVisible()
    await page.goto('/boards')
    await expect(page).toHaveURL(at('/boards'))
    await expect(page.getByRole('heading', { level: 1, name: 'Boards' })).toBeVisible()
  })
})

test.describe('the list panels on a phone (places.md §5)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('Boards is the drawer’s second layer: the same list, scrolling, with no pin and no keep-open (L14, L15, P20) @SC-2369', async ({ page }) => {
    await signIn(page, ADMIN)
    await openedBoards(page)
    await page.goto('/')
    await page.getByTestId('mobile-header').getByRole('button', { name: /^Open menu/ }).click()
    await rail(page).getByRole('button', { name: 'Boards' }).click()
    const boards = rail(page).getByRole('navigation', { name: 'Boards menu' })
    await expect(boards).toHaveAttribute('data-mode', 'drawer')
    await expect(boards.getByRole('region', { name: 'Today' }).getByRole('link', { name: 'Task state' }).first()).toBeVisible()
    await expect(boards.locator('[data-row-pin]')).toHaveCount(0)
    await expect(boards.getByTestId('keep-open')).toHaveCount(0)
  })
})
