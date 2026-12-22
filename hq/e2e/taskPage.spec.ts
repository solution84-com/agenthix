import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'

/**
 * A task's page opens and draws without an error (tasks.md T1 to T3): the project's first task opens with its title, its
 * tabs Comments, Activity, Runs and Files, and Runs opens when chosen; its type and status are in the Details, and ⋯, at
 * their top, moves it in the project's order. New task picks a type and starts in Backlog. The
 * project is any the e2e administrator may work in (E2E_PROJECT_KEY); nothing is created or changed.
 */
const PROJECT_KEY = process.env.E2E_PROJECT_KEY
// A <header> inside the page's main region has no landmark role, so it is found by its label.
const headerNamed = (page: Page, name: string) => page.locator(`header[aria-label="${name}"]`)

test.describe("a task's page", () => {
  test.skip(!PROJECT_KEY, 'needs a project: set E2E_PROJECT_KEY')

  test('opens with its tabs, and Runs opens when chosen', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    await signIn(page, ADMIN)
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    test.skip(await page.getByRole('heading', { name: /^There is no task / }).isVisible().catch(() => false), 'needs task 1 in the project')
    const tabs = page.getByRole('tablist', { name: "The task's record" })
    await expect(tabs.getByRole('tab').first()).toHaveText(/^Comments/)
    await expect(tabs.getByRole('tab', { name: /^Comments/ })).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.getByRole('tab', { name: /^Activity/ })).toBeVisible()
    const runs = tabs.getByRole('tab', { name: /^Runs/ })
    if (await runs.count()) {
      await runs.click()
      await expect(runs).toHaveAttribute('aria-selected', 'true')
    }
    expect(errors).toEqual([])
  })

  test('has its type and status in the Details, its actions at their top, and no header bar', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    test.skip(await page.getByRole('heading', { name: /^There is no task / }).isVisible().catch(() => false), 'needs task 1 in the project')
    const details = page.getByRole('complementary', { name: 'Details' })
    await expect(details.getByLabel('Type').locator('option', { hasText: 'Epic' })).toHaveCount(1)
    await expect(details.getByLabel('Status')).toBeEnabled()
    await expect(headerNamed(page, 'Task')).toHaveCount(0)
    await page.getByTestId('task-actions').getByRole('button', { name: 'More actions' }).click()
    await expect(page.getByRole('menuitem', { name: 'Move to top' })).toBeVisible()
  })

  test('on a phone, keeps the actions behind the top bar’s ⋯ and folds the Details into a line', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/tasks/${PROJECT_KEY}-1`)
    test.skip(await page.getByRole('heading', { name: /^There is no task / }).isVisible().catch(() => false), 'needs task 1 in the project')
    const fold = page.getByRole('complementary', { name: 'Details' }).getByRole('button', { name: /^Details/ })
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect((await fold.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(page.getByTestId('task-actions')).toBeHidden()
    await page.getByTestId('mobile-header').getByRole('button', { name: 'Actions for this screen' }).click()
    await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeVisible()
  })

  test('New task picks Task and starts it in its type’s Backlog column, at the top right Create task', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.goto(`/projects/${PROJECT_KEY}/tasks/new`)
    const types = page.getByRole('complementary', { name: 'Details' }).getByLabel('Type')
    await expect(types.locator('option:checked')).toHaveText('Task')
    await expect(page.getByRole('combobox', { name: 'Status' }).locator('option:checked')).toHaveText('Backlog')
    await expect(headerNamed(page, 'New task').getByRole('button', { name: 'Create task' })).toBeDisabled()
  })
})
