import { test, expect, type Page } from '@playwright/test'
import { ADMIN, MEMBER, signIn } from './fixtures/auth'
import { generalSpaceId } from './fixtures/generalSpace'
import { LIVE, subscribed } from './fixtures/waits'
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

/** The roadmap draws the big pieces: a task made for it to show is an epic. */
const epicOf = async (projectId: string) => (await admin<{ id: string; kind: string }[]>('get-task-types', { projectId })).find(t => t.kind === 'EPIC')!.id
const section = (page: Page, name: string) => page.getByRole('region', { name })
const panel = (page: Page) => page.getByRole('navigation', { name: 'Roadmap menu' })
const viewPanel = (page: Page) => page.getByTestId('view-panel')
/** The chat is open at first, and at 1440 px, with the rail's panel too, there is no room for the View panel beside the roadmap. */
/** The pictures are of the screen alone: the chat panel hidden, if it is shown (it opens only when asked). */
const minimiseChat = async (page: Page) => {
  if ((await page.getByTestId('dock').getAttribute('data-position')) !== 'collapsed') await page.keyboard.press('ControlOrMeta+j')
}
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
  oven = await admin<Made>('create-task', { projectId: bakery.id, title: 'Buy a second oven', typeId: await epicOf(bakery.id), milestoneId: opening.id })
  await operator('create-task', { projectId: vans.id, title: 'Plan the new round', milestoneId: opening.id })
  const hidden = await admin<{ addedBy: { name: string }[] }>('get-milestone-out-of-sight', { milestoneId: opening.id })
  driverName = hidden.addedBy[0]!.name
})

test('Roadmap on the rail shows every project’s, and its panel one project’s @SC-2435', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Roadmap' }).click()
  await expect(page).toHaveURL(/\/roadmap(\?|$)/)
  await expect(section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ })).toBeVisible()
  await panel(page).getByRole('searchbox', { name: 'Find a project' }).fill(BAKERY.name.toUpperCase())
  await panel(page).getByRole('link', { name: BAKERY.name }).click()
  await expect(page).toHaveURL(new RegExp(`/roadmap\\?(.*&)?project=${BAKERY.key}(&|$)`))
  await expect(panel(page).getByRole('link', { name: BAKERY.name })).toHaveAttribute('aria-current', 'page')
})

test('what is in a project they can’t see is a number, which says who added it and takes it off @SC-2436', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/roadmap?project=${BAKERY.key}`)
  await expect(page.getByText('Plan the new round')).toHaveCount(0)
  await section(page, 'Second shop opens').getByRole('button', { name: "1 task you can't see" }).click()
  const dialog = page.getByRole('dialog', { name: "1 in a project you can't see" })
  await expect(dialog.getByText(`${driverName} added 1`)).toBeVisible()
  await dialog.getByRole('button', { name: /^Remove/ }).click()
  await page.getByRole('dialog', { name: `Remove what ${driverName} added?` }).getByRole('button', { name: 'Remove' }).click()
  await expect(section(page, 'Second shop opens').getByRole('button', { name: /you can't see/ })).toHaveCount(0)
})

test('a milestone is added in a project’s own Roadmap, and a card dragged to it stays there @SC-2436', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Milestone' }).click()
  const dialog = page.getByRole('dialog', { name: 'New milestone' })
  await expect(dialog.getByLabel('Project')).toHaveCount(0)
  await dialog.getByLabel('Name').fill('Summer fair')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(section(page, 'Summer fair').getByText('Nothing in it yet.')).toBeVisible()
  await section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ }).dragTo(section(page, 'Summer fair'))
  await expect(section(page, 'Summer fair').getByRole('link', { name: /Buy a second oven/ })).toBeVisible()
  await page.reload()
  await expect(section(page, 'Summer fair').getByRole('link', { name: /Buy a second oven/ })).toBeVisible(LIVE)
  await admin('update-task-plan', { taskId: oven.id, milestoneId: opening.id })
})

test('filters and grouping are in the address, hide no milestone’s total, and clear @SC-2471', async ({ page }) => {
  const bakery = await admin<{ id: string }>('get-project-by-key', { key: BAKERY.key })
  await admin('create-task', { projectId: bakery.id, title: 'Sweep the yard', milestoneId: opening.id })
  await asAdmin(page)
  await page.goto(`/roadmap?from=${BAKERY.key}`)
  await minimiseChat(page)
  const opens = section(page, 'Second shop opens')
  await expect(opens.getByRole('link', { name: /Ungrouped tasks/ })).toBeVisible()
  const total = await opens.getByRole('img', { name: /done$/ }).getAttribute('aria-label')
  await page.getByRole('button', { name: 'View · 1' }).click()
  await viewPanel(page).getByRole('button', { name: 'Needs attention: Any' }).click()
  await viewPanel(page).getByRole('checkbox', { name: 'Blocked' }).click()
  await expect(page).toHaveURL(/needs=blocked/)
  await expect(page.getByText('Nothing matches the filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page).not.toHaveURL(/needs|from=/)
  await page.getByRole('tab', { name: 'Date' }).click()
  await expect(page).toHaveURL(/group=date/)
  await expect(opens.getByText(new RegExp(BAKERY.name))).toBeVisible()
  await expect(opens.getByRole('img', { name: total! })).toBeVisible()
})

test('the View panel stays as it was left, takes a whole space and several values, floats without room, and loses nothing of the roadmap @SC-2479 @SC-2480', async ({ page }) => {
  await asAdmin(page)
  await page.goto('/roadmap')
  await page.getByRole('button', { name: 'View', exact: true }).click()
  // The chat panel opens only when asked, so on a fresh browser there is room and the View panel docks at once.
  await minimiseChat(page)
  await expect(viewPanel(page)).toHaveAttribute('data-place', 'docked')
  const find = viewPanel(page).getByRole('searchbox', { name: 'Find a project or space' })
  await find.fill('general')
  await viewPanel(page).getByRole('checkbox', { name: /^General, / }).check()
  await find.fill(BAKERY.name)
  await viewPanel(page).getByRole('checkbox', { name: new RegExp(`^${BAKERY.name}`) }).check()
  await viewPanel(page).getByRole('button', { name: 'Priority: Any' }).click()
  for (const name of ['Medium', 'Low']) await viewPanel(page).getByRole('checkbox', { name }).check()
  await expect(page).toHaveURL(new RegExp(`from=space%3Ageneral&from=${BAKERY.key}&priority=MEDIUM&priority=LOW`))
  await page.reload()
  await minimiseChat(page)
  await expect(viewPanel(page)).toHaveAttribute('data-place', 'docked')
  await expect(viewPanel(page).getByRole('button', { name: 'Priority: Medium, Low' })).toBeVisible()
  await section(page, 'Second shop opens').getByRole('button', { name: 'Fold Second shop opens' }).click()
  await page.setViewportSize({ width: 800, height: 900 })
  await expect(viewPanel(page)).toHaveAttribute('data-place', 'floating')
  await page.getByRole('heading', { name: 'Roadmap', level: 1 }).click()
  await expect(viewPanel(page)).toHaveCount(0)
  await expect(page.getByText(`General and ${BAKERY.name} · Medium or Low priority`)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(viewPanel(page)).toHaveAttribute('data-place', 'docked')
  await expect(page.getByRole('button', { name: 'Open Second shop opens' })).toBeVisible()
  await viewPanel(page).getByRole('button', { name: 'Reset' }).click()
  await expect(page).not.toHaveURL(/from=|priority=/)
})

test('the timeline’s row of months stays in sight as the page is scrolled, with the View panel docked or not @SC-2481', async ({ page }) => {
  await asAdmin(page)
  await page.setViewportSize({ width: 1440, height: 260 })
  for (const at of [`/roadmap?view=timeline`, `/projects/${BAKERY.key}?tool=roadmap&view=timeline`]) {
    await page.goto(at)
    await minimiseChat(page)
    const scroller = page.getByTestId('roadmap-scroller'), months = page.getByTestId('timeline-header')
    for (const docked of [false, true]) {
      if (docked) await page.getByRole('button', { name: 'View', exact: true }).click()
      await expect(months).toBeVisible()
      await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight })
      const [head, box] = [await months.boundingBox(), await scroller.boundingBox()]
      expect(Math.abs(head!.y - box!.y)).toBeLessThan(2)
      await scroller.evaluate((el) => { el.scrollTop = 0 })
    }
    await viewPanel(page).getByRole('button', { name: 'Close' }).click()
  }
})

test('an epic is added on a milestone from the roadmap, and from the milestone’s own page @SC-2469 @SC-2470', async ({ page }) => {
  const bakery = await admin<{ id: string }>('get-project-by-key', { key: BAKERY.key })
  const day = await admin<Made>('create-milestone', { projectId: bakery.id, name: 'Harvest supper' })
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  const supper = section(page, 'Harvest supper')
  await supper.getByRole('button', { name: 'Add to Harvest supper' }).click()
  await supper.getByRole('textbox', { name: 'Add a task' }).fill('Book the band')
  await page.keyboard.press('Enter')
  await expect(supper.getByRole('link', { name: /Book the band/ })).toBeVisible()
  await page.goto(`/milestones/${BAKERY.key}-${day.number}`)
  await page.getByRole('textbox', { name: 'Add a task' }).fill('Borrow the tables')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Tasks' }).getByRole('link', { name: 'Borrow the tables' })).toBeVisible()
  await admin('delete-milestone', { milestoneId: day.id })
})

test('what has no links opens in its place in Flow, and Ungrouped tasks at the milestone’s own list, where they are given a parent @SC-2484 @SC-2485 @SC-2486 @SC-2487 @SC-2489', async ({ page }) => {
  const bakery = await admin<{ id: string }>('get-project-by-key', { key: BAKERY.key }), typeId = await epicOf(bakery.id)
  const day = await admin<Made>('create-milestone', { projectId: bakery.id, name: 'Autumn menu' })
  const make = (title: string, more = {}) => admin<Made>('create-task', { projectId: bakery.id, title, milestoneId: day.id, ...more })
  await make('Choose the soups', { typeId })
  await make('Choose the cakes', { typeId })
  for (const title of ['Print the menus', 'Ask the regulars']) await make(title)
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap&view=flow`)
  await minimiseChat(page)
  const menu = section(page, 'Autumn menu'), show = menu.getByRole('button', { name: 'Show Epics' })
  await show.scrollIntoViewIfNeeded()
  const before = (await show.boundingBox())!
  await show.press('Enter')
  const hide = menu.getByRole('button', { name: 'Hide Epics' })
  await expect(hide).toBeFocused()
  const after = (await hide.boundingBox())!
  expect([Math.abs(after.x - before.x), Math.abs(after.y - before.y)].every(d => d < 1)).toBe(true)
  await expect(menu.getByRole('list', { name: 'Epics', exact: true }).getByRole('button')).toHaveCount(2)
  await hide.press('Enter')
  await expect(show).toBeFocused()

  await menu.getByRole('button', { name: 'Autumn menu: open the milestone' }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${day.number}(\\?|$)`))
  await page.goBack()
  await menu.getByRole('link', { name: /Ungrouped tasks/ }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${day.number}(\\?[^#]*)?#ungrouped$`))
  await expect(page.getByRole('heading', { name: 'Ungrouped tasks' })).toBeFocused()
  const ungrouped = page.getByRole('region', { name: 'Ungrouped tasks' })
  for (const title of ['Print the menus', 'Ask the regulars']) await ungrouped.getByRole('checkbox', { name: `Select ${title}` }).check()
  await page.getByRole('button', { name: 'Set parent…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set the parent of 2 tasks' })
  await dialog.getByRole('radio', { name: /Choose the soups/ }).check()
  await dialog.getByRole('button', { name: 'Set parent' }).click()
  await expect(ungrouped).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Epics and initiatives' }).getByRole('img', { name: '0 of 2 done' })).toBeVisible()
  await admin('delete-milestone', { milestoneId: day.id })
})

test('tasks with no epic and no milestone are counted under No milestone, and listed to be given a parent @SC-2601', async ({ page }) => {
  const key = `L${letters()}`
  const project = await admin<{ id: string }>('create-project', { key, name: `Loose ${run}`, spaceId: await generalSpaceId(), accessLevel: 'PRIVATE' })
  for (const title of ['Sweep the yard', 'Paint the door']) await admin('create-task', { projectId: project.id, title })
  await asAdmin(page)
  await page.goto(`/projects/${key}?tool=roadmap`)
  await minimiseChat(page)
  const none = section(page, 'No milestone')
  await expect(none.getByRole('img', { name: '0 of 2 done' })).toBeVisible()
  await admin('create-task', { projectId: project.id, title: 'Look after the yard', typeId: await epicOf(project.id) })
  await none.getByRole('link', { name: /Ungrouped tasks/ }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/none\\?project=${key}$`))
  await page.getByRole('checkbox', { name: 'Select Sweep the yard' }).check()
  await page.getByRole('button', { name: 'Set parent…' }).click()
  await page.getByRole('dialog').getByRole('radio', { name: /Look after the yard/ }).check()
  await page.getByRole('dialog').getByRole('button', { name: 'Set parent' }).click()
  await expect(page.getByText('1 in no epic or initiative')).toBeVisible()
  await page.goBack()
  await expect(none.getByRole('link', { name: /Ungrouped tasks/ })).toContainText('1 in no epic or initiative')
  await expect(none.getByRole('img', { name: '0 of 3 done' })).toBeVisible()
})

test('operational work is chosen in the Milestone field, leaves No milestone for the lane, and is found once done @SC-2603 @SC-2605 @SC-2606', async ({ page }) => {
  const key = `O${letters()}`
  const project = await admin<{ id: string }>('create-project', { key, name: `Upkeep ${run}`, spaceId: await generalSpaceId(), accessLevel: 'PRIVATE' })
  const made: Made[] = []
  for (const title of ['Renew the certificate', 'Paint the door']) made.push(await admin<Made>('create-task', { projectId: project.id, title }))
  await asAdmin(page)
  await page.goto(`/tasks/${key}-${made[0]!.number}`)
  await page.getByRole('button', { name: /^Milestone:/ }).click()
  await page.getByRole('option', { name: /^Operational/ }).click()
  await expect(page.getByRole('button', { name: 'Milestone: Operational' })).toBeVisible()
  await page.goto(`/projects/${key}?tool=roadmap`)
  await minimiseChat(page)
  const lane = section(page, 'Operational')
  await expect(lane.getByText('1 open')).toBeVisible()
  await expect(lane.getByRole('link', { name: 'Renew the certificate' })).toBeVisible()
  await expect(section(page, 'No milestone').getByRole('img', { name: '0 of 1 done' })).toBeVisible()
  await admin('move-task', { taskId: made[0]!.id, state: 'DONE' })
  await expect(lane.getByText('Nothing open')).toBeVisible()
  await lane.getByRole('link', { name: 'Show 1 done' }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/operational\\?project=${key}&tab=done$`))
  await expect(page.getByRole('link', { name: 'Renew the certificate' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search by title or number' }).fill('door')
  await expect(page.getByText('Nothing matches.')).toBeVisible()
})

test('a Viewer sees the plan and changes nothing of it, and adds to it only what they plan elsewhere @SC-2436 @SC-2470', async ({ page }) => {
  await asOperator(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  const card = section(page, 'Second shop opens').getByRole('link', { name: /Buy a second oven/ })
  await expect(card).toHaveAttribute('draggable', 'false')
  await expect(page.getByRole('button', { name: 'New', exact: true })).toHaveCount(0)
  // They plan elsewhere, so they may add to the bakery's milestone, and only tasks of a project they plan in (access.md A15).
  await section(page, 'Second shop opens').getByRole('button', { name: 'Add to Second shop opens' }).click()
  const project = section(page, 'Second shop opens').getByRole('button', { name: /^Project: / })
  await expect(project).not.toHaveAccessibleName(`Project: ${BAKERY.name}`)
  await project.click()
  await expect(page.getByRole('menuitemradio', { name: VANS.name })).toBeVisible()
  await expect(page.getByRole('menuitemradio', { name: BAKERY.name })).toHaveCount(0)
})

test('Flow draws what waits for what: a press lights it, another opens it @SC-2437', async ({ page }) => {
  const bakery = await admin<{ id: string }>('get-project-by-key', { key: BAKERY.key })
  const wiring = await admin<Made>('create-task', { projectId: bakery.id, title: 'Rewire the kitchen', typeId: await epicOf(bakery.id), milestoneId: opening.id })
  await admin('add-task-blocker', { taskId: oven.id, blockedById: wiring.id })
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await page.getByRole('tab', { name: 'Flow' }).click()
  await expect(page).toHaveURL(/view=flow/)
  const card = section(page, 'Second shop opens').getByRole('button', { name: /Buy a second oven/ })
  await expect(card).toHaveAccessibleDescription('Waits for Rewire the kitchen.')
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await card.click()
  await expect(page).toHaveURL(new RegExp(`/tasks/${BAKERY.key}-${oven.number}(\\?|$)`))
})

test('someone else’s change of a milestone arrives on the page that is open', async ({ page }) => {
  await asOperator(page)
  // Joined to its project's live changes before the change is made: sooner than the page reads again by itself.
  const live = subscribed(page, 'subscribeToBoard')
  await page.goto(`/milestones/${BAKERY.key}-${opening.number}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Second shop opens' })).toBeVisible()
  await live
  await admin('update-milestone', { milestoneId: opening.id, name: 'Second shop opens early' })
  await expect(page.getByRole('heading', { level: 1, name: 'Second shop opens early' })).toBeVisible(LIVE)
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('renamed it', LIVE)
  await admin('update-milestone', { milestoneId: opening.id, name: 'Second shop opens' })
})

test('a milestone’s key at a task’s address opens the milestone @SC-2438', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/tasks/${BAKERY.key}-${opening.number}`)
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${opening.number}(\\?|$)`))
  await page.goto(`/tasks/${BAKERY.key}-99999`)
  await expect(page.getByRole('heading', { name: `There is no task ${BAKERY.key}-99999 here` })).toBeVisible()
})

test('a milestone’s page: renamed, released, which asks first, then reopened and deleted @SC-2438', async ({ page }) => {
  await asAdmin(page)
  await page.goto(`/projects/${BAKERY.key}?tool=roadmap`)
  await section(page, 'Second shop opens').getByRole('link', { name: 'Second shop opens' }).click()
  await expect(page).toHaveURL(new RegExp(`/milestones/${BAKERY.key}-${opening.number}(\\?|$)`))
  await page.getByRole('button', { name: 'Edit the name' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('The second shop')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toContainText('The second shop')
  await page.getByRole('button', { name: 'Release', exact: true }).click()
  const ask = page.getByRole('dialog', { name: 'Release The second shop?' })
  await expect(ask.getByText('0 of 3 tasks are done. They stay as they are.')).toBeVisible()
  await ask.getByRole('button', { name: 'Release' }).click()
  // Released, it says so once, and its date is text (tasks.md T5a).
  await expect(page.getByRole('note')).toHaveText('The second shop is released: reopen it to change it.')
  await expect(page.getByLabel('Date', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('You released it')
  await page.getByRole('button', { name: 'Reopen' }).click()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  await page.getByRole('dialog', { name: 'Delete The second shop?' }).getByRole('button', { name: 'Delete milestone' }).click()
  await expect(page).toHaveURL(new RegExp(`/projects/${BAKERY.key}\\?(.*&)?tool=roadmap(&|$)`))
  await expect(section(page, 'The second shop')).toHaveCount(0)
})

test('a milestone they can’t see reads as one that isn’t there', async ({ page }) => {
  const vans = await operator<{ id: string }>('get-project-by-key', { key: VANS.key })
  const hidden = await operator<Made>('create-milestone', { projectId: vans.id, name: 'New round starts' })
  await asAdmin(page)
  for (const number of [hidden.number, 99999]) {
    await page.goto(`/milestones/${VANS.key}-${number}`)
    await expect(page.getByRole('heading', { name: /^There is no (such )?milestone .*here$/ })).toBeVisible()
  }
  await expect(page.getByText('New round starts')).toHaveCount(0)
})
