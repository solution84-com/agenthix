import { test, expect } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { DOCKING_WIDTHS, WIDTHS, floating, menu, openHome, railItem } from './fixtures/panelSlot'

// The panel slot, continued from panelSlot.spec.ts: a docked panel and the keyboard (P7a, P11), a rest while docked and
// the tooltip while floating (T3a), and how a floating panel and a docked one look, light and dark (P5, P6). Home is the
// page used, since it never shows a panel (P1).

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
