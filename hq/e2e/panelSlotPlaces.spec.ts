import { test, expect, type Page, type Route } from '@playwright/test'
import { signIn, ADMIN, MEMBER, SERVER_URL, callOperation, sessionToken } from './fixtures/auth'
import { generalSpaceId } from './fixtures/generalSpace'
import { closeRecords } from './fixtures/conversationRecords'
import { memberProjectKey } from './fixtures/memberProject'
import { skipUnlessSeeded } from './fixtures/seeded'
import { SAMPLE_PASSWORD, makePerson } from './fixtures/spacesSample.mjs'
import { LIVE } from './fixtures/waits'

// Which panel the slot holds and what it may name (navigation spec, panel-slot.md §1, §2, §4, §5): a place lost is
// never named, on a deep link (T1) or a reload (T2); docked by default and the old menu choice (T7); keep-open is not
// a pin, and no panel header has one (T8); room beside the dock (T9); each panel empty and loading for a
// new member (T10). Phone steps follow places.md §5 (the one drawer).

const rail = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const railItem = (page: Page, name: string) => rail(page).getByRole('link', { name: new RegExp(`^${name}(,|$)`) })
const menu = (page: Page, title: string) => page.getByRole('navigation', { name: `${title} menu` })
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')

test.afterAll(closeRecords)

/** A change made as the e2e administrator while the page is signed in as someone else. */
async function asAdmin<T = unknown>(name: string, args: unknown): Promise<T> {
  const login = await fetch(`${SERVER_URL}/auth/username/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ADMIN),
  })
  const { sessionId } = await login.json() as { sessionId: string }
  const res = await fetch(`${SERVER_URL}/operations/${name}`, {
    method: 'POST', headers: { Authorization: `Bearer ${sessionId}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ json: args }),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  return ((await res.json()) as { json: T }).json
}

/**
 * A private project in General made for one test, with the e2e operator (a member, not an org admin, who would be
 * shown the project's facts instead of "Not found") in it, and a way to take them out of it.
 */
async function projectTheOperatorLoses(page: Page): Promise<{ key: string; name: string; remove: () => Promise<void> }> {
  await signIn(page, MEMBER)
  const me = await callOperation(page, 'get-org-people-to-choose', await sessionToken(page), { search: 'operator' })
  const { json } = await me.json() as { json: { people: { id: string; name: string }[] } }
  const operator = json.people.find((p) => /operator/i.test(p.name))!
  const key = letters(6)
  const name = `Lost place ${key}`
  const project = await asAdmin<{ id: string }>('create-project', { name, key, spaceId: await generalSpaceId(), accessLevel: 'PRIVATE' })
  await asAdmin('add-project-member', { projectId: project.id, userId: operator.id, role: 'MEMBER' })
  const remove = async () => { await asAdmin('remove-project-member', { projectId: project.id, userId: operator.id, openTasks: { kind: 'wait' } }) }
  return { key, name, remove }
}

/** The fallback the slot shows with no place to show: the Projects panel before any project, read (L10, P4). */
async function expectFallbackWithout(page: Page, name: string, mode: 'docked' | 'floating') {
  const projects = menu(page, 'Projects')
  await expect(projects).toHaveAttribute('data-mode', mode)
  await expect(projects.getByTestId('panel-loading')).toHaveCount(0)
  await expect(projects.getByTestId('panel-foot').getByRole('link', { name: 'All projects →' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: `${name} menu` })).toHaveCount(0)
  await expect(page.locator('[data-testid="place-menu"]')).toHaveCount(1)
  await expect(page.getByTestId('place-menu')).not.toContainText(name)
}

test.describe('a place the viewer can no longer see (P4)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a deep link into it answers "Not found", with no panel of it and its name nowhere in the slot (T1) @SC-2329', async ({ page }) => {
    const lost = await projectTheOperatorLoses(page)
    await page.goto(`/projects/${lost.key}?tool=tasks`)
    await expect(menu(page, lost.name)).toHaveAttribute('data-mode', 'docked')
    await lost.remove()
    // A pasted address, as a notification's link opens it: built from the viewer's access now.
    await page.goto(`/projects/${lost.key}?tool=tasks`)
    await expect(page.getByText('Project not found')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Not found')).toBeVisible()
    await expectFallbackWithout(page, lost.name, 'docked')
    await expect(page.locator('body')).not.toContainText(lost.name)
    // Below the docking width the panel floats on a rest, and names it no more.
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.mouse.move(900, 450)
    await railItem(page, 'Projects').hover()
    await expectFallbackWithout(page, lost.name, 'floating')
  })

  test('a docked project panel is rebuilt from the server on reload: the fallback, never the project lost (T2) @SC-2330', async ({ page }) => {
    const lost = await projectTheOperatorLoses(page)
    await page.goto(`/projects/${lost.key}`)
    const panel = menu(page, lost.name)
    await expect(panel).toHaveAttribute('data-mode', 'docked')
    await expect(panel.getByRole('button', { name: 'Let the panel float' })).toHaveAttribute('aria-pressed', 'true')
    await lost.remove()
    await page.reload()
    await expect(page.getByText('Project not found')).toBeVisible(LIVE)
    await expectFallbackWithout(page, lost.name, 'docked')
  })
})

test.describe('docked by default, and the old menu choice (P7, T7)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a fresh browser starts docked, and a reload keeps it (T7) @SC-2335', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/space')
    await expect(menu(page, 'Your space')).toHaveAttribute('data-mode', 'docked')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('1')
    await page.reload()
    await expect(menu(page, 'Your space')).toHaveAttribute('data-mode', 'docked', LIVE)
  })

  test('a browser that had today’s menu hidden starts floating; the old choice is read once and replaced; a reload keeps it (T7) @SC-2335', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.evaluate(() => {
      localStorage.removeItem('panelSlotDocked')
      localStorage.setItem('placeMenuHidden', '1')
    })
    await page.goto('/space')
    await expect(page.getByTestId('place-canvas')).toBeVisible()
    await expect.poll(() => page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('0')
    expect(await page.evaluate(() => localStorage.getItem('placeMenuHidden'))).toBeNull()
    await expect(menu(page, 'Your space')).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('place-canvas')).toBeVisible(LIVE)
    await expect(menu(page, 'Your space')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('0')
  })
})

/**
 * Keep-open draws the panel-sidebar icon (a frame and its edge), never the pin's; the header holds no pin, since the
 * thing shown is pinned from its own page, right of its title (owner's decision, 5 Dec).
 */
async function expectKeepOpenNotPin(panelOf: ReturnType<typeof menu>) {
  // While its read is under way the panel is named by its place ("Spaces menu"); the thing's own name comes with it.
  await expect(panelOf.getByTestId('panel-loading')).toHaveCount(0)
  const keep = panelOf.getByTestId('keep-open')
  await expect(keep).toHaveAccessibleName(/^(Keep the panel open|Let the panel float)$/)
  await expect(keep).toHaveAttribute('aria-pressed', /true|false/)
  await expect(keep.locator('svg rect')).toHaveCount(1)
  await expect(keep.locator('svg path[d="M9 3v18"]')).toHaveCount(1)
  await expect(keep.locator('svg path[d="M12 17v5"]')).toHaveCount(0)
  await expect(panelOf.getByTestId('place-menu-header').getByRole('button', { name: /^(Pin|Unpin) / })).toHaveCount(0)
  await expect(panelOf.getByTestId('place-menu-header').locator('svg path[d="M12 17v5"]')).toHaveCount(0)
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`keep-open is not a pin, ${theme} (P6, P20, T8)`, () => {
    test.use({ viewport: { width: 1440, height: 900 } })

    test(`a project’s, a space’s and an agent’s panel: keep-open has the panel icon and its own label; no header has a pin; the agent’s page has it right of its title, with the pin icon (T8, ${theme}) @SC-2352 @SC-2334`, async ({ page }) => {
      await signIn(page, ADMIN)
      await page.evaluate((t) => localStorage.setItem('agenthix-theme', t), theme)
      const key = await memberProjectKey(page)
      await page.goto(`/projects/${key}`)
      const project = page.locator('[data-testid="place-menu"][data-slot-place="projects"]')
      await expect(project).toHaveAttribute('data-mode', 'docked')
      await expectKeepOpenNotPin(project)

      await page.goto('/spaces/general')
      const space = page.locator('[data-testid="place-menu"][data-slot-place="spaces"]')
      await expect(space).toHaveAttribute('data-mode', 'docked')
      await expectKeepOpenNotPin(space)

      await page.goto('/agents/kernel')
      const agent = page.locator('[data-testid="place-menu"][data-slot-place="agent"]')
      await expect(agent).toHaveAttribute('data-mode', 'docked')
      await expectKeepOpenNotPin(agent)
      const title = page.getByTestId('place-overview').getByRole('heading', { level: 1 })
      const pin = page.getByTestId('place-overview').getByRole('button', { name: /^(Pin|Unpin) / })
      await expect(title).toBeVisible()
      await expect(pin.locator('svg path[d="M12 17v5"]')).toHaveCount(1)
      await expect(pin.locator('svg path[d="M9 3v18"]')).toHaveCount(0)
    })
  })
}

test.describe('room beside the dock (P13, P14, T9)', () => {
  skipUnlessSeeded(test, { E2E_CONVERSATION_ID: process.env.E2E_CONVERSATION_ID }, 'needs the seeded conversation (fixtures/seed-e2e-data.mjs)')

  async function withTheDock(page: Page, width: number) {
    await page.setViewportSize({ width, height: 900 })
    await signIn(page, MEMBER)
    await page.goto(`/space?c=${process.env.E2E_CONVERSATION_ID}`)
    const dock = page.getByRole('complementary', { name: 'Conversation' })
    await expect(dock).toBeVisible()
    const handle = page.getByRole('separator', { name: 'Resize the conversation' })
    // The dock at its own width, whatever an earlier drag left.
    await handle.dblclick()
    expect((await dock.boundingBox())?.width).toBeCloseTo(400, 0)
    return { dock, handle }
  }

  test('at 1440 px the rail, a docked panel and the open dock sit side by side, and the page keeps about 760 px (T9) @SC-2344', async ({ page }) => {
    await withTheDock(page, 1440)
    await expect(menu(page, 'Your space')).toHaveAttribute('data-mode', 'docked')
    const main = (await page.getByTestId('shell-screen').boundingBox())!.width
    expect(main).toBeGreaterThanOrEqual(750)
  })

  test('at 1280 px with the dock open the page keeps 600 px and the panel stays docked; less room floats it, and room again docks it (T9) @SC-2344', async ({ page }) => {
    const { dock, handle } = await withTheDock(page, 1280)
    const docked = menu(page, 'Your space')
    await expect(docked).toHaveAttribute('data-mode', 'docked')
    expect((await page.getByTestId('shell-screen').boundingBox())!.width).toBeGreaterThanOrEqual(598)

    // A wider dock leaves the page less than 600 px: the panel floats, its docked choice kept.
    const edge = (await handle.boundingBox())!
    await page.mouse.move(edge.x + edge.width / 2, 450)
    await page.mouse.down()
    await page.mouse.move(edge.x + edge.width / 2 - 80, 450, { steps: 5 })
    await page.mouse.up()
    expect((await dock.boundingBox())!.width).toBeGreaterThan(450)
    await expect(page.locator('[data-testid="place-menu"][data-mode="docked"]')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('1')
    await page.mouse.move(700, 450)
    await railItem(page, 'Spaces').hover()
    await expect(docked).toHaveAttribute('data-mode', 'floating')
    await expect(docked.getByTestId('keep-open')).toHaveAttribute('aria-disabled', 'true')

    // Room again: docked again.
    await page.mouse.move(700, 450)
    await handle.dblclick()
    await expect(docked).toHaveAttribute('data-mode', 'docked')
  })

  test('narrowing the window below 1280 px floats the panel, keep-open unavailable with its reason; widening docks it again (P13, T9) @SC-2344', async ({ page }) => {
    await withTheDock(page, 1280)
    const docked = menu(page, 'Your space')
    await expect(docked).toHaveAttribute('data-mode', 'docked')
    await page.setViewportSize({ width: 1200, height: 900 })
    await expect(page.locator('[data-testid="place-menu"][data-mode="docked"]')).toHaveCount(0)
    await page.mouse.move(700, 450)
    await railItem(page, 'Spaces').hover()
    const keep = docked.getByTestId('keep-open')
    await expect(keep).toHaveAttribute('aria-disabled', 'true')
    await keep.hover()
    // The tooltip repeats words for the eye only (aria-hidden), so it is found by its test id, not a role.
    await expect(page.getByTestId('tooltip').filter({ hasText: 'Needs a wider window to keep the panel open' })).toBeVisible()
    await page.mouse.move(700, 450)
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(docked).toHaveAttribute('data-mode', 'docked')
    expect(await page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('1')
  })
})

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
    await expect(page.getByText('Project not found')).toBeVisible()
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
