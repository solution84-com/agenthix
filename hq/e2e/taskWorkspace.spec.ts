import { test, expect } from '@playwright/test'
import { signIn, ADMIN } from './fixtures/auth'

/**
 * A new task's Code workspace on the task form (tasks.md T3a): it starts at None, and the form says what the choice
 * means. The project is any the e2e
 * administrator may work in (E2E_PROJECT_KEY); its workspaces are answered here, and nothing is created.
 */
const PROJECT_KEY = process.env.E2E_PROJECT_KEY

test.describe("the task form's Code workspace", () => {
  test.skip(!PROJECT_KEY, 'needs a project: set E2E_PROJECT_KEY')

  test('starts at None, and says what to choose and what choosing it means', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.route('**/operations/get-task-workspaces', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: {
      current: null, workspaces: [{ id: 'w-docs', name: 'docs', git: false }, { id: 'w-shop', name: 'shop-app', git: true }],
    } }) }))
    await page.goto(`/projects/${PROJECT_KEY}/tasks/new`)
    const field = page.getByRole('combobox', { name: 'Code workspace' })
    await expect(field).toHaveValue('')
    await expect(page.getByTestId('task-workspace-hint')).toContainText('If this task changes code, choose shop-app.')
    await field.selectOption('w-shop')
    await expect(page.getByTestId('task-workspace-hint')).toContainText('Its runs work on a branch of their own, which you merge into main.')
  })
})

test.describe('the New task form scrolled to its end', () => {
  test.skip(!PROJECT_KEY, 'needs a project: set E2E_PROJECT_KEY')

  test('leaves its padding under the last field', async ({ page }) => {
    await signIn(page, ADMIN)
    await page.setViewportSize({ width: 1440, height: 820 })
    await page.goto(`/projects/${PROJECT_KEY}/tasks/new`)
    const gap = await page.locator('fieldset').evaluate((box) => {
      box.scrollTop = box.scrollHeight
      let lowest = 0
      for (const el of box.querySelectorAll('aside, aside *')) lowest = Math.max(lowest, el.getBoundingClientRect().bottom)
      return box.getBoundingClientRect().bottom - lowest
    })
    // The fieldset's own padding: the aside once overflowed its grid and lost it.
    expect(gap).toBeGreaterThanOrEqual(16)
  })
})
