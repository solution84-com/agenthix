import { expect, test, type Page } from '@playwright/test'
import { ADMIN, MEMBER, signIn } from './fixtures/auth'
import { projectTheOperatorLoses } from './fixtures/panelSlot'

// An address with nothing at it: an unknown page, signed in and out, and a record that is not there or not the person's.
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

test.describe('an address with no page @SC-1937', () => {
  test('signed in, says so in the usual frame, and goes Home', async ({ page }) => {
    await signIn(page, ADMIN)
    for (const address of ['/projects/QR/tasks/QR-2', '/admin/automation', '/org/nonsense', '/no-such-page']) {
      await page.goto(address)
      await expect(heading(page, 'There is no page here')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Not found')
    }
    await page.getByRole('link', { name: 'Go to Home' }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('signed out, says the same with the way to sign in', async ({ page }) => {
    await page.goto('/no-such-page')
    await expect(heading(page, 'There is no page here')).toBeVisible()
    await page.getByRole('link', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test("takes nothing from the sign-in page or the built files", async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('textbox', { name: 'Username' })).toBeVisible()
    const picture = await page.request.get('/favicon.svg')
    expect(picture.headers()['content-type']).toContain('image/svg')
  })
})

test('a project the person lost and one that never was read the same @SC-1937 @SC-396', async ({ page }) => {
  const lost = await projectTheOperatorLoses(page)
  await lost.remove()
  await signIn(page, MEMBER)
  const said = async (key: string) => {
    await page.goto(`/projects/${key}`)
    await expect(heading(page, `There is no project ${key} here`)).toBeVisible()
    return (await page.getByTestId('not-found').innerText()).replaceAll(key, 'KEY')
  }
  expect(await said(lost.key)).toBe(await said('ZZNONE'))
})
