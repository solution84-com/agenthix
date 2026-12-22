import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER } from './fixtures/auth'
import { closeRecords } from './fixtures/conversationRecords'
import { memberProjectKey } from './fixtures/memberProject'
import { menu, projectTheOperatorLoses, railItem } from './fixtures/panelSlot'
import { skipUnlessSeeded } from './fixtures/seeded'
import { LIVE } from './fixtures/waits'

// Which panel the slot holds and what it may name (navigation spec, panel-slot.md §1, §2, §4, §5): a place lost is
// never named, on a deep link (T1) or a reload (T2); docked by default and the old menu choice (T7); keep-open is not
// a pin, and no panel header has one (T8); room beside the dock (T9). What each panel shows — a list panel that drops
// what the viewer lost (T11), each panel empty and loading for a new member (T10), and the phone's drawer — is in
// panelSlotPanels.spec.ts.

test.afterAll(closeRecords)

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
    await expect(page.getByRole('heading', { name: `There is no project ${lost.key} here` })).toBeVisible()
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
    await expect(page.getByRole('heading', { name: `There is no project ${lost.key} here` })).toBeVisible(LIVE)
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
