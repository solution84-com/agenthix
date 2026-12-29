import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

// A Site on a second machine, as a fleet admin adds and removes it: the Fleet Console in a real browser, and the
// command its page gives, run on the other machine. scripts/cluster/second.mjs starts both machines and names the step.

const CONSOLE = process.env.INSTALL_TEST_CONSOLE
/** Runs `agenthix` on the second machine. */
const SECOND = process.env.INSTALL_TEST_SECOND
const STEP = process.env.INSTALL_TEST_STEP
const SITE = process.env.INSTALL_TEST_SITE!
const MACHINE = process.env.INSTALL_TEST_SECOND_NAME!
const ADMIN = { username: 'install-test-admin', password: 'InstallTest!2026' }
const HQ = process.env.INSTALL_TEST_HQ
const NEW_NAME = process.env.INSTALL_TEST_NEW_NAME!
const PROJECT = process.env.INSTALL_TEST_PROJECT!
const FILE = process.env.INSTALL_TEST_FILE!
type Ask = Awaited<ReturnType<typeof asAdmin>>
const run = promisify(execFile)

/** Calls hq's operations as the first admin, made by the walkthrough. */
async function asAdmin(request: APIRequestContext) {
  const login = await request.post(`${HQ}/auth/username/login`, { data: { username: ADMIN.username, password: ADMIN.password } })
  const { sessionId } = (await login.json()) as { sessionId: string }
  return async <T>(operation: string, args: unknown): Promise<T> => {
    const res = await request.post(`${HQ}/operations/${operation}`, { headers: { Authorization: `Bearer ${sessionId}` }, data: { json: args }, failOnStatusCode: false })
    expect(res.status(), `${operation}: ${await res.text()}`).toBe(200)
    return (await res.json()).json as T
  }
}

/** A task of the project, whose agent runs `command`, and what its session says once it ended. */
async function runs(ask: Ask, projectId: string, agentId: string, command: string): Promise<{ taskId: string; said: string }> {
  const task = await ask<{ id: string }>('create-task', { projectId, title: `stand-in: run ${command}`, assignedAgentId: agentId })
  await ask('run-task', { taskId: task.id })
  let last: { runState?: string } = {}
  await expect.poll(async () => {
    last = await ask<{ runState: string }>('get-task', { taskId: task.id })
    return ['RUN_QUEUED', 'RUN_ACTIVE'].includes(last.runState!) ? 'going' : 'ended'
  }, { timeout: 180_000, intervals: [1_000] }).toBe('ended')
  expect(last.runState, JSON.stringify(last)).not.toBe('RUN_FAILED')
  return { taskId: task.id, said: JSON.stringify(await ask('get-task-session', { taskId: task.id })) }
}

/** The task's file as a browser gets it: a link hq signs, and its bytes from the relay, which has them from the file's machine. */
async function openedFile(ask: Ask, request: APIRequestContext, projectId: string, taskId: string): Promise<string> {
  const file = { space: 'place', loc: { ownerType: 'project', ownerId: projectId, taskId }, path: FILE }
  const opened = await ask<{ state: string; previewLink?: string }>('open-file', { file })
  expect(opened.state).toBe('ready')
  const res = await request.get(new URL(opened.previewLink!, HQ).href)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.text()).trim()
}

async function openSite(page: Page): Promise<void> {
  await page.goto(CONSOLE!)
  await page.getByLabel('Username').fill(ADMIN.username)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('list', { name: 'Sites', exact: true }).getByRole('link', { name: SITE }).first().click()
  await expect(page.getByRole('heading', { name: SITE, level: 1 })).toBeVisible()
}

test.describe('a Site on two machines', () => {
  test.skip(!SECOND || !STEP, 'run by scripts/cluster/install.mjs --two')

  test('the machine is added from the Site’s page', async ({ page }) => {
    test.skip(STEP !== 'add')
    await openSite(page)
    await page.getByRole('button', { name: 'Add a machine to this site…' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('button', { name: 'Copy the command' })).toBeEnabled()
    const command = (await page.locator('code').filter({ hasText: 'console connect' }).innerText()).replace(/^\$\s*agenthix\s+/, '')
    // It waits on that machine until the fleet admin answers here.
    const connecting = run(SECOND!, command.split(/\s+/))
    await expect(page.getByText(/Step 2 of 2/)).toBeVisible({ timeout: 60_000 })
    const fingerprint = await page.getByRole('region', { name: 'The machine that used the code' }).locator('.font-mono').innerText()
    await page.getByRole('button', { name: `Confirm ${MACHINE}` }).click()
    const said = (await connecting).stdout
    expect(said).toContain(fingerprint)
    expect(said).toContain("one of the site's machines now")
    const ended = page.getByText(/^The machine (is part of|was not added)/)
    await expect(ended).toBeVisible({ timeout: 8 * 60_000 })
    expect(await page.locator('main').innerText()).toContain(`The machine is part of ${SITE}.`)
    await page.getByRole('button', { name: `Back to ${SITE}` }).click()
    const row = page.getByRole('region', { name: 'Machines' }).getByRole('row', { name: new RegExp(MACHINE) })
    await expect(row).toContainText(/Healthy.*CPU \d+% · memory .* GB · disk .* GB free/, { timeout: 150_000 })
    await expect(row).toContainText(/On|Off|No: no hardware virtualisation/)
  })

  test('Computers are switched on for the machine, where it has them off', async ({ page }) => {
    test.skip(STEP !== 'computers')
    await openSite(page)
    const allowed = page.getByRole('switch', { name: `Computers on ${MACHINE}` })
    await expect(allowed).toBeVisible({ timeout: 60_000 })
    if (!(await allowed.isChecked())) await allowed.click()
    await expect(allowed).toBeChecked({ timeout: 60_000 })
  })

  test('the Site is renamed on its page, and HQ says its new name', async ({ page, request }) => {
    test.skip(STEP !== 'rename')
    await openSite(page)
    await page.getByRole('button', { name: 'Rename…' }).click()
    await page.getByLabel("The site's name").fill(NEW_NAME)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: NEW_NAME, level: 1 })).toBeVisible({ timeout: 60_000 })
    const ask = await asAdmin(request)
    expect(JSON.stringify(await ask('get-execution-sites', null))).toContain(`"${NEW_NAME} · HQ's site"`)
  })

  test('a project’s first run writes a file, wherever the Site keeps the project', async ({ request }) => {
    test.skip(STEP !== 'project')
    const ask = await asAdmin(request)
    const space = (await ask<{ id: string; kind: string }[]>('get-spaces', null)).find((s) => s.kind === 'TEAM')
    const made = (await ask<{ id: string; handle: string }[]>('get-agents', null)).find((a) => a.handle === 'over-there')
    const agent = made ?? await ask<{ id: string }>('create-agent', { name: 'Over There', handle: 'over-there' })
    await ask('update-agent-settings', { agentId: agent.id, approval: 'bypassed' })
    const project = await ask<{ id: string }>('create-project', { name: PROJECT, spaceId: space!.id })
    await ask('add-agent-to-project', { projectId: project.id, agentId: agent.id })
    const { taskId, said } = await runs(ask, project.id, agent.id, `echo of-this-project | tee ${FILE}`)
    expect(said).toContain('of-this-project')
    expect(await openedFile(ask, request, project.id, taskId)).toBe('of-this-project')
  })

  test('the lost machine’s project is restored on the first one', async ({ page }) => {
    test.skip(STEP !== 'restoreLost')
    test.setTimeout(20 * 60_000)
    await openSite(page)
    const lost = page.getByRole('region', { name: `${MACHINE} is lost` })
    await expect(lost.getByText(/It's home to 1 project/)).toBeVisible({ timeout: 6 * 60_000 })
    await expect(lost.getByRole('row', { name: new RegExp(PROJECT) })).toContainText(/today \d\d:\d\d/)
    await lost.getByRole('button', { name: 'Restore 1 project' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restore 1 project' }).click()
    await expect(lost.getByText('Restoring…')).toBeVisible({ timeout: 60_000 })
    await expect(lost).toBeHidden({ timeout: 12 * 60_000 })
  })

  test('an agent works on the restored project again', async ({ request }) => {
    test.skip(STEP !== 'workAgain')
    const ask = await asAdmin(request)
    const project = (await ask<{ id: string; name: string }[]>('get-projects', null)).find((p) => p.name === PROJECT)
    const agent = (await ask<{ id: string; handle: string }[]>('get-agents', null)).find((a) => a.handle === 'over-there')
    const { said } = await runs(ask, project!.id, agent!.id, `echo back again | tee again-${FILE}`)
    expect(said).toContain('back again')
  })

  test('the Fleet Console opens and shows the Site', async ({ page }) => {
    test.skip(STEP !== 'console')
    await openSite(page)
  })

  test('the machine is removed once the project it keeps has moved', async ({ page }) => {
    test.skip(STEP !== 'removeKept')
    test.setTimeout(12 * 60_000)
    await openSite(page)
    await page.getByRole('region', { name: 'Machines' }).getByRole('link', { name: MACHINE }).click()
    await page.getByRole('button', { name: 'Remove from the site…' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('These projects move first:')).toBeVisible()
    await expect(dialog.getByText(PROJECT)).toBeVisible()
    await dialog.getByRole('button', { name: `Remove ${MACHINE}` }).click()
    await expect(page.getByText(`It is leaving ${SITE}. 1 project still to move to its other machines.`)).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: 'Keep it in the site' })).toBeVisible()
    await page.getByRole('navigation', { name: 'Fleet Console' }).getByRole('link', { name: new RegExp(`^${SITE}`) }).first().click()
    await expect(page.getByRole('region', { name: 'Machines' }).getByRole('row')).toHaveCount(2, { timeout: 10 * 60_000 })
  })

  test('the machine is removed from its own page', async ({ page }) => {
    test.skip(STEP !== 'remove')
    await openSite(page)
    await page.getByRole('region', { name: 'Machines' }).getByRole('link', { name: MACHINE }).click()
    await page.getByRole('button', { name: 'Remove from the site…' }).click()
    await page.getByRole('button', { name: `Remove ${MACHINE}` }).click()
    // The Site is backed up first, so the page may say for a while that the machine is leaving, and stays its page then.
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 3 * 60_000 })
    await page.getByRole('navigation', { name: 'Fleet Console' }).getByRole('link', { name: new RegExp(`^${SITE}`) }).first().click()
    await expect(page.getByRole('region', { name: 'Machines' }).getByRole('row')).toHaveCount(2, { timeout: 6 * 60_000 })
  })

  test('the machine, with no site now, is disconnected', async ({ page }) => {
    test.skip(STEP !== 'disconnect')
    await openSite(page)
    await page.getByRole('navigation', { name: 'Fleet Console' }).getByRole('link', { name: new RegExp(`^${MACHINE}`) }).click()
    await page.getByRole('button', { name: 'Disconnect…' }).click()
    await page.getByLabel("Type the machine's name to confirm").fill(MACHINE)
    await page.getByRole('button', { name: `Disconnect ${MACHINE}` }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 60_000 })
  })
})
