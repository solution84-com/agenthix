import { test, expect, type Page, type Route } from '@playwright/test'
import { signIn, callOperation, sessionToken } from './fixtures/auth'
import { closeRecords } from './fixtures/conversationRecords'
import { letters, menu, projectTheOperatorLoses, rail, railItem } from './fixtures/panelSlot'
import { SAMPLE_PASSWORD, makePerson } from './fixtures/spacesSample.mjs'

// What each panel in the slot shows (navigation spec, panel-slot.md, continued from panelSlotPlaces.spec.ts): a list
// panel drops what the viewer lost (T11), and each panel empty and loading for a new member (T10). Phone steps follow
// places.md §5 (the one drawer).

test.afterAll(closeRecords)

test.describe('a list panel drops what the viewer lost (T11, R3)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a board opened in a project the viewer is then taken out of leaves Boards at once, name and all @SC-2380', async ({ page }) => {
    const lost = await projectTheOperatorLoses(page)
    const { id } = (await (await callOperation(page, 'get-project-by-key', await sessionToken(page), { key: lost.key })).json() as { json: { id: string } }).json
    const opened = await callOperation(page, 'record-open', await sessionToken(page), { kind: 'BOARD', itemId: `${id}:state` })
    expect(opened.status()).toBe(200)
    await page.goto('/boards')
    const boards = menu(page, 'Boards')
    await expect(boards.getByRole('link', { name: 'Task state', exact: true }).filter({ hasText: lost.name })).toBeVisible()
    await lost.remove()
    await page.goto('/boards')
    await expect(menu(page, 'Boards').getByTestId('panel-loading')).toHaveCount(0)
    await expect(menu(page, 'Boards').locator('[data-testid="row-list"]')).toBeVisible()
    await expect(menu(page, 'Boards').getByRole('link', { name: 'Task state', exact: true }).filter({ hasText: lost.name })).toHaveCount(0)
    await expect(menu(page, 'Boards')).not.toContainText(lost.name)
    // Nor does Find name it.
    await menu(page, 'Boards').getByRole('searchbox', { name: 'Find a board' }).fill('Task state')
    await expect(menu(page, 'Boards').getByRole('region', { name: 'Found' }).or(menu(page, 'Boards').getByTestId('panel-no-match'))).toBeVisible()
    await expect(menu(page, 'Boards').getByRole('link', { name: 'Task state', exact: true }).filter({ hasText: lost.name })).toHaveCount(0)
  })
})

/**
 * Each panel's empty words and foot (P16): a new member has pinned and opened nothing, so every list panel, and
 * Projects before any project, says where things will show.
 */
const EMPTY: { place: string; words: string; action: string | null; all: string }[] = [
  { place: 'Boards', words: 'Boards you pin or open show here.', action: 'New board', all: 'All boards →' },
  { place: 'Your tasks', words: 'Tasks you pin or open show here.', action: 'New task', all: 'Your tasks →' },
  { place: 'Your artefacts', words: 'Artefacts you pin or open show here.', action: null, all: 'Your artefacts →' },
  { place: 'Workspaces', words: 'Workspaces you pin or open show here.', action: null, all: 'All workspaces →' },
  { place: 'Routines', words: 'Routines you pin or open show here.', action: 'New routine', all: 'All routines →' },
  { place: 'Workrooms', words: 'Workrooms you pin or open show here.', action: null, all: 'All workrooms →' },
  { place: 'Projects', words: 'Projects you pin or open show here.', action: 'New project', all: 'All projects →' },
]

/** Holds back or fails `getPanelList` for one kind only: the list panels share the one read. */
function forKind(kind: string, then: (r: Route) => Promise<void>) {
  return async (r: Route) => {
    const body = r.request().postDataJSON() as { json?: { kind?: string } } | null
    if (body?.json?.kind === kind) await then(r)
    else await r.continue()
  }
}

async function newMember(page: Page) {
  const run = letters(5).toLowerCase()
  const person = { username: `nav-new-${run}`, name: `New ${run}`, role: 'MEMBER' as const }
  await makePerson(person)
  await signIn(page, { username: person.username, password: SAMPLE_PASSWORD })
  // The tests rest on rail places from Home: a rest floats a panel only while the slot floats (P8).
  await page.evaluate(() => localStorage.setItem('panelSlotDocked', '0'))
}

for (const width of [1440, 1100] as const) {
  test.describe(`empty and loading for a new member at ${width} px (P16, T10)`, () => {
    test.use({ viewport: { width, height: 900 } })

    test(`each panel’s empty words and foot; Spaces is Your space’s menu (T10) at ${width} px @SC-2347`, async ({ page }) => {
      await newMember(page)
      await page.goto('/')
      for (const { place, words, action, all } of EMPTY) {
        await page.mouse.move(width - 200, 450)
        await railItem(page, place).hover()
        const panel = menu(page, place)
        await expect(panel).toHaveAttribute('data-mode', 'floating')
        await expect(panel.getByTestId('panel-empty')).toHaveText(words)
        const foot = panel.getByTestId('panel-foot')
        await expect(foot.getByRole('link', { name: all })).toBeVisible()
        if (action) await expect(foot.getByText(action, { exact: true })).toBeVisible()
        else await expect(foot.getByText(/^New /)).toHaveCount(0)
      }
      await page.mouse.move(width - 200, 450)
      await railItem(page, 'Spaces').hover()
      const spaces = menu(page, 'Your space')
      await expect(spaces.getByRole('list', { name: 'Your space sections' }).getByRole('link', { name: 'Overview' })).toBeVisible()
      await expect(spaces.getByTestId('panel-foot').getByRole('link', { name: 'All spaces →' })).toBeVisible()
    })

    test(`a slow read shows Loading… in the panel’s body, then its answer (T10) at ${width} px @SC-2347`, async ({ page }) => {
      await page.route('**/operations/get-panel-list', forKind('ROUTINE', async (r) => {
        await new Promise((done) => setTimeout(done, 2_500))
        await r.continue()
      }))
      await newMember(page)
      await page.goto('/')
      await railItem(page, 'Routines').hover()
      const routines = menu(page, 'Routines')
      await expect(routines.getByTestId('panel-loading')).toHaveText('Loading…')
      await expect(routines.getByTestId('panel-empty')).toHaveText('Routines you pin or open show here.', { timeout: 15_000 })
      await expect(routines.getByTestId('panel-loading')).toHaveCount(0)
    })
  })
}

// Phone width: the one drawer, a place's panel its second layer (places.md L14–L17b; lane n3-phone builds it).
test.describe('on a phone (places.md §5)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('a project lost is not named in the Projects row’s second layer (T1, L14) @SC-2329', async ({ page }) => {
    const lost = await projectTheOperatorLoses(page)
    await lost.remove()
    await page.goto(`/projects/${lost.key}`)
    await expect(page.getByRole('heading', { name: `There is no project ${lost.key} here` })).toBeVisible()
    await page.getByTestId('mobile-header').getByRole('button', { name: /^Open menu/ }).click()
    await rail(page).getByRole('button', { name: 'Projects' }).click()
    const layer = rail(page).getByRole('navigation', { name: 'Projects menu' })
    await expect(layer).toHaveAttribute('data-mode', 'drawer')
    await expect(layer.getByTestId('panel-foot').getByRole('link', { name: 'All projects →' })).toBeVisible()
    await expect(layer).not.toContainText(lost.name)
  })

  test('the second layer shows a panel’s empty words, and a failed one with Try again, with no keep-open (T5, T10, L17b) @SC-2349 @SC-2347', async ({ page }) => {
    await page.route('**/operations/get-panel-list', forKind('BOARD', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '' }) })))
    await newMember(page)
    await page.goto('/')
    const header = page.getByTestId('mobile-header')
    await header.getByRole('button', { name: /^Open menu/ }).click()
    await rail(page).getByRole('button', { name: 'Routines' }).click()
    const routines = rail(page).getByRole('navigation', { name: 'Routines menu' })
    await expect(routines.getByTestId('panel-empty')).toHaveText('Routines you pin or open show here.')
    await expect(routines.getByTestId('keep-open')).toHaveCount(0)
    await routines.getByRole('button', { name: 'Back to the menu' }).click()
    await rail(page).getByRole('button', { name: 'Boards' }).click()
    const boards = rail(page).getByRole('navigation', { name: 'Boards menu' })
    await expect(boards.getByTestId('panel-failed')).toContainText('Your boards could not be read', { timeout: 20_000 })
    await expect(boards.getByRole('button', { name: 'Try again' })).toBeVisible()
  })
})
