import { test, expect } from '@playwright/test'
import { at } from './fixtures/address'
import { nav, rightRail, signInOnHome } from './fixtures/shell'

// The app shell on a wide screen: the navigation, the Notifications and Runs panels, the screen bar,
// light by default. Pure UI behaviour only the browser proves. Every test signs in as the seeded
// e2e admin (see e2e/README.md). The phone shell is in mobile-responsive.spec.ts.
// A place's menu, the docked conversation, the right rail's views and Manage organisation are in shellDock.spec.ts.

test.use({ viewport: { width: 1280, height: 800 } })

test.beforeEach(signInOnHome)

test.describe('after sign-in a person lands on Home @SC-010', () => {
  test('Home greets the person, and the dashboard is not at the root', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByText('Daily operations snapshot')).toHaveCount(0)
  })
})

test.describe('the rail @SC-011', () => {
  test('lists the places alone; you, Manage, your conversations and the glances are on the right rail @SC-1045 @SC-2536', async ({ page }) => {
    const n = nav(page)
    for (const place of ['Home', 'Spaces', 'Roadmap', 'Projects', 'Boards', 'Your tasks', 'Your artefacts', 'Workspaces', 'Routines', 'Workrooms', 'Agents']) {
      await expect(n.getByRole('link', { name: new RegExp(`^${place}`) })).toBeVisible()
    }
    // Chat is the right rail's on a computer (polish round 1, F6); the left rail has no foot.
    await expect(n.getByRole('link', { name: 'Chat', exact: true })).toHaveCount(0)
    await expect(n.getByTestId('sidebar-foot')).toHaveCount(0)
    // Library is a card on the organisation page, not a place (L1).
    await expect(n.getByRole('link', { name: /^Library/ })).toHaveCount(0)
    // Pinned projects lead the Projects list, not the rail; the rail does not collapse.
    await expect(n.getByRole('region', { name: 'Pinned' })).toHaveCount(0)
    await expect(n.getByRole('button', { name: /navigation$/ })).toHaveCount(0)
    expect((await n.boundingBox())!.width).toBe(56)
    const right = rightRail(page)
    await expect(right.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '/admin')
    for (const item of [/^Chat/, /^Conversations/, /^New conversation/, /^Notifications/, /^Runs/]) {
      await expect(right.getByRole('button', { name: item })).toBeVisible()
    }
    await expect(n.getByRole('link', { name: 'Organisation' })).toHaveCount(0)
    await right.getByRole('button', { name: /, account menu$/ }).click()
    const menu = page.getByRole('menu', { name: 'Account' })
    await expect(menu.getByRole('menuitem', { name: 'Your settings' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Your space' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Organisation' })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /theme$/ })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: /^Help and the guide/ })).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(right.getByRole('button', { name: /, account menu$/ })).toBeFocused()
    // Retired from the navigation (their pages stay for links).
    for (const gone of ['Dashboard', 'My tasks', 'Products', 'Programs']) {
      await expect(n.getByRole('link', { name: gone, exact: true })).toHaveCount(0)
    }
  })

  test('there is no global top bar and no global right panel', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Agent activity' })).toHaveCount(0)
    await expect(page.getByTestId('screen-bar')).toBeVisible()
    await expect(page.getByTestId('mobile-header')).toBeHidden()
  })
})

test.describe('the navigation highlights the current place @SC-150', () => {
  test('Projects is current on the list; Your tasks on /tasks', async ({ page }) => {
    await page.goto('/projects')
    await expect(nav(page).getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page')
    await page.goto('/tasks')
    await expect(nav(page).getByRole('link', { name: /^Your tasks/ })).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).getByRole('link', { name: 'Projects' })).not.toHaveAttribute('aria-current', 'page')
  })
})

test.describe('the screen bar and its breadcrumb @SC-152', () => {
  test('crumbs with a link navigate without a reload; the last crumb is the current page', async ({ page }) => {
    await page.goto('/tasks?view=done')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs.getByRole('link', { name: 'Home' })).toBeVisible()
    await expect(crumbs.getByText('Done')).toHaveAttribute('aria-current', 'page')
    await page.evaluate(() => { (window as unknown as { __kept: boolean }).__kept = true })
    await crumbs.getByRole('link', { name: 'Tasks' }).click()
    await expect(page).toHaveURL(at('/tasks'))
    // The page was not reloaded: the marker set before the click is still there.
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true)
  })
})

test.describe('a page header shows its title and subtitle @SC-153', () => {
  test('Projects has a title, a subtitle and its action', async ({ page }) => {
    await page.goto('/projects')
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible()
    await expect(page.getByText('The projects you are in, and others whose tasks you can see')).toBeVisible()
    await expect(page.getByTestId('shell-screen').getByRole('button', { name: 'New project', exact: true })).toBeVisible()
  })
})

test.describe('the Notifications and Runs panels @SC-014', () => {
  test('each floats from the right rail, one at a time, and Escape closes it on the same screen', async ({ page }) => {
    await page.goto('/projects')
    const panel = page.getByTestId('shell-panel')
    await rightRail(page).getByRole('button', { name: /^Notifications/ }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Notifications')
    await expect(page).toHaveURL(/panel=notifications/)
    // Another button switches to its panel.
    await rightRail(page).getByRole('button', { name: /^Questions/ }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Questions')
    await expect(page).toHaveURL(/panel=questions/)
    await rightRail(page).getByRole('button', { name: /^Runs/ }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Runs')
    await expect(page).toHaveURL(/panel=runs/)
    await expect(page.getByTestId('shell-panel')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(page).toHaveURL(/\/projects(\?|$)/)
    await expect(page).not.toHaveURL(/panel=/)
  })

  test('its close button and a click outside it close it', async ({ page }) => {
    await page.goto('/projects')
    await rightRail(page).getByRole('button', { name: /^Notifications/ }).click()
    await page.getByRole('button', { name: 'Close the panel' }).click()
    await expect(page.getByTestId('shell-panel')).toHaveCount(0)
    await rightRail(page).getByRole('button', { name: /^Runs/ }).click()
    // Just to the left of the panel, which floats against the right rail.
    const panel = (await page.getByTestId('shell-panel').boundingBox())!
    const dismiss = page.getByTestId('shell-panel-dismiss')
    const layer = (await dismiss.boundingBox())!
    await dismiss.click({ position: { x: panel.x - 40 - layer.x, y: 400 - layer.y } })
    await expect(page.getByTestId('shell-panel')).toHaveCount(0)
  })

  test('a deep link (?panel=runs) opens the panel on load', async ({ page }) => {
    await page.goto('/projects?panel=runs')
    await expect(page.getByTestId('shell-panel')).toHaveAttribute('aria-label', 'Runs')
  })
})

test.describe('the panel buttons count what needs the person @SC-154', () => {
  test('a count shows only when there is something to count, and the label says it', async ({ page }) => {
    for (const [name, id] of [['Notifications', 'notifications-count'], ['Runs', 'runs-count']] as const) {
      const button = rightRail(page).getByRole('button', { name: new RegExp(`^${name}`) })
      const badge = button.getByTestId(id)
      if (await badge.count()) {
        const label = (await button.getAttribute('aria-label')) ?? ''
        expect(label).toMatch(new RegExp(`^${name}, .*\\d`))
      } else {
        // Runs names what is running even with nothing waiting; neither says anything needs the person.
        expect((await button.getAttribute('aria-label')) ?? '').not.toMatch(/need you|to look at/)
      }
    }
  })
})

test.describe('an unknown run opens "Session not found" in the Runs panel @SC-156', () => {
  test('?runs=<unknown id> shows the not-found state', async ({ page }) => {
    await page.goto('/?runs=does-not-exist')
    await expect(page.getByTestId('shell-panel')).toHaveAttribute('aria-label', 'Runs')
    // The panel shows Loading… while the read retries, then the not-found state.
    await expect(page.getByText('Session not found')).toBeVisible({ timeout: 20_000 })
  })
})

test.describe('hq is light by default @SC-489', () => {
  test('no dark theme attribute until the person chooses dark', async ({ page }) => {
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark')
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const [r, g, b] = (bg.match(/\d+/g) ?? ['0', '0', '0']).map(Number)
    expect((r + g + b) / 3).toBeGreaterThan(200)
  })
})

test.describe('hq opened with dark chosen @SC-489', () => {
  test('is dark from the first painted frame, and React takes the page over with no mismatch', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.evaluate(() => localStorage.setItem('agenthix-theme', 'dark'))
    // What each frame would paint, from the first one on.
    await page.addInitScript(() => {
      const frames: string[] = []
      Object.assign(window, { frames_: frames })
      const note = () => {
        if (document.body) frames.push(`${getComputedStyle(document.documentElement).colorScheme} ${getComputedStyle(document.body).backgroundColor}`)
        requestAnimationFrame(note)
      }
      requestAnimationFrame(note)
    })
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    const frames = await page.evaluate(() => (window as unknown as { frames_: string[] }).frames_)
    expect(frames.length).toBeGreaterThan(0)
    expect(frames.filter((f) => !f.startsWith('dark'))).toEqual([])
    expect(errors.filter((e) => /hydrat/i.test(e))).toEqual([])
  })
})
