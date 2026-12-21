import { test, expect } from '@playwright/test'
import { at } from './fixtures/address'
import {
  PEOPLE, makePerson, sampleDatabase, seedSpacesSample, signedIn, type Operation, type SampleDb,
} from './fixtures/spacesSample.mjs'
import { as, type Who } from './fixtures/spacesPeople'

/**
 * Spaces' changes (spaces-screens.md), on the sample organisation Fernhill (fixtures/spacesSample.mjs, loaded here
 * and kept): New space, New project in Finance, People's last-admin refusal, Close and Reopen, Move with its preview,
 * the take-over, and Remove with a project its person is the last admin of. What a test changes it makes itself first,
 * named for the run, so a rerun of one test finds the sample as it was. Finding a space and Finance as each person
 * sees it are in spaces.spec.ts.
 */

test.describe.configure({ mode: 'serial' })
// A space's menu is its docked panel, which needs room beside an open dock: at 1280 px with the dock open it floats
// (panel-slot.md P14, T9), so these run at 1440 px; a test that needs another window sets its own.
test.use({ viewport: { width: 1440, height: 900 } })

const letters = (n: number, upper = true) => Array.from({ length: n }, () => String.fromCharCode((upper ? 65 : 97) + Math.floor(Math.random() * 26))).join('')
const run = letters(4, false)

let db: SampleDb
let ids: Awaited<ReturnType<typeof seedSpacesSample>>
const op: Partial<Record<Who, Operation>> = {}
const opAs = async (who: Who) => (op[who] ??= await signedIn(PEOPLE[who].username))

/** A project made for one test, through hq, by a person who may make it there. */
async function projectFor(who: Who, space: 'shop' | 'finance', name: string, accessLevel: 'PRIVATE' | 'SPACE' | 'OPEN') {
  const key = letters(6)
  await (await opAs(who))('create-project', { name, key, spaceId: ids.spaces[space], accessLevel })
  return { key, name }
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  ids = await seedSpacesSample()
  db = await sampleDatabase()
})

test.afterAll(async () => { await db?.$disconnect() })

test.describe('making spaces and projects', () => {
  test('New space: an org admin names it and its admin, and lands on its empty Overview @SC-2303', async ({ page }) => {
    const name = `Audit committee ${run}`
    await as(page, 'robin')
    await page.goto('/spaces')
    await page.getByRole('button', { name: 'New space' }).click()
    const dialog = page.getByRole('dialog', { name: 'New space' })
    await dialog.getByLabel('Name', { exact: true }).fill(name)
    await dialog.getByLabel('Find an admin').fill('Priya')
    await dialog.getByRole('list', { name: 'People' }).getByRole('button', { name: /^Priya$/ }).click()
    await dialog.getByRole('button', { name: 'Create space' }).click()
    await expect(page).toHaveURL(at(`/spaces/audit-committee-${run}`))
    await expect(page.getByRole('heading', { name })).toBeVisible()
  })

  for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    test(`New space on a ${size.width}×${size.height} window: an admin picked from the list with nothing typed, and Create space in view (design review C1) @SC-2303`, async ({ page }) => {
      const name = `Short window ${size.width} ${run}`
      await page.setViewportSize(size)
      await as(page, 'robin')
      await page.goto('/spaces')
      await page.getByRole('button', { name: 'New space' }).click()
      const dialog = page.getByRole('dialog', { name: 'New space' })
      await dialog.getByLabel('Name', { exact: true }).fill(name)
      await dialog.getByRole('list', { name: 'People' }).getByRole('button', { name: /^Priya$/ }).click()
      const create = dialog.getByRole('button', { name: 'Create space' })
      await expect(create).toBeInViewport()
      await create.click()
      await expect(page).toHaveURL(at(`/spaces/short-window-${size.width}-${run}`))
    })
  }

  test("New project in Finance: Sam's dialog starts on Finance, and the project is made there, open to Finance @SC-2307", async ({ page }) => {
    const name = `Vendor review ${run}`
    await as(page, 'sam')
    await page.goto('/spaces/finance/projects')
    await page.getByRole('button', { name: 'New project' }).click()
    const dialog = page.getByRole('dialog', { name: 'New project' })
    await expect(dialog.getByLabel('Space', { exact: true }).locator('option:checked')).toHaveText('Finance')
    await dialog.getByLabel('Name', { exact: true }).fill(name)
    await dialog.getByRole('radio', { name: /^Everyone in Finance/ }).check()
    await dialog.getByRole('button', { name: 'Create project' }).click()
    await expect(page).toHaveURL(/\/projects\/[A-Z]{2,6}/)
    const key = new URL(page.url()).pathname.split('/')[2]
    const made = await db.project.findUnique({ where: { key } })
    expect(made?.spaceId).toBe(ids.spaces.finance)
    expect(made?.accessLevel).toBe('SPACE')
  })
})

test.describe('New project when its opener stops being the space admin (usability review 2, finding 1)', () => {
  test("Sam's open dialog stays, keeps what he typed and says why Create is refused, when Priya makes him a member @SC-2307 @SC-2321", async ({ page }) => {
    const space = await (await opAs('robin'))<{ id: string; key: string }>('create-space', {
      name: `Stale tab ${run}`, key: `stale-${run}`, adminIds: [ids.people.sam, ids.people.priya],
    })
    await as(page, 'sam')
    await page.goto(`/spaces/stale-${run}/projects`)
    await page.getByRole('button', { name: 'New project' }).click()
    const dialog = page.getByRole('dialog', { name: 'New project' })
    await dialog.getByLabel('Name', { exact: true }).fill(`Never made ${run}`)
    await (await opAs('priya'))('set-space-member-role', { spaceId: space.id, userId: ids.people.sam, role: 'MEMBER' })
    // What coming back to the tab does: every standing read is asked again.
    await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')) })
    await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue(`Never made ${run}`)
    await expect(dialog.getByText(`Only Stale tab ${run}'s admins create its projects.`, { exact: false }).first()).toBeVisible()
    const create = dialog.getByRole('button', { name: 'Create project' })
    await expect(create).toHaveAttribute('aria-disabled', 'true')
    // A refused control is still pressed; Playwright waits for an enabled one unless told.
    await create.click({ force: true })
    await expect(page.getByRole('dialog', { name: `No project was made in Stale tab ${run}` })).toBeVisible()
    const listed = await (await opAs('sam'))<Array<{ name: string }>>('get-projects', undefined)
    expect(listed.map(p => p.name)).not.toContain(`Never made ${run}`)
  })
})

test.describe('changing a space and its projects', () => {
  test("People: Leadership's last admin can't be made a member, and the page says why (N16) @SC-2305", async ({ page }) => {
    await as(page, 'robin')
    await page.goto('/spaces/leadership/people')
    const robin = page.getByTestId('space-person').filter({ hasText: 'Robin' })
    const demote = robin.getByRole('button', { name: 'Make member' })
    await expect(demote).toHaveAttribute('aria-disabled', 'true')
    await expect(demote).toHaveAccessibleDescription('Leadership needs at least one admin. Make someone else an admin first.')
    // A refused control is aria-disabled, which Playwright waits on; pressing it still says why.
    await demote.click({ force: true })
    await expect(page.getByTestId('attention-text')).toHaveText('Leadership needs at least one admin. Make someone else an admin first. Nothing was changed.')
  })

  test('Close and Reopen: the confirm, the closed line naming Sam, and Reopen from it @SC-2314 @SC-2316', async ({ page }) => {
    const project = await projectFor('sam', 'finance', `Quarter close ${run}`, 'OPEN')
    await as(page, 'sam')
    await page.goto(`/projects/${project.key}/settings`)
    await page.getByRole('button', { name: 'Close project…' }).click()
    await page.getByRole('dialog', { name: `Close ${project.name}?` }).getByRole('button', { name: 'Close project' }).click()
    const closed = page.getByRole('status', { name: 'Closed' })
    await expect(closed).toContainText(/^Closed on .+ by Sam\. Everything is kept and read-only\./)
    await closed.getByRole('button', { name: 'Reopen' }).click()
    await expect(closed).toHaveCount(0)
    expect((await db.project.findUnique({ where: { key: project.key } }))?.closedAt).toBeNull()
  })

  test('To Jo, not in it, a closed project says it is closed without naming who, and offers no way in (adr-0232) @SC-2316', async ({ page }) => {
    const project = await projectFor('sam', 'finance', `Year end ${run}`, 'OPEN')
    await db.project.update({ where: { key: project.key }, data: { closedAt: new Date() } })
    await as(page, 'jo')
    await page.goto(`/projects/${project.key}`)
    const closed = page.getByRole('status', { name: 'Closed' })
    await expect(closed).toContainText(/^Closed on [^.]+\. Everything is kept and read-only\./)
    await expect(closed).not.toContainText('Sam')
    // The project as its Viewer has it: its Overview, with nobody to ask while nobody can be added.
    await expect(page.getByTestId('overview-body')).toBeVisible()
    await expect(page.getByTestId('not-added')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /join/i })).toHaveCount(0)
    await db.project.update({ where: { key: project.key }, data: { closedAt: null } })
    await page.reload()
    await expect(page.getByTestId('not-added')).toContainText('You can see its tasks. To do the work, ask one of its admins to add you.')
    await page.getByRole('button', { name: 'one of its admins' }).click()
    await expect(page.getByTestId('not-added')).toContainText('Its admin is Sam.')
  })

  test("Move from Shop's Projects list: the preview, then the project is in Finance (S20, S21) @SC-2317", async ({ page }) => {
    const project = await projectFor('alex', 'shop', `Pop-up stall ${run}`, 'SPACE')
    await as(page, 'robin')
    await page.goto('/spaces/shop/projects')
    await page.getByRole('button', { name: `Move ${project.name} to another space…` }).click()
    const dialog = page.getByRole('dialog', { name: `Move ${project.name} to another space` })
    await dialog.getByLabel('Move to').selectOption({ label: 'Finance' })
    const preview = dialog.getByRole('region', { name: 'What changes' })
    await expect(preview).toContainText('in Finance will see its tasks and can comment')
    await expect(preview).toContainText('in Shop will stop seeing it')
    await expect(preview).toContainText('Its admins are told it moved.')
    await dialog.getByRole('button', { name: 'Move to Finance' }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(async () => (await db.project.findUnique({ where: { key: project.key } }))?.spaceId).toBe(ids.spaces.finance)
  })

  test('Take over: Robin becomes the admin of a private Finance project he is not in, and it opens @SC-2318', async ({ page }) => {
    const project = await projectFor('sam', 'finance', `Pay review ${run}`, 'PRIVATE')
    await as(page, 'robin')
    await page.goto('/spaces/finance/projects')
    await page.getByRole('article', { name: project.name }).getByRole('button', { name: 'Take over administration…' }).click()
    await page.getByRole('dialog', { name: `Take over ${project.name}?` }).getByRole('button', { name: 'Take over' }).click()
    await expect(page).toHaveURL(at(`/projects/${project.key}`))
    const made = await db.project.findUnique({ where: { key: project.key } })
    expect((await db.projectMember.findUnique({ where: { projectId_userId: { projectId: made!.id, userId: ids.people.robin } } }))?.role).toBe('ADMIN')
  })

  test("Take over that fails, from the project's facts page: the failure stays on screen with Try again (usability round 1) @SC-2318", async ({ page }) => {
    const project = await projectFor('sam', 'finance', `Pay audit ${run}`, 'PRIVATE')
    await as(page, 'robin')
    await page.route('**/operations/take-over-project', (r) => r.abort())
    await page.goto(`/projects/${project.key}`)
    await page.getByRole('button', { name: 'Take over administration…' }).click()
    await page.getByRole('dialog', { name: `Take over ${project.name}?` }).getByRole('button', { name: 'Take over' }).click()
    const failed = page.getByRole('dialog', { name: `You did not take over ${project.name}` })
    await expect(failed).toBeVisible()
    await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible()
    // Still there once the page has read the project again after the failed press.
    await page.waitForTimeout(1500)
    await expect(failed).toBeVisible()
    const made = await db.project.findUnique({ where: { key: project.key } })
    expect(await db.projectMember.findUnique({ where: { projectId_userId: { projectId: made!.id, userId: ids.people.robin } } })).toBeNull()
  })

  test('Remove someone who is the last admin of a private project: it is named, and Robin becomes its admin (S9d) @SC-2319', async ({ page }) => {
    const lee = { username: `fernhill-lee-${run}`, name: `Lee ${run}`, role: 'MEMBER' as const }
    const leeId = await makePerson(lee)
    // A space of its own, so Finance's admins stay Sam and Priya whatever becomes of this test.
    const space = await (await opAs('robin'))<{ id: string }>('create-space', { name: `Payroll ${run}`, key: `payroll-${run}`, adminIds: [leeId] })
    const key = letters(6)
    const name = `Payroll check ${run}`
    await (await signedIn(lee.username))('create-project', { name, key, spaceId: space.id, accessLevel: 'PRIVATE' })

    await as(page, 'robin')
    await page.goto(`/admin/people/${leeId}/remove`)
    const next = page.getByRole('region', { name: 'Next admins' })
    await expect(next).toContainText(name)
    await expect(next).toContainText('You become the admin of it, and its members are told.')
    await page.getByRole('button', { name: `Remove ${lee.name}` }).click()
    await expect(page).toHaveURL(at(`/admin/people/${leeId}`))
    expect((await db.user.findUnique({ where: { id: leeId } }))?.deactivatedAt).not.toBeNull()
    const project = await db.project.findUnique({ where: { key } })
    expect((await db.projectMember.findUnique({ where: { projectId_userId: { projectId: project!.id, userId: ids.people.robin } } }))?.role).toBe('ADMIN')
  })
})
