import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'
import { at } from './fixtures/address'
import { memberProjectKey } from './fixtures/memberProject'
import { LIVE } from './fixtures/waits'

// A place's navigation: the rail stays, and the place's menu is the panel in the one slot beside it, docked by
// keep-open or floating (on a phone, the second layer of the one drawer).
// Your space is the place used where any place will do, since every person has one.

const rail = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const spaceMenu = (page: Page) => page.getByRole('navigation', { name: 'Your space menu' })
const sections = (page: Page) => page.getByRole('list', { name: 'Your space sections' })

test.describe('a place’s menu on a wide window', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await signIn(page, ADMIN)
  })

  test('opens beside the rail, which keeps the app’s places; the breadcrumb starts at Home @SC-1021 @SC-1044', async ({ page }) => {
    await page.goto('/space')
    await expect(rail(page).getByRole('link', { name: 'Home' })).toBeVisible()
    await expect(page.getByTestId('place-menu-header')).toContainText('Your space')
    await expect(sections(page).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    await sections(page).getByRole('link', { name: /^Tasks/ }).click()
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await expect(sections(page).getByRole('link', { name: /^Tasks/ })).toHaveAttribute('aria-current', 'page')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    await expect(crumbs.getByRole('button')).toHaveCount(1)
  })

  test('lets the panel float from keep-open, with no show/hide toggle, and stays floating after a reload (P6, P7, P19)', async ({ page }) => {
    await page.goto('/space?tool=tasks')
    await spaceMenu(page).getByRole('button', { name: 'Let the panel float' }).click()
    await page.keyboard.press('Escape')
    await expect(spaceMenu(page)).toHaveCount(0)
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await expect(page.getByTestId('screen-bar').getByRole('button', { name: /menu$/ })).toHaveCount(0)
    // The choice is written before the reload, and the page is drawn after it, so "no panel" is read on a page that
    // would show one if the choice were lost.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('panelSlotDocked'))).toBe('0')
    await page.reload()
    await expect(page.getByTestId('place-canvas')).toBeVisible(LIVE)
    await expect(spaceMenu(page)).toHaveCount(0)
    // A rest on Spaces floats the panel. Under load the rail can be drawn under a pointer that is already there, which
    // gives no new rest: the pointer starts from the page each time.
    const spaces = rail(page).getByRole('link', { name: 'Spaces', exact: true })
    await expect(async () => {
      await page.mouse.move(700, 450)
      await spaces.hover()
      await expect(spaceMenu(page)).toHaveAttribute('data-mode', 'floating', { timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    // Keep-open docks it again.
    await spaceMenu(page).getByRole('button', { name: 'Keep the panel open' }).click()
    await expect(spaceMenu(page)).toHaveAttribute('data-mode', 'docked')
  })

  test('Find a project from the breadcrumb lands on the same section of the project chosen; Esc closes it @SC-1044', async ({ page }) => {
    const key = await memberProjectKey(page)
    // Opened once, so it is under Recent whatever the person has pinned.
    await page.goto(`/projects/${key}`)
    await expect(page.getByTestId('place-canvas')).toBeVisible()
    await page.goto('/space?tool=tasks')
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    const finder = page.getByRole('dialog', { name: 'Find a project' })
    // Recent is HQ's record of the projects opened, recorded once the project's page is shown: look until the finder lists it.
    await expect(async () => {
      await page.reload()
      await crumbs.getByRole('button', { name: /find a project/ }).click()
      await expect(finder.locator(`a[href="/projects/${key}?tool=tasks"]`)).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20_000 })
    await expect(finder.getByRole('link', { name: 'All projects →' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(finder).toHaveCount(0)
    await expect(page).toHaveURL(at('/space?tool=tasks'))
    await crumbs.getByRole('button', { name: /find a project/ }).click()
    await finder.locator(`a[href="/projects/${key}?tool=tasks"]`).click()
    await expect(page).toHaveURL(at(`/projects/${key}?tool=tasks`))
    await expect(page.getByTestId('place-menu')).toBeVisible()
  })

  test('Home shows no panel and is the place lit; going back to a place docks its panel again; Chat is the right rail’s (P1, L4) @SC-1021', async ({ page }) => {
    await page.goto('/space?tool=tasks')
    await expect(page.getByTestId('place-menu')).toHaveAttribute('data-mode', 'docked')
    await expect(rail(page).getByRole('link', { name: 'Chat', exact: true })).toHaveCount(0)
    for (const [name, url] of [['Home', /\/(\?|$)/]] as const) {
      await rail(page).getByRole('link', { name: new RegExp(`^${name}`) }).click()
      await expect(page).toHaveURL(url)
      await expect(page.getByTestId('place-menu')).toHaveCount(0)
      await expect(rail(page).getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page')
      await expect(rail(page).getByRole('link', { name: 'Spaces', exact: true })).not.toHaveAttribute('aria-current', 'page')
    }
    await rail(page).getByRole('link', { name: 'Spaces', exact: true }).click()
    await expect(page.getByTestId('place-menu')).toHaveAttribute('data-slot-place', 'spaces')
    await expect(page.getByTestId('place-menu')).toHaveAttribute('data-mode', 'docked')
  })
})

test.describe('a place’s menu on a medium window (1024–1279)', () => {
  test.use({ viewport: { width: 1100, height: 800 } })

  test('no icon-width menu: panels only float, keep-open unavailable with its reason; the rail stays slim (P13, P18) @SC-1022', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/space?tool=boards')
    await expect(spaceMenu(page)).toHaveCount(0)
    expect((await rail(page).boundingBox())!.width).toBeLessThan(100)
    await rail(page).getByRole('link', { name: 'Spaces', exact: true }).hover()
    await expect(spaceMenu(page)).toHaveAttribute('data-mode', 'floating')
    const boards = sections(page).getByRole('link', { name: /^Boards/ })
    await expect(boards).toHaveAttribute('aria-current', 'page')
    await expect(boards).toContainText('Boards')
    expect((await spaceMenu(page).boundingBox())!.width).toBe(224)
    await expect(spaceMenu(page).getByRole('button', { name: 'Keep the panel open' })).toHaveAttribute('aria-disabled', 'true')
  })
})

test.describe('a place on a phone', () => {
  test.use({ viewport: { width: 375, height: 800 } })

  test('☰ opens the one drawer on the places; a place’s row opens its menu as the second layer, ‹ back returns (L14) @SC-1022', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.goto('/space?tool=boards')
    const header = page.getByTestId('mobile-header')
    await header.getByRole('button', { name: 'Open menu' }).click()
    await expect(rail(page).getByRole('link', { name: 'Home' })).toBeInViewport()
    await expect(sections(page)).toHaveCount(0)
    await rail(page).getByRole('button', { name: 'Spaces', exact: true }).click()
    await expect(sections(page).getByRole('link', { name: /^Boards/ })).toHaveAttribute('aria-current', 'page')
    await expect(spaceMenu(page).getByTestId('keep-open')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(sections(page)).toHaveCount(0)
    await expect(rail(page).getByRole('link', { name: 'Home' })).toBeInViewport()
  })

  test('inside a project: ☰ on a section, the section over the project’s name, and the project’s menu in the one drawer from the ⋯, Find a project replacing it @SC-1022 @SC-1043', async ({ page }) => {
    await signIn(page, ADMIN)
    const key = await memberProjectKey(page)
    await page.goto(`/projects/${key}?tool=boards`)
    const header = page.getByTestId('mobile-header')
    // A project's section is a place of its own on the phone: ☰ opens the main drawer; ‹ Back is for sub-pages.
    await expect(header.getByRole('button', { name: /^Open menu/ })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Back' })).toHaveCount(0)
    await expect(header).toContainText('Boards')
    await header.getByRole('button', { name: 'Actions for this screen' }).click()
    await page.getByRole('menuitem', { name: / menu ›$/ }).click()
    const drawer = rail(page).getByRole('navigation', { name: / menu$/ })
    await expect(drawer.getByRole('link', { name: /^Boards/ })).toHaveAttribute('aria-current', 'page')
    await drawer.getByRole('link', { name: /^Tasks/ }).click()
    await expect(page).toHaveURL(at(`/projects/${key}?tool=tasks`))
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
    await header.getByRole('button', { name: 'Actions for this screen' }).click()
    await page.getByRole('menuitem', { name: / menu ›$/ }).click()
    await drawer.getByRole('button', { name: /find a project/ }).click()
    const finder = rail(page).getByRole('group', { name: 'Find a project' })
    await expect(finder.getByRole('link', { name: 'All projects →' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByTestId('nav-drawer-backdrop').click({ position: { x: 350, y: 400 } })
    await expect(page.getByTestId('nav-drawer-backdrop')).toHaveCount(0)
    await expect(page).toHaveURL(at(`/projects/${key}?tool=tasks`))
  })
})
