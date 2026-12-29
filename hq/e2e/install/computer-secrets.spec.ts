import { createHash, randomBytes } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'

// A project's secrets, the whole way (ADR-0246): the switch in the Vault, turned on in a browser with the password, then an
// agent's command on a real Computer of the installed Site. scripts/cluster/install.mjs --computers installs it all.
// A command prints a digest of a value, never the value, so that a value hidden in what an agent says can't pass for one missing.

const HQ = process.env.INSTALL_TEST_HQ
const CONSOLE = process.env.INSTALL_TEST_CONSOLE
const ADMIN = { username: 'install-test-admin', password: 'InstallTest!2026' }
const LET_IN = 'Computers may use this environment'
type Computer = { id: string; state: string; environment: { name: string; since: string } | null }
type Ask = <T>(operation: string, args: unknown) => Promise<T>

const digest = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16)
const made = () => `made-up-${randomBytes(12).toString('hex')}`
const DEVELOPMENT = made()
const PRODUCTION = made()
/** Every name the test stores starts with DEMO_, so the count is of all that reached the Computer, from any environment. */
const LOOK = 'echo has=$(env | grep -c ^DEMO_) token=$(printf %s $DEMO_TOKEN | sha256sum | cut -c1-16) stage=$DEMO_STAGE.'
const NOTHING = `has=0 token=${digest('')} stage=.`

async function signedIn(page: Page): Promise<Ask> {
  const login = await page.request.post(`${HQ}/auth/username/login`, { data: ADMIN })
  const { sessionId: session } = (await login.json()) as { sessionId: string }
  await page.goto(`${HQ}/login`)
  await page.evaluate((id) => localStorage.setItem('wasp:sessionId', JSON.stringify(id)), session)
  return async <T>(operation: string, args: unknown): Promise<T> => {
    const res = await page.request.post(`${HQ}/operations/${operation}`, { headers: { Authorization: `Bearer ${session}` }, data: { json: args }, failOnStatusCode: false })
    expect(res.status(), `${operation}: ${await res.text()}`).toBe(200)
    return (await res.json()).json as T
  }
}

/** The Site's one machine may run Computers: one that is itself a virtual machine may not until a fleet admin switches it on. */
async function machineLetsThem(page: Page): Promise<void> {
  await page.goto(CONSOLE!)
  await page.getByLabel('Username').fill(ADMIN.username)
  await page.getByLabel('Password').fill(ADMIN.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('list', { name: 'Sites', exact: true }).getByRole('link').first().click()
  const machines = page.getByRole('region', { name: 'Machines' })
  const allowed = machines.getByRole('switch', { name: /^Computers on / })
  await expect(allowed).toBeVisible({ timeout: 60_000 })
  await expect(allowed).toBeChecked({ checked: !(await machines.getByText('this machine is itself a virtual machine').isVisible()) })
  if (!(await allowed.isChecked())) await allowed.click()
  await expect(allowed).toBeChecked({ timeout: 60_000 })
}

test('what Computers may use reaches a command on one, and nothing else of the project does @SC-2653', async ({ page }) => {
  test.skip(!process.env.INSTALL_TEST_COMPUTERS, 'run by scripts/cluster/install.mjs --computers')
  test.setTimeout(45 * 60_000)
  const ask = await signedIn(page)

  await ask('update-computer-settings', { on: true, perProject: 1, idleMinutes: 60, memoryGb: 4 })
  const space = (await ask<{ id: string; kind: string }[]>('get-spaces', null)).find((s) => s.kind === 'TEAM')
  const agent = await ask<{ id: string }>('create-agent', { name: 'On a Computer', handle: 'on-a-computer' })
  // Nobody is there to approve a call.
  await ask('update-agent-settings', { agentId: agent.id, approval: 'bypassed' })
  const project = await ask<{ id: string; key: string }>('create-project', { name: 'Has secrets', spaceId: space!.id })
  await ask('add-agent-to-project', { projectId: project.id, agentId: agent.id })

  const shelf = (environment?: string) => ({ type: 'project', id: project.id, ...(environment ? { environment } : {}) })
  const keep = async (environment: string | undefined, name: string, text: string) =>
    ask('add-place-secret', { place: shelf(environment), name, value: { kind: 'text', text }, description: 'Made up for a test' })
  for (const name of ['Development', 'Production']) await ask('add-place-environment', { place: shelf(), name })
  await keep(undefined, 'DEMO_ONLY_DEFAULT', made())
  await keep('Development', 'DEMO_TOKEN', DEVELOPMENT)
  await keep('Production', 'DEMO_TOKEN', PRODUCTION)
  await keep('Production', 'DEMO_ONLY_PRODUCTION', made())
  for (const [environment, value] of [['Development', 'dev'], ['Production', 'live']]) await ask('add-place-variable', { place: shelf(environment), name: 'DEMO_STAGE', value })

  const turn = async (environment: string, on: boolean) => {
    await page.goto(`${HQ}/projects/${project.key}?tool=secrets&env=${environment}`)
    await expect(page.getByLabel('Environment', { exact: true })).toHaveValue(environment)
    const allowed = page.getByRole('switch', { name: LET_IN })
    await expect(allowed).toBeChecked({ checked: !on })
    await allowed.click()
    if (on) {
      const dialog = page.getByRole('dialog', { name: `Let Computers use ${environment}?` })
      await dialog.getByLabel('Your password').fill(ADMIN.password)
      await dialog.getByRole('button', { name: 'Let Computers use it' }).click()
      await expect(dialog).toBeHidden()
    }
    await expect(allowed).toBeChecked({ checked: on })
  }

  /** What an agent's command printed on the project's Computer, which its task starts when there is none. */
  const onComputer = async (environment?: string): Promise<string> => {
    const title = `stand-in: on a computer${environment ? ` in ${environment}` : ''}: ${LOOK}`
    const task = await ask<{ id: string }>('create-task', { projectId: project.id, title, assignedAgentId: agent.id })
    await ask('run-task', { taskId: task.id })
    let last: { runState?: string } = {}
    await expect.poll(async () => {
      last = await ask<{ runState: string }>('get-task', { taskId: task.id })
      return ['RUN_QUEUED', 'RUN_ACTIVE'].includes(last.runState!) ? 'going' : 'ended'
    }, { timeout: 12 * 60_000, intervals: [2_000] }).toBe('ended')
    expect(last.runState, JSON.stringify(last)).not.toBe('RUN_FAILED')
    const said = JSON.stringify(await ask('get-task-session', { taskId: task.id }))
    for (const value of [DEVELOPMENT, PRODUCTION]) expect(said).not.toContain(value)
    return said
  }
  const computers = async () => (await ask<{ computers: Computer[] }>('get-project-computers', { projectId: project.id })).computers
  const release = async () => {
    for (const c of await computers()) await ask('release-computer', { id: c.id })
    await expect.poll(async () => (await computers()).length, { timeout: 5 * 60_000, intervals: [2_000] }).toBe(0)
  }

  await test.step('the Site can run Computers', async () => {
    await machineLetsThem(page)
    await expect.poll(async () => (await ask<{ here: string }>('get-computers-here', { projectId: project.id })).here, { timeout: 12 * 60_000, intervals: [5_000] }).toBe('yes')
  })

  await test.step('before the switch is on, one is not started for the environment', async () => {
    expect(await onComputer('Development')).toContain('Nothing was started.')
    expect(await computers()).toEqual([])
  })

  await test.step('switched on, a Computer for Development has its values, and none of Production or Default', async () => {
    await turn('Development', true)
    await turn('Production', true)
    expect(await onComputer('Development')).toContain(`has=2 token=${digest(DEVELOPMENT)} stage=dev.`)
    expect((await computers()).map((c) => c.environment)).toEqual([{ name: 'Development', since: 'same' }])
  })

  await test.step('switched off, the running one is said to hold what it may not have any more', async () => {
    await turn('Development', false)
    await turn('Production', false)
    expect((await computers()).map((c) => c.environment)).toEqual([{ name: 'Development', since: 'refused' }])
    await release()
  })

  await test.step('one started after that has nothing, and none is started for the environment', async () => {
    expect(await onComputer('Development')).toContain('Nothing was started.')
    expect(await computers()).toEqual([])
    expect(await onComputer()).toContain(NOTHING)
    expect((await computers()).map((c) => c.environment)).toEqual([null])
    await release()
  })
})
