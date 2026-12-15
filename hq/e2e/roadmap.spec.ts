import { test, expect, type Page } from '@playwright/test'
import { ADMIN, MEMBER, signIn } from './fixtures/auth'
import { generalSpaceId } from './fixtures/generalSpace'
import { signedIn, type Operation } from './fixtures/spacesSample.mjs'

/**
 * The roadmap and a milestone, as a person follows them: Roadmap on the rail, a milestone added, a card dragged to it.
 * The two projects are made for the run, through hq: a bakery the seeded admin runs and the seeded operator only views,
 * and the vans beside it, which only the operator is in.
 */
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1440, height: 900 } })

const letters = () => Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const run = letters().toLowerCase()
const BAKERY = { key: `B${letters()}`, name: `Bakery ${run}` }
const VANS = { key: `V${letters()}`, name: `Vans ${run}` }

type Made = { id: string; number: number }
let operator: Operation, admin: Operation
/** The name the operator goes by. */
let driverName: string
let opening: Made, oven: Made

const section = (page: Page, name: string) => page.getByRole('region', { name })
const panel = (page: Page) => page.getByRole('navigation', { name: 'Roadmap menu' })
const asOperator = (page: Page) => signIn(page, MEMBER)
const asAdmin = (page: Page) => signIn(page, ADMIN)

test.beforeAll(async () => {
  test.setTimeout(120_000)
  operator = await signedIn(MEMBER.username, MEMBER.password)
  admin = await signedIn(ADMIN.username, ADMIN.password)
  const spaceId = await generalSpaceId()
  const { people } = await admin<{ people: { id: string; name: string }[] }>('get-org-people-to-choose', { search: 'operator' })
  const driver = people.find(p => /operator/i.test(p.name))!
  const bakery = await admin<{ id: string }>('create-project', { ...BAKERY, spaceId, accessLevel: 'PRIVATE' })
  await admin('add-project-member', { projectId: bakery.id, userId: driver.id, role: 'VIEWER' })
  // Made by the admin, as General's are, and left to the operator alone.
  const vans = await admin<{ id: string }>('create-project', { ...VANS, spaceId, accessLevel: 'PRIVATE' })
  await admin('add-project-member', { projectId: vans.id, userId: driver.id, role: 'ADMIN' })
  await admin('leave-project', { projectId: vans.id })
  opening = await admin<Made>('create-milestone', { projectId: bakery.id, name: 'Second shop opens', date: '2031-05-04' })
  oven = await admin<Made>('create-task', { projectId: bakery.id, title: 'Buy a second oven', milestoneId: opening.id })
  await operator('create-task', { projectId: vans.id, title: 'Plan the new round', milestoneId: opening.id })
  const hidden = await admin<{ addedBy: { name: string }[] }>('get-milestone-out-of-sight', { milestoneId: opening.id })
  driverName = hidden.addedBy[0]!.name
})

test('Roadmap on the rail shows every project’s, and its panel one project’s', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Roadmap' }).click()
  await expect(page).toHaveURL(/\/roadmap$/)
  await expect(section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ })).toBeVisible()
  await panel(page).getByRole('link', { name: BAKERY.name }).click()
  await expect(page).toHaveURL(new RegExp(`/roadmap\\?project=${BAKERY.key}$`))
  await expect(panel(page).getByRole('link', { name: BAKERY.name })).toHaveAttribute('aria-current', 'page')
})

test('what is in a project they can’t see is a number, which says who added it and takes it off', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/roadmap?project=${BAKERY.key}`)
  await expect(page.getByText('Plan the new round')).toHaveCount(0)
  await section(page, 'Second shop opens').getByRole('button', { name: "1 in a project you can't see" }).click()
  const dialog = page.getByRole('dialog', { name: "1 in a project you can't see" })
  await expect(dialog.getByText(`${driverName} added 1`)).toBeVisible()
  await dialog.getByRole('button', { name: /^Remove/ }).click()
  await page.getByRole('dialog', { name: `Remove what ${driverName} added?` }).getByRole('button', { name: 'Remove' }).click()
  await expect(section(page, 'Second shop opens').getByRole('button', { name: /you can't see/ })).toHaveCount(0)
})

test('a milestone is added in a project’s own Roadmap, and a card dragged to it stays there', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await page.getByRole('button', { name: 'Add milestone' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add milestone' })
  await expect(dialog.getByLabel('Project')).toHaveCount(0)
  await dialog.getByLabel('Name').fill('Summer fair')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(section(page, 'Summer fair').getByText('Nothing in it yet.')).toBeVisible()
  await section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ }).dragTo(section(page, 'Summer fair'))
  await expect(section(page, 'Summer fair').getByRole('link', { name: /Buy a second oven/ })).toBeVisible()
  await page.reload()
  await expect(section(page, 'Summer fair').getByRole('link', { name: /Buy a second oven/ })).toBeVisible()
  await admin('update-task-plan', { taskId: oven.id, milestoneId: opening.id })
})

test('a Viewer sees the plan and changes nothing of it', async ({ page }) => {
  await asOperator(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  const card = section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ })
  await expect(card).toHaveAttribute('draggable', 'false')
  await expect(page.getByRole('button', { name: 'Add milestone' })).toHaveCount(0)
})

test('Flow draws what waits on what: a press lights it, another opens it', async ({ page }) => {
  const bakery = await admin<{ id: string }>('get-project-by-key', { key: BAKERY.key })
  const wiring = await admin<Made>('create-task', { projectId: bakery.id, title: 'Rewire the kitchen', milestoneId: opening.id })
  await admin('add-task-blocker', { taskId: oven.id, blockedById: wiring.id })
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await page.getByRole('tab', { name: 'Flow' }).click()
  await expect(page).toHaveURL(/view=flow/)
  const card = section(page, 'Second shop opens').getByRole('button', { name: /Buy a second oven/ })
  await expect(card).toHaveAccessibleDescription('Waits on Rewire the kitchen.')
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await card.click()
  await expect(page).toHaveURL(new RegExp(`/tasks/${BAKERY.key}-${oven.number}$`))
})

test('someone else’s change of a milestone arrives on the page that is open', async ({ page }) => {
  await asOperator(page)
  await page.goto(`/milestones/${BAKERY.key}-${opening.number}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Second shop opens' })).toBeVisible()
  // The page has joined its project's room once the answer that names the project is drawn. Sooner than it reads again by itself.
  await page.waitForTimeout(1000)
  await admin('update-milestone', { milestoneId: opening.id, name: 'Second shop opens early' })
  await expect(page.getByRole('heading', { level: 1, name: 'Second shop opens early' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('renamed it')
  await admin('update-milestone', { milestoneId: opening.id, name: 'Second shop opens' })
})

test('a milestone’s key at a task’s address opens the milestone', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/tasks/${BAKERY.key}-${opening.number}`)
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${opening.number}$`))
  await page.goto(`/tasks/${BAKERY.key}-99999`)
  await expect(page.getByText('This task doesn’t exist any more')).toBeVisible()
})

test('a milestone’s page: renamed, released, which asks first, then reopened and deleted', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await section(page, 'Second shop opens').getByRole('link', { name: 'Second shop opens' }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${opening.number}$`))
  await page.getByRole('button', { name: 'Name: Second shop opens. Edit' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('The second shop')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('The second shop')
  await page.getByRole('button', { name: 'Release', exact: true }).click()
  const ask = page.getByRole('dialog', { name: 'Release The second shop?' })
  await expect(ask.getByText('0 of 2 tasks are done. They stay as they are.')).toBeVisible()
  await ask.getByRole('button', { name: 'Release' }).click()
  await expect(page.getByLabel('Date', { exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('You released it')
  await page.getByRole('button', { name: 'Reopen' }).click()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  await page.getByRole('dialog', { name: 'Delete The second shop?' }).getByRole('button', { name: 'Delete milestone' }).click()
  await expect(page).toHaveURL(new RegExp(`/projects/${BAKERY.key}\\?tool=roadmap$`))
  await expect(section(page, 'The second shop')).toHaveCount(0)
})

test('a milestone they can’t see reads as one that isn’t there', async ({ page }) => {
  const vans = await operator<{ id: string }>('get-project-by-key', { key: VANS.key })
  const hidden = await operator<Made>('create-milestone', { projectId: vans.id, name: 'New round starts' })
  await asAdmin(page)
  for (const number of [hidden.number, 99999]) {
    await page.goto(`/milestones/${VANS.key}-${number}`)
    await expect(page.getByText('This milestone doesn’t exist, or you can’t see it.')).toBeVisible()
  }
  await expect(page.getByText('New round starts')).toHaveCount(0)
})
