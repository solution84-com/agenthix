import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

// A machine taken out of its Site while a Computer runs on it, as a fleet admin does it in the Fleet Console, and what
// became of the Computer's work, as its project says. scripts/cluster/computerLeaves.mjs starts the machines and names the step.

const CONSOLE = process.env.INSTALL_TEST_CONSOLE
const HQ = process.env.INSTALL_TEST_HQ
const STEP = process.env.INSTALL_TEST_STEP
const SITE = process.env.INSTALL_TEST_SITE!
const MACHINE = process.env.INSTALL_TEST_SECOND_NAME!
const COMMAND = process.env.INSTALL_TEST_COMMAND!
const SAID = process.env.INSTALL_TEST_SAID!
const ADMIN = { username: 'install-test-admin', password: 'InstallTest!2026' }
const PROJECT = 'Works on a Computer'
const LOSES = `Remove ${MACHINE} and lose the work`
type Ask = <T>(operation: string, args: unknown) => Promise<T>
type Ended = { why: string | null; saved: { folder: string; branch: string }[] }
type Computers = { computers: { state: string }[]; ended: Ended[] }

async function asAdmin(request: APIRequestContext): Promise<Ask> {
  const login = await request.post(`${HQ}/auth/username/login`, { data: ADMIN })
  const { sessionId } = (await login.json()) as { sessionId: string }
  return async <T>(operation: string, args: unknown): Promise<T> => {
    const res = await request.post(`${HQ}/operations/${operation}`, { headers: { Authorization: `Bearer ${sessionId}` }, data: { json: args }, failOnStatusCode: false })
    expect(res.status(), `${operation}: ${await res.text()}`).toBe(200)
    return (await res.json()).json as T
  }
}
const projectOf = async (ask: Ask) => (await ask<{ id: string; name: string }[]>('get-projects', null)).find((p) => p.name === PROJECT)
const computersOf = async (ask: Ask) => ask<Computers>('get-project-computers', { projectId: (await projectOf(ask))!.id })
/** Read by scripts/cluster/computerLeaves.mjs. */
const found = (what: object) => console.log(`FOUND ${JSON.stringify(what)}`)

async function openMachine(page: Page): Promise<void> {
  await page.goto(CONSOLE!)
  await page.getByLabel('Username').fill(ADMIN.username)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('list', { name: 'Sites', exact: true }).getByRole('link', { name: SITE }).first().click()
  await page.getByRole('region', { name: 'Machines' }).getByRole('link', { name: MACHINE }).click()
  await expect(page.getByRole('heading', { name: MACHINE, level: 1 })).toBeVisible()
}

async function shot(page: Page, name: string): Promise<void> {
  if (process.env.INSTALL_TEST_SHOTS) await page.screenshot({ path: `${process.env.INSTALL_TEST_SHOTS}/${name}.png`, fullPage: true })
}

/** *Remove from the site…*, whose question names the Computer on it. */
async function askedToLeave(page: Page, picture: string): Promise<void> {
  await openMachine(page)
  await page.getByRole('button', { name: 'Remove from the site…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('One Computer is on it:')).toBeVisible({ timeout: 30_000 })
  await expect(dialog.getByText(new RegExp(`^${PROJECT}, for `))).toBeVisible()
  await shot(page, picture)
  await dialog.getByRole('button', { name: `Remove ${MACHINE}` }).click()
}

const isOut = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Fleet Console' }).getByRole('link', { name: new RegExp(`^${SITE}`) }).first().click()
  await expect(page.getByRole('region', { name: 'Machines' }).getByRole('row')).toHaveCount(2, { timeout: 15 * 60_000 })
}

test.describe('a machine that leaves its Site with a Computer on it @SC-2674', () => {
  test.skip(!STEP, 'run by scripts/cluster/install.mjs --computer-leaves')

  // Before the second machine is there, so that its files are at home on the first, which stays.
  test('a project is made', async ({ request }) => {
    test.skip(STEP !== 'project')
    const ask = await asAdmin(request)
    const space = (await ask<{ id: string; kind: string }[]>('get-spaces', null)).find((s) => s.kind === 'TEAM')
    const made = await ask<{ id: string }>('create-agent', { name: 'On a Computer', handle: 'on-a-computer' })
    // Nobody is there to approve a call.
    await ask('update-agent-settings', { agentId: made.id, approval: 'bypassed' })
    const project = await ask<{ id: string }>('create-project', { name: PROJECT, spaceId: space!.id })
    await ask('add-agent-to-project', { projectId: project.id, agentId: made.id })
    // Only what is in a repository is saved, and a workspace has none until Git is turned on for it.
    const { workspaceId } = await ask<{ workspaceId: string }>('create-workspace', { name: 'Code', ownerType: 'project', ownerId: project.id })
    await ask('turn-git-on', { workspaceId })
  })

  test('an agent works on a Computer', async ({ request }) => {
    test.skip(STEP !== 'work')
    test.setTimeout(30 * 60_000)
    const ask = await asAdmin(request)
    await ask('update-computer-settings', { on: true, perProject: 1, idleMinutes: 60, memoryGb: 4 })
    const project = (await projectOf(ask))!
    const agent = (await ask<{ id: string; handle: string }[]>('get-agents', null)).find((a) => a.handle === 'on-a-computer')!
    await expect.poll(async () => (await ask<{ here: string }>('get-computers-here', { projectId: project.id })).here, { timeout: 12 * 60_000, intervals: [5_000] }).toBe('yes')
    const task = await ask<{ id: string }>('create-task', { projectId: project.id, title: `stand-in: on a computer: ${COMMAND}`, assignedAgentId: agent.id })
    await ask('run-task', { taskId: task.id })
    let last: { runState?: string } = {}
    await expect.poll(async () => {
      last = await ask<{ runState: string }>('get-task', { taskId: task.id })
      return ['RUN_QUEUED', 'RUN_ACTIVE'].includes(last.runState!) ? 'going' : 'ended'
    }, { timeout: 12 * 60_000, intervals: [2_000] }).toBe('ended')
    expect(JSON.stringify(await ask('get-task-session', { taskId: task.id }))).toContain(SAID)
    expect((await computersOf(ask)).computers.map((c) => c.state)).toEqual(['RUNNING'])
  })

  test('its work is saved before the machine is out', async ({ page, request }) => {
    test.skip(STEP !== 'saves')
    test.setTimeout(20 * 60_000)
    const ask = await asAdmin(request)
    await askedToLeave(page, '1-asked')
    await expect(page.getByText(`It is leaving ${SITE}.`)).toBeVisible({ timeout: 60_000 })
    await shot(page, '2-leaving')
    await isOut(page)
    const { computers, ended } = await computersOf(ask)
    expect(computers).toEqual([])
    expect(ended[0]).toMatchObject({ why: 'machineLeaves', saved: [{}] })
    found(ended[0]!.saved[0]!)
  })

  test('the machine stays, with the reason, while the work can’t be saved, and goes when told to all the same', async ({ page, request }) => {
    test.skip(STEP !== 'cannotSave' && STEP !== 'silent')
    test.setTimeout(40 * 60_000)
    const ask = await asAdmin(request)
    await askedToLeave(page, `${STEP}-1-asked`)
    await expect(page.getByText(/couldn't save its work/)).toBeVisible({ timeout: 15 * 60_000 })
    await expect(page.getByText(STEP === 'silent' ? /isn't answering/ : /nowhere\.invalid/).first()).toBeVisible()
    await shot(page, `${STEP}-2-stays`)
    expect((await computersOf(ask)).computers.map((c) => c.state)).toHaveLength(1)
    if (STEP === 'silent') {
      // Past the five minutes after which Kubernetes gives up what ran on a machine that is away, as a person may choose.
      await page.waitForTimeout(7 * 60_000)
      expect((await computersOf(ask)).computers.map((c) => c.state)).toEqual(['ENDING'])
      await page.reload()
    }
    await page.getByRole('button', { name: 'Remove it anyway…' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(new RegExp(`^${PROJECT}, for `))).toBeVisible()
    await shot(page, `${STEP}-3-anyway`)
    await dialog.getByRole('button', { name: LOSES }).click()
    await isOut(page)
    await expect.poll(async () => (await computersOf(ask)).computers, { timeout: 3 * 60_000 }).toEqual([])
    expect((await computersOf(ask)).ended[0]).toMatchObject({ why: 'lost', saved: [] })
  })
})
