import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'

// The panel slot under the pointer and the keyboard (navigation spec, panel-slot.md §2–§5): hover intent (T3), a rest
// while docked and the tooltip while floating (T3a), the keyboard there and back (T4), a failed panel that stays (T5),
// and how a floating panel and a docked one look, light and dark (P5, P6). Each at the widths the spec names: 1440 and
// 1280 px dock, 1100 px only floats (P13). Home is the page used, since it never shows a panel (P1).

const WIDTHS = [1440, 1280, 1100] as const
const DOCKING_WIDTHS = [1440, 1280] as const

const rail = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** A rail place by its name; a count may follow it in the label ("Your tasks, 2 need you"). */
const railItem = (page: Page, name: string) => rail(page).getByRole('link', { name: new RegExp(`^${name}(,|$)`) })
const menu = (page: Page, title: string) => page.getByRole('navigation', { name: `${title} menu` })
const floating = (page: Page) => page.locator('[data-testid="place-menu"][data-mode="floating"]')

async function centre(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = (await railItem(page, name).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * Home at a width, in a browser whose kept choice is floating unless `docked`: a rest floats a panel only while the slot
 * floats (P8), so the hover and keyboard tests start there.
 */
async function openHome(page: Page, width: number, { docked = false }: { docked?: boolean } = {}) {
  await page.setViewportSize({ width, height: 900 })
  await signIn(page, ADMIN)
  await page.evaluate((d) => localStorage.setItem('panelSlotDocked', d ? '1' : '0'), docked)
  await page.goto('/')
  await expect(rail(page)).toBeVisible()
  await expect(page.getByTestId('place-menu')).toHaveCount(0)
}

for (const width of WIDTHS) {
  test.describe(`hover intent at ${width} px (P5, T3)`, () => {
    test(`crossing the rail opens nothing; a rest opens the panel; leaving both closes it after 300 ms (T3) at ${width} px @SC-2333`, async ({ page }) => {
      await openHome(page, width)
      const places = ['Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines']
      const points = await Promise.all(places.map((p) => centre(page, p)))

      // Crossing: the pointer passes over five places, one move each. A place's panel opens only after a 150 ms rest,
      // so a crossing counts only when the whole of it took less than that; under load one may not, and is tried again.
      let crossed = false
      for (let attempt = 0; attempt < 8 && !crossed; attempt++) {
        await page.mouse.move(width - 200, 450)
        await expect(floating(page)).toHaveCount(0)
        const started = performance.now()
        for (const p of points) await page.mouse.move(p.x, p.y)
        await page.mouse.move(width - 200, 450)
        if (performance.now() - started >= 150) continue
        crossed = true
        await page.waitForTimeout(450)
        await expect(floating(page)).toHaveCount(0)
      }
      expect(crossed, 'the pointer crossed the rail in under 150 ms at least once').toBe(true)

      // A rest opens the panel, not at once: if the check came back within 140 ms of the move, nothing may be open yet.
      const boards = await centre(page, 'Boards')
      const restFrom = performance.now()
      await page.mouse.move(boards.x, boards.y)
      const openAlready = await floating(page).count()
      if (performance.now() - restFrom < 140) expect(openAlready).toBe(0)
      await expect(menu(page, 'Boards')).toHaveAttribute('data-mode', 'floating')
      await expect(railItem(page, 'Boards')).toHaveAttribute('aria-expanded', 'true')

      // From the rail item into the panel there is no gap: the panel stays while the pointer is in it.
      const panel = (await menu(page, 'Boards').boundingBox())!
      await page.mouse.move(panel.x + panel.width / 2, boards.y, { steps: 6 })
      await page.waitForTimeout(700)
      await expect(menu(page, 'Boards')).toBeVisible()

      // Leaving both: it closes 300 ms later, not at once.
      const leftAt = performance.now()
      await page.mouse.move(width - 200, 450)
      const stillThere = await menu(page, 'Boards').isVisible()
      if (performance.now() - leftAt < 250) expect(stillThere).toBe(true)
      await expect(menu(page, 'Boards')).toHaveCount(0)
      await expect(railItem(page, 'Boards')).toHaveAttribute('aria-expanded', 'false')
    })
  })

  test.describe(`the keyboard at ${width} px (P11, T4)`, () => {
    test(`rail → Right arrow → name ▾ → ↓ opens the switcher → Esc twice returns focus to the rail item; no trap (T4) at ${width} px @SC-2341`, async ({ page }) => {
      await openHome(page, width)
      const spaces = railItem(page, 'Spaces')
      await spaces.focus()
      await page.keyboard.press('ArrowRight')
      const panel = page.locator('[data-testid="place-menu"][data-slot-place="spaces"]')
      await expect(panel).toHaveAttribute('data-mode', 'floating')
      await expect(spaces).toHaveAttribute('aria-expanded', 'true')
      // Focus moves to the panel's first control, the name ▾ (the space switcher), once the panel has its space.
      const name = panel.getByRole('button', { name: /, switch space$/ })
      await expect(name).toBeFocused()
      await page.keyboard.press('ArrowDown')
      const switcher = page.getByRole('dialog', { name: 'Switch space' })
      await expect(switcher).toBeVisible()
      // Esc closes only the switcher and returns to the name; the panel stays.
      await page.keyboard.press('Escape')
      await expect(switcher).toHaveCount(0)
      await expect(name).toBeFocused()
      await expect(panel).toBeVisible()
      // Esc in a floating panel closes it; focus returns to the rail item.
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      await expect(spaces).toBeFocused()
      await expect(spaces).toHaveAttribute('aria-expanded', 'false')
    })

    test(`↓ and ↑ move through a panel's items, Left arrow closes it, Space opens it alone, and Tab out of it closes it (T4) at ${width} px @SC-2341`, async ({ page }) => {
      await openHome(page, width)
      const boards = railItem(page, 'Boards')
      await boards.focus()
      await page.keyboard.press('ArrowRight')
      const panel = menu(page, 'Boards')
      await expect(panel).toHaveAttribute('data-mode', 'floating')
      await expect(panel.getByTestId('panel-foot')).toBeVisible()
      await expect(panel.locator(':focus')).toHaveCount(1)
      const first = await panel.evaluate(() => document.activeElement?.outerHTML)
      await page.keyboard.press('ArrowDown')
      await expect(panel.locator(':focus')).toHaveCount(1)
      expect(await panel.evaluate(() => document.activeElement?.outerHTML)).not.toBe(first)
      await page.keyboard.press('ArrowUp')
      expect(await panel.evaluate(() => document.activeElement?.outerHTML)).toBe(first)
      await page.keyboard.press('ArrowLeft')
      await expect(panel).toHaveCount(0)
      await expect(boards).toBeFocused()
      // The page has not moved: the keys opened the panel alone.
      // The dock may add its own ?c=; the path is what must not move.
      await expect.poll(() => new URL(page.url()).pathname).toBe('/')

      await page.keyboard.press(' ')
      await expect(panel).toHaveAttribute('data-mode', 'floating')
      // The dock may add its own ?c=; the path is what must not move.
      await expect.poll(() => new URL(page.url()).pathname).toBe('/')
      // No focus trap: Tab past the panel's last control leaves it, and a floating panel closes.
      await panel.getByRole('link', { name: 'All boards →' }).focus()
      await page.keyboard.press('Tab')
      await expect(panel).toHaveCount(0)
    })

    test(`Enter on a rail item opens its landing page and its panel, focus staying on the item (P10, P11, T4) at ${width} px @SC-2341 @SC-2340`, async ({ page }) => {
      await openHome(page, width, { docked: true })
      const boards = railItem(page, 'Boards')
      await boards.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/boards(\?|$)/)
      await expect(menu(page, 'Boards')).toBeVisible()
      await expect(menu(page, 'Boards')).toHaveAttribute('data-mode', width >= 1280 ? 'docked' : 'floating')
      await expect(boards).toBeFocused()
    })
  })

  test.describe(`a failed panel at ${width} px (P17, T5)`, () => {
    test(`stays, with Try again and no ✕, while the pointer leaves, until Esc (T5) at ${width} px @SC-2349`, async ({ page }) => {
      // The list panels share one read: only Routines' fails.
      await page.route('**/operations/get-panel-list', async (r) => {
        const body = r.request().postDataJSON() as { json?: { kind?: string } } | null
        if (body?.json?.kind === 'ROUTINE') await r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: '' }) })
        else await r.continue()
      })
      await openHome(page, width)
      // The caret on the rail item, where a press leaves it (P10): not in the dock's new conversation, which fills itself
      // while the admin has no conversation yet and has Esc to itself, to cancel it.
      await railItem(page, 'Routines').focus()
      await railItem(page, 'Routines').hover()
      const routines = menu(page, 'Routines')
      await expect(routines.getByTestId('panel-failed')).toContainText('Your routines could not be read', { timeout: 20_000 })
      await expect(routines.getByRole('button', { name: 'Try again' })).toBeVisible()
      // Its header keeps only the name and keep-open.
      await expect(routines.getByTestId('place-menu-header').getByRole('button')).toHaveCount(1)
      await expect(routines.getByTestId('place-menu-header').getByTestId('keep-open')).toBeVisible()
      await page.mouse.move(width - 200, 600)
      await page.waitForTimeout(900)
      await expect(routines).toBeVisible()
      // A rest on another place does not replace it.
      await railItem(page, 'Boards').hover()
      await page.waitForTimeout(600)
      await expect(routines).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(routines).toHaveCount(0)
    })
  })
}

for (const width of DOCKING_WIDTHS) {
  test.describe(`a docked panel and the keyboard at ${width} px (P7a, P11)`, () => {
    test(`Esc in a docked panel returns focus to the rail item and the panel stays; nothing but keep-open undocks (T4) at ${width} px @SC-2341`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await signIn(page, ADMIN)
      await page.goto('/space')
      const panel = page.getByRole('navigation', { name: 'Your space menu' })
      await expect(panel).toHaveAttribute('data-mode', 'docked')
      await panel.getByRole('link', { name: 'Overview' }).focus()
      await page.keyboard.press('Escape')
      await expect(railItem(page, 'Spaces')).toBeFocused()
      await expect(panel).toHaveAttribute('data-mode', 'docked')
      // A click on the page's own bar, outside the panel, leaves it docked too.
      await page.getByTestId('screen-bar').click({ position: { x: 5, y: 5 } })
      await expect(panel).toHaveAttribute('data-mode', 'docked')
    })

    test(`while a panel is docked, a rest on another place shows only its name and floats nothing; a click swaps the docked panel (P8, P9, T3a) at ${width} px @SC-2332`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await signIn(page, ADMIN)
      await page.goto('/space')
      const docked = page.getByRole('navigation', { name: 'Your space menu' })
      await expect(docked).toHaveAttribute('data-mode', 'docked')
      await page.mouse.move(width - 200, 450)
      await railItem(page, 'Routines').hover()
      // The tooltip repeats words for the eye only (aria-hidden), so it is found by its test id, not a role.
      await expect(page.getByTestId('tooltip').filter({ hasText: /^Routines$/ })).toBeVisible()
      await page.waitForTimeout(600)
      await expect(floating(page)).toHaveCount(0)
      await expect(railItem(page, 'Routines')).toHaveAttribute('aria-expanded', 'false')
      await expect(docked).toHaveAttribute('data-mode', 'docked')
      await railItem(page, 'Routines').click()
      await expect(menu(page, 'Routines')).toHaveAttribute('data-mode', 'docked')
      await expect(floating(page)).toHaveCount(0)
      await expect(page.getByTestId('place-menu')).toHaveCount(1)
    })

    test(`docked on Home, a rest on a place shows only its name and floats nothing; → goes to it with its panel docked (P1, P8, T3a) at ${width} px @SC-2332`, async ({ page }) => {
      await openHome(page, width, { docked: true })
      await page.mouse.move(width - 200, 450)
      await railItem(page, 'Boards').hover()
      await expect(page.getByTestId('tooltip').filter({ hasText: /^Boards$/ })).toBeVisible()
      await page.waitForTimeout(600)
      await expect(page.getByTestId('place-menu')).toHaveCount(0)
      await railItem(page, 'Boards').focus()
      await page.keyboard.press('ArrowRight')
      await expect(page).toHaveURL(/\/boards(\?|$)/)
      await expect(menu(page, 'Boards')).toHaveAttribute('data-mode', 'docked')
      await expect(floating(page)).toHaveCount(0)
    })

    test(`floating on Home, keep-open in a rested panel goes to its landing page with the panel docked (P1, P6) at ${width} px @SC-2332`, async ({ page }) => {
      await openHome(page, width)
      await railItem(page, 'Boards').hover()
      const boards = menu(page, 'Boards')
      await expect(boards).toHaveAttribute('data-mode', 'floating')
      await boards.getByRole('button', { name: 'Keep the panel open' }).click()
      await expect(page).toHaveURL(/\/boards(\?|$)/)
      await expect(boards).toHaveAttribute('data-mode', 'docked')
      await expect(floating(page)).toHaveCount(0)
    })

    test(`docked on All routines, “Let the panel float”, then Home in the rail: Home shows no panel (P1, P10) at ${width} px @SC-2332`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await signIn(page, ADMIN)
      await page.evaluate(() => localStorage.setItem('panelSlotDocked', '1'))
      await page.goto('/routines')
      const routines = menu(page, 'Routines')
      await expect(routines).toHaveAttribute('data-mode', 'docked')
      await routines.getByRole('button', { name: 'Let the panel float' }).click()
      await expect(routines).toHaveAttribute('data-mode', 'floating')
      await page.mouse.move(width - 200, 450)
      await railItem(page, 'Home').click()
      await expect(page).toHaveURL(/^[^?]*\/(\?|$)/)
      await page.mouse.move(width - 200, 450)
      await page.waitForTimeout(600)
      await expect(page.getByTestId('place-menu')).toHaveCount(0)
    })
  })
}

for (const width of WIDTHS) {
  test(`while the slot floats, a rest on a place with a panel shows no tooltip before its panel; Home’s shows at once (P9, T3a) at ${width} px @SC-2332`, async ({ page }) => {
    await openHome(page, width)
    // Watch for any tooltip naming Boards from before the rest until its panel is open, so a flash is caught too.
    await page.evaluate(() => {
      const w = window as unknown as { boardsTooltip?: boolean }
      w.boardsTooltip = false
      new MutationObserver(() => {
        for (const t of document.querySelectorAll('[data-testid="tooltip"]')) if (t.textContent === 'Boards') w.boardsTooltip = true
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await page.mouse.move(width - 200, 450)
    await railItem(page, 'Boards').hover()
    await expect(menu(page, 'Boards')).toHaveAttribute('data-mode', 'floating')
    await page.waitForTimeout(200)
    expect(await page.evaluate(() => (window as unknown as { boardsTooltip?: boolean }).boardsTooltip)).toBe(false)
    await expect(railItem(page, 'Boards')).toHaveAccessibleName('Boards')
    await page.mouse.move(width - 200, 450)
    await expect(menu(page, 'Boards')).toHaveCount(0)
    await railItem(page, 'Home').hover()
    await expect(page.getByTestId('tooltip').filter({ hasText: /^Home$/ })).toBeVisible()
  })
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`how the panel looks, ${theme} (P5, P6)`, () => {
    test.use({ viewport: { width: 1440, height: 900 } })

    test(`floating: the pop-up shadow and a raised edge, the page not dimmed; docked: flat, a hairline edge (P5, P6, ${theme}) @SC-2332`, async ({ page }) => {
      await signIn(page, ADMIN)
      await page.evaluate((t) => localStorage.setItem('agenthix-theme', t), theme)
      await page.goto('/space')
      if (theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      const docked = page.getByRole('navigation', { name: 'Your space menu' })
      await expect(docked).toHaveAttribute('data-mode', 'docked')
      const dockedLook = await docked.evaluate((el) => {
        const s = getComputedStyle(el)
        return { shadow: s.boxShadow, edge: s.borderRightWidth }
      })
      expect(dockedLook.shadow).toBe('none')
      expect(dockedLook.edge).toBe('1px')

      // Let it float: the same panel stays in sight, floating, until Esc or a click outside.
      await docked.getByRole('button', { name: 'Let the panel float' }).click()
      const over = menu(page, 'Your space')
      await expect(over).toHaveAttribute('data-mode', 'floating')
      const look = await over.evaluate((el) => {
        const s = getComputedStyle(el)
        return { shadow: s.boxShadow, edge: s.borderRightWidth, width: el.getBoundingClientRect().width, bg: s.backgroundColor }
      })
      expect(look.shadow).not.toBe('none')
      expect(look.edge).toBe('1px')
      expect(look.width).toBe(224)
      // The page is never dimmed: nothing is laid over it while the panel floats.
      expect(await page.getByTestId('shell-screen').evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
      await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
      // Its fill is the rail's, as the mock draws it (review M1): the shadow and the edge raise it, in both themes.
      const railBg = await page.getByRole('navigation', { name: 'Main' }).evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(look.bg).toBe(railBg)
    })
  })
}
