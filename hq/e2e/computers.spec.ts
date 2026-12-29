import { test, expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER, callOperation, sessionToken } from './fixtures/auth'
import { memberProjectKey } from './fixtures/memberProject'

/**
 * A project's Computers and the organisation's settings for them. The test stack's site runs its containers with Docker,
 * so it can run none: what a project with some sees is answered here in hq's place.
 */

test.use({ viewport: { width: 1280, height: 800 } })
test.describe.configure({ mode: 'serial' })

const MINUTE = 60_000
const at = (fromNow: number) => new Date(Date.now() + fromNow).toISOString()
const some = { place: null, shortOfMemory: false, since: at(-42 * MINUTE), forPerson: 'ana', byAgent: null, users: [], apps: [], environment: null, releasedAt: null, problem: null }

/** superjson's own form: which values are dates is said beside them. */
async function shows(page: Page, said: { environments?: string[]; computers?: object[]; ended?: object[]; on?: boolean; mayEndAnyway?: boolean }) {
  const json = { on: true, most: 3, mayWork: true, mayEndAnyway: true, environments: [], computers: [], ended: [], ...said }
  const values: Record<string, string[]> = {}
  json.computers.forEach((c, i) => { for (const k of ['since', 'releasedAt']) if ((c as Record<string, unknown>)[k]) values[`computers.${i}.${k}`] = ['Date'] })
  json.ended.forEach((_, i) => { values[`ended.${i}.at`] = ['Date'] })
  await page.route('**/operations/get-project-computers', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json, meta: { values } }) }))
  await page.route('**/operations/get-computers-here', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: { here: 'full' } }) }))
}

async function setComputers(page: Page, on: boolean) {
  const answer = await callOperation(page, 'update-computer-settings', await sessionToken(page), { on, perProject: 1, idleMinutes: 60, memoryGb: 4 })
  expect(answer.status()).toBe(200)
}

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage()
  await signIn(page, ADMIN)
  await setComputers(page, false)
  await page.close()
})

test('an administrator turns them on and says how many and how long; a wrong number is refused with why @SC-2647', async ({ page }) => {
  await signIn(page, ADMIN)
  await setComputers(page, false)
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Computers' }).first().click()
  const on = page.getByRole('switch', { name: 'Projects may have Computers' })
  await expect(on).not.toBeChecked()
  await on.click()
  await page.getByLabel('At once in a project').fill('2')
  await page.getByLabel('Release when unused for (minutes)').fill('5')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('15 minutes unused at the soonest')).toBeVisible()
  await page.getByLabel('Release when unused for (minutes)').fill('30')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled()
  await page.reload()
  await expect(on).toBeChecked()
  await expect(page.getByLabel('Release when unused for (minutes)')).toHaveValue('30')
})

test('the settings are for administrators @SC-2647', async ({ page }) => {
  await signIn(page, MEMBER)
  await page.goto('/admin/settings/computers')
  await expect(page.getByRole('status').filter({ hasText: 'Admins only' })).toBeVisible()
})

test('a project whose site can run none says so, and why none can be started @SC-2647', async ({ page }) => {
  await signIn(page, ADMIN)
  await setComputers(page, true)
  await page.goto(`/projects/${await memberProjectKey(page)}?tool=computers`)
  await expect(page.getByText("Computers aren't available yet.")).toBeVisible()
  await page.getByRole('button', { name: 'Start a Computer' }).click({ force: true })
  await expect(page.getByRole('dialog')).toContainText("None of this project's site's machines can run them")
})

test('each is shown with its state and what may be done about it @SC-2647', async ({ page }) => {
  await signIn(page, ADMIN)
  await shows(page, {
    computers: [
      { ...some, id: 'a', state: 'RUNNING' },
      { ...some, id: 'b', state: 'RUNNING', releasedAt: at(8 * MINUTE), byAgent: 'Kernel' },
      { ...some, id: 'c', state: 'WAITING', place: 2 },
      { ...some, id: 'd', state: 'ENDING', problem: 'shop: the push was refused.' },
    ],
    ended: [{ id: 'e', at: at(-90 * MINUTE), why: 'idle', by: null, saved: [{ folder: 'shop', branch: 'checkout' }] }],
  })
  await page.goto(`/projects/${await memberProjectKey(page)}?tool=computers`)
  const row = (n: number) => page.getByRole('listitem').filter({ hasText: `Computer ${n}` }).last()
  await expect(row(1)).toContainText('Running 42')
  await expect(row(2)).toContainText("ana's agent Kernel")
  await expect(row(2)).toContainText('Nobody is using it')
  await expect(row(2).getByRole('button', { name: 'Keep it' })).toBeVisible()
  await expect(row(3)).toContainText('It is 2nd in line')
  await expect(row(3).getByRole('button', { name: 'Leave the line' })).toBeVisible()
  await expect(row(4)).toContainText("Couldn't save your work")
  await expect(page.getByText('Its work is on the branch checkout.')).toBeVisible()

  await row(4).getByRole('button', { name: 'Release anyway' }).click()
  const lost = page.getByRole('dialog', { name: 'Release Computer 4 without its work?' })
  await expect(lost).toContainText('lost for good')
  await lost.getByRole('button', { name: 'Cancel' }).click()

  await page.setViewportSize({ width: 375, height: 812 })
  await expect(row(2).getByRole('button', { name: 'Keep it' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('starting one asks which environment when there are several, and each says its own @SC-2647', async ({ page }) => {
  await signIn(page, ADMIN)
  await shows(page, { environments: ['Development', 'Staging'], computers: [{ ...some, id: 'a', state: 'RUNNING', environment: { name: 'Staging', since: 'changed' } }] })
  let asked: unknown
  await page.route('**/operations/start-computer', r => { asked = r.request().postDataJSON().json; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: { id: 'b' } }) }) })
  await page.route('**/operations/get-computers-here', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: { here: 'yes' } }) }))
  await page.goto(`/projects/${await memberProjectKey(page)}?tool=computers`)
  await expect(page.getByText(/^Environment: Staging\. Its secrets or variables have changed/)).toBeVisible()
  await page.getByRole('button', { name: 'Start a Computer' }).click()
  const dialog = page.getByRole('dialog', { name: 'Start a Computer' })
  await dialog.getByLabel('Environment').selectOption('Staging')
  await dialog.getByRole('button', { name: 'Start' }).click()
  await expect(dialog).toBeHidden()
  expect(asked).toMatchObject({ environment: 'Staging' })
})

test('a release that did not happen says so @SC-2647', async ({ page }) => {
  await signIn(page, ADMIN)
  await shows(page, { computers: [{ ...some, id: 'a', state: 'RUNNING' }] })
  await page.route('**/operations/release-computer', r => r.abort())
  await page.goto(`/projects/${await memberProjectKey(page)}?tool=computers`)
  await page.getByRole('button', { name: 'Release', exact: true }).click()
  await page.getByRole('dialog', { name: 'Release Computer 1?' }).getByRole('button', { name: 'Release' }).click()
  await expect(page.getByRole('dialog')).toContainText('HQ did not answer')
})
