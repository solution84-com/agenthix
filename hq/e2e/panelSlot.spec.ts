import { test, expect } from '@playwright/test'
import { WIDTHS, centre, floating, menu, openHome, railItem } from './fixtures/panelSlot'

// The panel slot under the pointer and the keyboard (navigation spec, panel-slot.md §2–§5): hover intent (T3), a rest
// while docked and the tooltip while floating (T3a), the keyboard there and back (T4), a failed panel that stays (T5),
// and how a floating panel and a docked one look, light and dark (P5, P6). Each at the widths the spec names: 1440 and
// 1280 px dock, 1100 px only floats (P13). Home is the page used, since it never shows a panel (P1).
// A docked panel and the keyboard, the tooltip while floating, and how a panel looks are in panelSlotDocked.spec.ts.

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
