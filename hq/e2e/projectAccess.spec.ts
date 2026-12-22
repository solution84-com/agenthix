import { test, expect, type Page } from '@playwright/test'
import { signIn } from './fixtures/auth'
import { PEOPLE, SAMPLE_PASSWORD, sampleDatabase, seedSpacesSample, signedIn, type Operation, type SampleDb } from './fixtures/spacesSample.mjs'
import { LIVE } from './fixtures/waits'

/**
 * Who sees a project's tasks and who does its work (adr-0231, adr-0232), on the sample organisation Fernhill
 * (fixtures/spacesSample.mjs): its Overview in three questions, adding someone as a Planner, what taking the work away
 * asks first, opening its tasks to the organisation and closing them again, the line in place of Join, and an organisation
 * admin taking it over. Each test makes a project of its own, in a space made for the run: the spaces spec needs Jo in none of
 * Finance's projects.
 */

test.use({ viewport: { width: 1440, height: 900 } })

type Who = keyof typeof PEOPLE
const as = (page: Page, who: Who) => signIn(page, { username: PEOPLE[who].username, password: SAMPLE_PASSWORD })
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const op: Partial<Record<Who, Operation>> = {}
const opAs = async (who: Who) => (op[who] ??= await signedIn(PEOPLE[who].username))

let db: SampleDb
let ids: Awaited<ReturnType<typeof seedSpacesSample>>
let spaceId: string

async function projectFor(accessLevel: 'PRIVATE' | 'SPACE' | 'OPEN') {
  const key = letters(6)
  const made = await (await opAs('sam'))<{ id: string }>('create-project', { name: `Access ${key}`, key, spaceId, accessLevel })
  return { id: made.id, key, name: `Access ${key}` }
}

const sections = (page: Page, name: string) => page.getByRole('navigation', { name: `${name} menu` }).getByRole('listitem')

test.beforeAll(async () => {
  test.setTimeout(180_000)
  ids = await seedSpacesSample()
  db = await sampleDatabase()
  const key = letters(6).toLowerCase()
  spaceId = (await (await opAs('robin'))<{ id: string }>('create-space', { name: `Access ${key}`, key: `access-${key}`, adminIds: [ids.people.sam] })).id
})
test.afterAll(async () => { await db?.$disconnect() })
// Each test signs people in and walks several screens, some in two browsers: 12 to 27 seconds on a loaded runner, beside
// the default 30. Slow triples it.
test.beforeEach(() => { test.slow() })

test('an Overview says whether it is on track, what is late, and what is happening now @SC-2439', async ({ page }) => {
  const project = await projectFor('PRIVATE')
  await as(page, 'sam')
  await page.goto(`/projects/${project.key}`)
  const body = page.getByTestId('overview-body')
  await expect(body.getByText('No tasks yet')).toBeVisible()
  await expect(body.getByText('Nothing needs you')).toBeVisible()
  await expect(page.getByRole('region', { name: 'On track?' })).toHaveCount(0)

  const sam = await opAs('sam')
  const milestone = await sam<{ id: string }>('create-milestone', { projectId: project.id, name: 'Books closed', date: '2030-03-31' })
  const task = await sam<{ id: string }>('create-task', { projectId: project.id, title: 'Reconcile the bank' })
  await sam('update-task-plan', { taskId: task.id, milestoneId: milestone.id, planFinish: '2020-01-08' })
  await page.reload()
  await expect(page.getByRole('region', { name: 'On track?' }).getByRole('link', { name: new RegExp(`Books closed.*${project.key}-1 · .*0 of 1 done.*This project.*0 of 1.*Other projects.*None`) })).toBeVisible(LIVE)
  await expect(page.getByRole('list', { name: 'Needs attention' })).toContainText(/Reconcile the bank\s*Late\s*Was due 8 Jan/)
  await expect(page.getByRole('region', { name: 'Now' })).toContainText('1 task')
})

test('on a phone a milestone’s long name takes nothing off the screen: how many are at risk is still said @SC-2439', async ({ page }) => {
  const project = await projectFor('PRIVATE')
  const sam = await opAs('sam')
  const word = 'Wirtschaftsprüfungsgesellschaftsjahresabschlussprüfung'
  const milestone = await sam<{ id: string; number: number }>('create-milestone', { projectId: project.id, name: word, date: '2030-03-31' })
  await sam('create-milestone', { projectId: project.id, name: 'Customers can order and pay from the mobile app', date: '2030-04-30' })
  const task = await sam<{ id: string }>('create-task', { projectId: project.id, title: 'Reconcile the bank' })
  await sam('update-task-plan', { taskId: task.id, milestoneId: milestone.id, planFinish: '2030-05-02' })
  await as(page, 'sam')
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(`/projects/${project.key}`)
    const cards = page.getByRole('region', { name: 'On track?' }).getByRole('link')
    await expect(cards.getByText('1 at risk')).toBeInViewport({ ratio: 1 })
    for (const card of await cards.all()) expect((await card.boundingBox())!.x + (await card.boundingBox())!.width).toBeLessThanOrEqual(width)
    // Its own page has the whole name, broken where the page ends.
    await page.goto(`/milestones/${project.key}-${milestone.number}`)
    const name = page.getByRole('heading', { level: 1 })
    await expect(name).toContainText(word)
    expect(await name.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  }
})

test('Jo, added as a Planner, has its tasks and none of its work; taking the work from a Member asks first @SC-2395 @SC-2399', async ({ page, browser }) => {
  const project = await projectFor('PRIVATE')
  await as(page, 'sam')
  await page.goto(`/projects/${project.key}?tool=members`)
  await page.getByRole('button', { name: 'Add members' }).click()
  const dialog = page.getByRole('dialog', { name: `Add to ${project.name}` })
  await expect(dialog.getByRole('radio', { name: /^Member/ })).toBeChecked()
  await dialog.getByRole('radio', { name: /^Planner/ }).check()
  await dialog.getByRole('searchbox').fill('jo')
  await dialog.getByRole('button', { name: 'Add Jo', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Add Jo', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Done' }).click()
  const roleOf = async () => (await db.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: ids.people.jo } } }))?.role
  expect(await roleOf()).toBe('PLANNER')

  const role = page.getByRole('button', { name: /^Jo's role here/ })
  await role.click()
  await page.getByRole('menuitemradio', { name: /^Member/ }).click()
  await expect.poll(roleOf).toBe('MEMBER')
  await expect(role).toHaveAccessibleName("Jo's role here: Member")
  await role.click()
  await page.getByRole('menuitemradio', { name: /^Viewer/ }).click()
  const asks = page.getByRole('dialog', { name: 'Make Jo a Viewer?' })
  await expect(asks).toContainText('lose its conversations, files and runs at once')
  await asks.getByRole('button', { name: 'Cancel' }).click()
  expect(await roleOf()).toBe('MEMBER')
  await role.click()
  await page.getByRole('menuitemradio', { name: /^Planner/ }).click()
  await page.getByRole('dialog', { name: 'Make Jo a Planner?' }).getByRole('button', { name: 'Make a Planner' }).click()
  await expect.poll(roleOf).toBe('PLANNER')

  const hers = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const jo = await hers.newPage()
  await as(jo, 'jo')
  await jo.goto(`/projects/${project.key}`)
  await expect(jo.getByTestId('overview-body')).toBeVisible()
  await expect(jo.getByTestId('not-added')).toHaveCount(0)
  for (const gone of ['Conversations', 'Workroom', 'Runs', 'Files', 'Members', 'Settings']) {
    await expect(sections(jo, project.name).filter({ hasText: gone })).toHaveCount(0)
  }
  await expect(sections(jo, project.name).filter({ hasText: 'Tasks' })).toHaveCount(1)
  await hers.close()
})

test('Sam shows its tasks to the organisation, being told how many that is, and takes them back @SC-2404 @SC-2406', async ({ page, browser }) => {
  const project = await projectFor('PRIVATE')
  await as(page, 'sam')
  await page.goto(`/projects/${project.key}?tool=settings`)
  await page.getByRole('radio', { name: /^Everyone in the organisation/ }).click()
  const wider = page.getByRole('dialog', { name: 'Show its tasks to everyone in the organisation?' })
  await expect(wider).toContainText(/\d+ more people will see its tasks, their comments and its milestones, and can comment\./)
  await wider.getByRole('button', { name: 'Show its tasks' }).click()
  await expect(page.getByRole('radio', { name: /^Everyone in the organisation/ })).toBeChecked()

  const hers = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const jo = await hers.newPage()
  await as(jo, 'jo')
  await jo.goto(`/projects/${project.key}`)
  await expect(jo.getByTestId('not-added')).toContainText('ask one of its admins to add you.')
  await jo.getByRole('button', { name: 'one of its admins' }).click()
  await expect(jo.getByTestId('not-added')).toContainText('Its admin is Sam.')

  await page.goto(`/projects/${project.key}?tool=members`)
  await expect(page.getByTestId('member-everyone-else')).toContainText(/Everyone in the organisation.*Viewer/s)
  await page.getByTestId('member-everyone-else').getByRole('link', { name: 'Set in Settings' }).click()
  await page.getByRole('radio', { name: /^Only its people/ }).click()
  const narrower = page.getByRole('dialog', { name: 'Keep its tasks to its people?' })
  await expect(narrower).toContainText('will stop seeing it. Their comments stay.')
  await narrower.getByRole('button', { name: 'Only its people' }).click()
  await expect(page.getByRole('radio', { name: /^Only its people/ })).toBeChecked()
  await jo.reload()
  await expect(jo.getByRole('heading', { name: `There is no project ${project.key} here` })).toBeVisible(LIVE)
  await hers.close()
})

test('Robin, an organisation admin it is only open to, is offered taking it over and never adding himself @SC-2407', async ({ page }) => {
  const project = await projectFor('OPEN')
  await as(page, 'robin')
  await page.goto(`/projects/${project.key}`)
  await page.getByRole('button', { name: 'take it over' }).click()
  await page.getByRole('dialog', { name: `Take over ${project.name}?` }).getByRole('button', { name: 'Take over' }).click()
  await expect(page.getByTestId('not-added')).toHaveCount(0)
  await expect(sections(page, project.name).filter({ hasText: 'Members' })).toHaveCount(1)
  expect((await db.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: ids.people.robin } } }))?.role).toBe('ADMIN')
})
