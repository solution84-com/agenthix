// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const data = vi.hoisted(() => ({ secrets: null as unknown, variables: null as unknown, environments: null as unknown, errors: {} as Record<string, unknown>, asked: [] as { op: string; args: unknown }[], url: vi.fn() }))
const actions = vi.hoisted(() => ({ addPlaceVariable: vi.fn(), turnOffWhatUsesIt: vi.fn(), deletePlaceSecret: vi.fn(), addPlaceEnvironment: vi.fn(), deletePlaceEnvironment: vi.fn(), setEnvironmentForComputers: vi.fn(), proveMyself: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string, args: unknown) => {
    data.asked.push({ op, args })
    if (op === 'getPlaceEnvironments') return { data: data.environments, error: data.errors[op] ?? null, isLoading: false, refetch: vi.fn() }
    if (op === 'getPlaceSecrets') return { data: data.secrets, error: data.errors[op] ?? null, isLoading: false, refetch: vi.fn() }
    if (op === 'getPlaceVariables') return { data: data.variables, error: data.errors[op] ?? null, isLoading: false, refetch: vi.fn() }
    return { data: [], isLoading: false }
  },
  useAction: (op: string) => (actions as Record<string, ReturnType<typeof vi.fn>>)[op] ?? vi.fn(),
  getPlaceSecrets: 'getPlaceSecrets', getPlaceVariables: 'getPlaceVariables', getPlaceSecretHistory: 'getPlaceSecretHistory',
  getPlaceVariableHistory: 'getPlaceVariableHistory', addPlaceSecret: 'addPlaceSecret', replacePlaceSecret: 'replacePlaceSecret',
  addPlaceVariable: 'addPlaceVariable', editPlaceVariable: 'editPlaceVariable', deletePlaceSecret: 'deletePlaceSecret',
  deletePlaceVariable: 'deletePlaceVariable', turnOffWhatUsesIt: 'turnOffWhatUsesIt',
  getPlaceEnvironments: 'getPlaceEnvironments', addPlaceEnvironment: 'addPlaceEnvironment', deletePlaceEnvironment: 'deletePlaceEnvironment',
  setEnvironmentForComputers: 'setEnvironmentForComputers', proveMyself: 'proveMyself',
}))
vi.mock('../../../storage/pages/filesToolData', () => ({ useWorkspaces: () => ({ workspaces: [{ id: 'w', name: 'site', repoUrl: 'https://github.com/acme/site' }] }) }))
vi.mock('react-router', () => ({ useSearchParams: () => [new URLSearchParams(window.location.search), data.url] }))

import { SecretsTool } from '../SecretsTool'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

const place = { type: 'project' as const, id: 'p1' }
const sam = { id: 'u1', name: 'Sam' }
const secret = (over: Record<string, unknown> = {}) => ({
  name: 'STAGING_DEPLOY_KEY', kind: 'file', description: 'ssh key for deploy@staging', issuer: '', renewAt: '', rotateBy: new Date('2026-11-01T00:00:00Z'),
  rotation: 'due_soon', changedAt: new Date('2026-10-03T00:00:00Z'), changedBy: sam, usedBy: [{ id: 'w1', name: 'deploy-staging', enabled: true }], ...over,
})
const variable = { name: 'STAGING_HOST', value: 'staging.example.com', changedAt: new Date('2026-10-14T00:00:00Z'), changedBy: sam, usedBy: [] }
const environment = (name: string, over: Record<string, unknown> = {}) => ({ name, secrets: 0, variables: 0, overdue: 0, dueSoon: 0, forComputers: null, held: 0, ...over })

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/')
  data.errors = {}
  data.asked = []
  data.environments = { mayChange: true, computersOn: true, environments: [environment('Default')] }
  data.secrets = { mayChange: true, secrets: [secret(), secret({ name: 'GITHUB_TOKEN', kind: 'from_github', description: 'per run', rotateBy: null, rotation: 'none', changedAt: null, changedBy: null, usedBy: [] })] }
  data.variables = { mayChange: true, variables: [variable] }
})

describe('the Secrets tab @SC-1935', () => {
  it('shows the kind of each value, never a value, with rotation and used by @SC-1335', () => {
    render(<SecretsTool place={place} />)
    const rows = screen.getAllByTestId('secret-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('File')
    expect(rows[0].textContent).toContain('Rotate by 1 Nov')
    expect(rows[0].textContent).toContain('deploy-staging')
    expect(rows[1].textContent).toContain('From GitHub')
    expect(screen.getByRole('tab', { name: 'Secrets · 2' })).toBeTruthy()
  })

  it('offers Replace and the menu to administrators, and no replace for the GitHub token @SC-1335', () => {
    render(<SecretsTool place={place} />)
    expect(screen.getByRole('button', { name: 'Add a secret' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Replace STAGING_DEPLOY_KEY' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Replace GITHUB_TOKEN' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['History', 'Turn off what uses it', 'Delete'])
  })

  it('gives others only the reading controls @SC-1335', () => {
    data.secrets = { mayChange: false, secrets: [secret()] }
    data.variables = { mayChange: false, variables: [variable] }
    render(<SecretsTool place={place} />)
    expect(screen.queryByRole('button', { name: 'Add a secret' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Replace/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['History'])
  })

  it('lists the workflows that are on before turning them off, and shows what to do next @SC-1334', async () => {
    actions.turnOffWhatUsesIt.mockResolvedValue({ workflows: [{ id: 'w1', name: 'deploy-staging', enabled: false }], runsStopped: 1, next: 'Replace it at its issuer and here, then turn the workflows back on.' })
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Turn off what uses it' }))
    expect(screen.getByTestId('turn-off-dialog').textContent).toContain('deploy-staging')
    fireEvent.click(screen.getByRole('button', { name: 'Turn off 1 workflow' }))
    await waitFor(() => expect(screen.getByTestId('turn-off-dialog').textContent).toContain('then turn the workflows back on'))
    expect(actions.turnOffWhatUsesIt).toHaveBeenCalledWith({ place, kind: 'secret', name: 'STAGING_DEPLOY_KEY' })
    expect(screen.getByTestId('turn-off-dialog').textContent).toContain('1 run in progress stopped')
  })

  it('offers Turn off what uses it when a delete is refused for use @SC-1334', async () => {
    actions.deletePlaceSecret.mockRejectedValue(Object.assign(new Error('STAGING_DEPLOY_KEY is used by deploy-staging, which is on. Nothing was changed.'), { data: { code: 'in_use' } }))
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Nothing was changed.'))
    // The question has closed: one dialog, the refusal, with the way on, which opens Turn off's own question.
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByTestId('delete-dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off what uses it' }))
    expect(screen.getByTestId('turn-off-dialog').textContent).toContain('deploy-staging')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says once that the workflows were not turned off, and turns them off on Try again @SC-1936', async () => {
    actions.turnOffWhatUsesIt.mockRejectedValueOnce(Object.assign(new Error('Failed to fetch'), { name: 'NetworkError' }))
      .mockResolvedValue({ workflows: [{ id: 'w1', name: 'deploy-staging', enabled: false }], runsStopped: 0, next: 'Replace it.' })
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Turn off what uses it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Turn off 1 workflow' }))
    expect((await screen.findByRole('alert')).textContent).toBe('HQ did not answer.')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByTestId('turn-off-dialog').textContent).toContain('Turned off: deploy-staging.'))
  })
})

describe('the Add a secret form @SC-1335', () => {
  it('asks the questions, refuses an empty form, and shows the GitHub box where there is a repository', () => {
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add a secret' }))
    const form = screen.getByTestId('add-secret-dialog')
    for (const label of ['Name', 'What it is and what it reaches', 'Where to get a new one', 'Rotate by']) expect(form.textContent).toContain(label)
    expect(form.textContent).toContain('Also set it on GitHub')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(form.textContent).toContain('Say what it is and what it reaches.')
    expect(form.textContent).toContain('Type the value or choose a file.')
  })
})

describe('the Variables tab @SC-1335', () => {
  beforeEach(() => window.history.replaceState({}, '', '/?stab=variables'))

  it('shows the value in plain sight and an Edit for administrators', () => {
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('variable-value').textContent).toBe('staging.example.com')
    expect(screen.getByRole('button', { name: 'Edit STAGING_HOST' })).toBeTruthy()
  })

  it('asks when a value looks like a secret, and can save it once told it is not', async () => {
    actions.addPlaceVariable
      .mockResolvedValueOnce({ saved: false, looksLikeSecret: 'token', question: 'This looks like a secret. Add it under Secrets instead?' })
      .mockResolvedValueOnce({ saved: true, variable: { name: 'NOTE', value: 'ghp_x' } })
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add a variable' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'NOTE' } })
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'ghp_x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Add it under Secrets instead\?/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: "It isn't a secret: save it" }))
    await waitFor(() => expect(actions.addPlaceVariable).toHaveBeenLastCalledWith({ place, name: 'NOTE', value: 'ghp_x', notASecret: true }))
  })
})

describe('each tab is its own read @SC-1335 @SC-1929', () => {
  it.each(READ_FAILURES)('%s of the variables leaves the secrets as they are, and is said in its own tab', (_, error, words) => {
    data.variables = undefined
    data.errors = { getPlaceVariables: error }
    const { unmount } = render(<SecretsTool place={place} />)
    expect(screen.getAllByTestId('secret-row')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Add a secret' })).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Variables' })).toBeTruthy()
    unmount()
    window.history.replaceState({}, '', '/?stab=variables')
    render(<SecretsTool place={place} />)
    expect(screen.getByRole('status').textContent).toContain(words)
    expect(screen.queryByText('No variables yet')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Secrets · 2' })).toBeTruthy()
  })

  it('a failed read of the secrets leaves the variables as they are', () => {
    window.history.replaceState({}, '', '/?stab=variables')
    data.secrets = undefined
    data.errors = { getPlaceSecrets: new TypeError('Failed to fetch') }
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('variable-value').textContent).toBe('staging.example.com')
    expect(screen.getByRole('button', { name: 'Add a variable' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Secrets' })).toBeTruthy()
  })

  it('while a tab is read it says Loading…, and never who may change it', () => {
    data.secrets = undefined
    render(<SecretsTool place={place} />)
    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByText('Only the administrators change these.')).toBeNull()
  })
})

describe('its environments', () => {
  const several = (mayChange = true, development: Record<string, unknown> = {}) => {
    data.environments = { mayChange, computersOn: true, environments: [environment('Default', { secrets: 1 }), environment('Development', development)] }
  }
  /** What a change of the address would make of it. */
  const addressAfter = () => (data.url.mock.lastCall![0] as (p: URLSearchParams) => URLSearchParams)(new URLSearchParams(window.location.search)).toString()

  it('shows the one in the address, and everything done there names it @SC-2652', async () => {
    several()
    window.history.replaceState({}, '', '/?env=Development')
    actions.deletePlaceSecret.mockResolvedValue({ ok: true })
    render(<SecretsTool place={place} />)
    expect((screen.getByLabelText('Environment') as HTMLSelectElement).value).toBe('Development')
    expect(data.asked).toContainEqual({ op: 'getPlaceSecrets', args: { place: { ...place, environment: 'Development' } } })
    fireEvent.click(screen.getByRole('button', { name: 'More for STAGING_DEPLOY_KEY' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(actions.deletePlaceSecret).toHaveBeenCalledWith({ place: { ...place, environment: 'Development' }, name: 'STAGING_DEPLOY_KEY' }))
  })

  it('keeps the one chosen in the address, and shows Default for one that is gone @SC-2652', () => {
    several()
    window.history.replaceState({}, '', '/?env=Gone')
    render(<SecretsTool place={place} />)
    expect(data.asked).toContainEqual({ op: 'getPlaceSecrets', args: { place } })
    fireEvent.change(screen.getByLabelText('Environment'), { target: { value: 'Development' } })
    expect(addressAfter()).toBe('env=Development')
  })

  it('adds one, refusing a name that is no name or is taken, and shows it @SC-2652', async () => {
    several()
    actions.addPlaceEnvironment.mockResolvedValue({ name: 'Staging' })
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add an environment' }))
    const form = screen.getByTestId('add-environment-dialog')
    const type = (value: string) => { fireEvent.change(screen.getByLabelText('Name'), { target: { value } }); fireEvent.click(screen.getByRole('button', { name: 'Add' })) }
    type('development')
    expect(form.textContent).toContain('There is already an environment Development.')
    type('a b  c!')
    expect(form.textContent).toContain("is not an environment's name")
    expect(actions.addPlaceEnvironment).not.toHaveBeenCalled()
    type('Staging')
    await waitFor(() => expect(actions.addPlaceEnvironment).toHaveBeenCalledWith({ place, name: 'Staging' }))
    await waitFor(() => expect(addressAfter()).toBe('env=Staging'))
  })

  it('offers to delete an empty one only, and never Default @SC-2652', async () => {
    several()
    window.history.replaceState({}, '', '/?env=Development')
    actions.deletePlaceEnvironment.mockResolvedValue({ ok: true })
    const { unmount } = render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Development' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(actions.deletePlaceEnvironment).toHaveBeenCalledWith({ place, name: 'Development' }))
    await waitFor(() => expect(addressAfter()).toBe(''))
    unmount()
    several(true, { variables: 1 })
    render(<SecretsTool place={place} />)
    expect(screen.queryByRole('button', { name: 'Delete Development' })).toBeNull()
  })

  it('someone who may not change it chooses among several, and sees no choice where there is one @SC-2652', () => {
    several(false)
    const { unmount } = render(<SecretsTool place={place} />)
    expect(screen.getByLabelText('Environment')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add an environment' })).toBeNull()
    unmount()
    data.environments = { mayChange: false, computersOn: true, environments: [environment('Default')] }
    render(<SecretsTool place={place} />)
    expect(screen.queryByLabelText('Environment')).toBeNull()
  })

  it("sets a secret on GitHub from Default's form only @SC-2652", () => {
    several()
    window.history.replaceState({}, '', '/?env=Development')
    render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add a secret' }))
    expect(screen.getByTestId('add-secret-dialog').textContent).not.toContain('Also set it on GitHub')
  })

  it('nothing is shown, or added, before it is known which environment it is of @SC-2652', () => {
    data.environments = undefined
    const { unmount } = render(<SecretsTool place={place} />)
    expect(screen.getByText('Loading…')).toBeTruthy()
    unmount()
    data.errors = { getPlaceEnvironments: new TypeError('Failed to fetch') }
    render(<SecretsTool place={place} />)
    expect(screen.getByText(/The environments could not be read/)).toBeTruthy()
    expect(screen.queryByTestId('secret-row')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add a secret' })).toBeNull()
  })
})

describe('what Computers may use', () => {
  const LABEL = 'Computers may use this environment'
  const turnOn = (password: string) => {
    fireEvent.click(screen.getByRole('switch', { name: LABEL }))
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: password } })
    fireEvent.click(screen.getByRole('button', { name: 'Let Computers use it' }))
  }

  it('is turned on with the password, after saying who can then read it @SC-2653', async () => {
    actions.proveMyself.mockResolvedValue({ proof: 'proof-1', until: new Date() })
    actions.setEnvironmentForComputers.mockResolvedValue({ on: true })
    render(<SecretsTool place={place} />)
    turnOn('right')
    const dialog = screen.getByTestId('let-computers-dialog')
    for (const words of ['Agents, and code they write or install', 'everyone who works in the project', 'their model provider', "doesn't take back what a Computer or an agent has already read", 'agenthix hq reset-password']) expect(dialog.textContent).toContain(words)
    await waitFor(() => expect(actions.setEnvironmentForComputers).toHaveBeenCalledWith({ place, name: 'Default', on: true, proof: 'proof-1' }))
    expect(actions.proveMyself).toHaveBeenCalledWith({ password: 'right' })
    await waitFor(() => expect(screen.queryByTestId('let-computers-dialog')).toBeNull())
  })

  it('a wrong password is said under the field, and nothing is turned on @SC-2653', async () => {
    actions.proveMyself.mockRejectedValue(Object.assign(new Error('Your password is not right.'), { statusCode: 400 }))
    render(<SecretsTool place={place} />)
    turnOn('wrong')
    expect(await screen.findByText('Your password is not right.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(actions.setEnvironmentForComputers).not.toHaveBeenCalled()
  })

  it('any other failure is said in a dialog @SC-2653', async () => {
    actions.proveMyself.mockRejectedValue(Object.assign(new Error('Too many wrong passwords. Try again in 15 minutes.'), { statusCode: 429 }))
    render(<SecretsTool place={place} />)
    turnOn('x')
    expect((await screen.findByRole('alert')).textContent).toContain('Too many wrong passwords')
  })

  it('says who turned it on, and is turned off without a password @SC-2653', async () => {
    data.environments = { mayChange: true, computersOn: true, environments: [environment('Default', { forComputers: { by: { id: 'u2', name: 'Ana' }, at: new Date('2026-12-24T00:00:00Z') } })] }
    actions.setEnvironmentForComputers.mockResolvedValue({ on: false })
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('for-computers').textContent).toContain('Turned on by Ana, 24 Dec.')
    expect(document.body.textContent).toContain("Agents on this project's Computers can read them.")
    expect(document.body.textContent).not.toContain('Agents see their names only')
    expect(screen.getByRole('option', { name: 'Default · Computers may use it' })).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: LABEL }))
    await waitFor(() => expect(actions.setEnvironmentForComputers).toHaveBeenCalledWith({ place, name: 'Default', on: false }))
  })

  it('off, it says who still has the values only when a Computer does @SC-2653', () => {
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('for-computers').textContent).toContain("New ones don't get its secrets and variables.")
    expect(screen.getByTestId('for-computers').textContent).not.toContain('still')
    cleanup()
    data.environments = { mayChange: true, computersOn: true, environments: [environment('Default', { held: 1 })] }
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('for-computers').textContent).toContain('One that was given them earlier still has them, until it is released.')
    expect(document.body.textContent).not.toContain('Agents see their names only')
  })

  it('is left out where the organisation has no Computers, unless it is on @SC-2653', () => {
    data.environments = { mayChange: true, computersOn: false, environments: [environment('Default')] }
    render(<SecretsTool place={place} />)
    expect(screen.queryByRole('switch', { name: LABEL })).toBeNull()
    cleanup()
    data.environments = { mayChange: true, computersOn: false, environments: [environment('Default', { forComputers: { by: null, at: new Date('2026-12-24T00:00:00Z') } })] }
    render(<SecretsTool place={place} />)
    expect(screen.getByTestId('for-computers').textContent).toContain('Computers are off in this organisation.')
    expect(document.body.textContent).toContain('Agents see their names only')
  })

  it('is refused to others with the reason, and is not in a person’s own storage @SC-2653', () => {
    data.environments = { mayChange: false, computersOn: true, environments: [environment('Default')] }
    const { unmount } = render(<SecretsTool place={place} />)
    fireEvent.click(screen.getByRole('switch', { name: LABEL }))
    expect(screen.queryByTestId('let-computers-dialog')).toBeNull()
    expect(screen.getByRole('dialog').textContent).toContain("Only this project's administrators")
    unmount()
    render(<SecretsTool place={{ type: 'user', id: 'u1' }} />)
    expect(screen.queryByRole('switch', { name: LABEL })).toBeNull()
  })
})
