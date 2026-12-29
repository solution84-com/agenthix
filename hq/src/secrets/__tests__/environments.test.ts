/** A place's environments: one name holds another value in each, and nothing crosses from one to another. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const admins = vi.hoisted(() => new Set<string>())
vi.mock('../access', async () => {
  const { refuse } = await import('../refusal')
  return {
    requireAdministerPlace: async (_p: unknown, userId: string, what: string) => {
      if (!admins.has(userId)) refuse('not_allowed', `${what} is for this project's administrators: ask one of them.`)
    },
  }
})
vi.mock('../rotation', () => ({ clearRotationNotice: async () => {} }))

import { useSecretsDb } from '../db'
import type { Place } from '../place'
import { SecretsRefusal } from '../refusal'
import { addSecret, deleteSecret, environmentForComputer, listSecrets, replaceSecret, recordPrinted, recordUse, secretHistory, valuesForRun, valuesToMask } from '../store'
import { addVariable, listVariables, variableValuesForRun } from '../variables'
import { addEnvironment, deleteEnvironment, environmentNames, environmentsForComputers, namesOfEnvironment, setForComputers } from '../environments'
import { FakeSecretsDb } from './fakeSecretsDb'

const CANARY = 'CANARY-7f3a-not-a-real-secret-91c2'
const P: Place = { type: 'project', id: 'p1' }
const PRODUCTION = { ...P, environment: 'Production' }
const STAGING = { ...P, environment: 'Staging' }
const OTHER: Place = { type: 'project', id: 'p2' }
const ADMIN = 'admin-1'
const MEMBER = 'member-1'
const text = (t: string) => ({ kind: 'text' as const, text: t })
const DESC = { description: 'Deploys to staging over ssh', issuer: 'the staging server', renewAt: 'ops runbook' }

let db: FakeSecretsDb

beforeEach(() => {
  vi.stubEnv('SECRETS_MASTER_KEY', Buffer.alloc(32, 7).toString('base64'))
  admins.clear()
  admins.add(ADMIN)
  db = new FakeSecretsDb()
  useSecretsDb(db)
})

afterEach(() => {
  useSecretsDb(null)
  vi.unstubAllEnvs()
})

async function refusal(p: Promise<unknown>): Promise<SecretsRefusal> {
  const err = await p.then(() => null, e => e)
  expect(err).toBeInstanceOf(SecretsRefusal)
  expect((err as Error).message).toMatch(/Nothing was changed\.$/)
  expect((err as Error).message).not.toContain(CANARY)
  return err as SecretsRefusal
}

const key = (t: string) => ({ name: 'KEY', value: text(t), ...DESC })
const valueIn = async (shelf: Place) => (await valuesForRun(shelf, ['KEY'])).get('KEY')!.toString()

describe('a place’s environments @SC-2652', () => {
  it('starts with Default, which holds what a place without others has', async () => {
    expect(await environmentNames(P)).toEqual(['Default'])
    await addSecret(P, ADMIN, key(CANARY))
    expect(await valueIn({ ...P, environment: 'Default' } as Place)).toBe(CANARY)
  })

  it('adds one for an administrator only, by a plain name not already there in other capitals', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    expect(await environmentNames(P)).toEqual(['Default', 'Production'])
    expect(await environmentNames(OTHER)).toEqual(['Default'])
    expect((await refusal(addEnvironment(P, MEMBER, 'Staging'))).code).toBe('not_allowed')
    for (const same of ['Production', 'production', 'default']) expect((await refusal(addEnvironment(P, ADMIN, same))).code).toBe('exists')
    for (const bad of ['', '../x', 'a\nb', 'x'.repeat(41)]) expect((await refusal(addEnvironment(P, ADMIN, bad))).code).toBe('invalid')
  })

  it('keeps one name’s values apart, and refuses one the environment has not rather than taking another’s', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addEnvironment(P, ADMIN, 'Staging')
    await addSecret(PRODUCTION, ADMIN, key('CANARY-production'))
    await addSecret(STAGING, ADMIN, key('CANARY-staging'))
    await addVariable(PRODUCTION, ADMIN, 'HOST_NAME', 'example.com')
    expect([await valueIn(PRODUCTION), await valueIn(STAGING)]).toEqual(['CANARY-production', 'CANARY-staging'])
    expect(await refusal(valuesForRun(P, ['KEY']))).toMatchObject({ code: 'not_found', message: expect.stringContaining('The environment Default has no secret KEY') })
    expect((await refusal(variableValuesForRun(STAGING, ['HOST_NAME']))).message).toContain('The environment Staging has no variable HOST_NAME')
    expect([await listSecrets(P), await listVariables(STAGING)]).toEqual([[], []])
    expect(await namesOfEnvironment(P, 'Production')).toEqual({ secretNames: ['KEY'], variableNames: ['HOST_NAME'] })
    expect(await namesOfEnvironment(P, 'Preview')).toBeNull()
  })

  it('refuses a secret or a variable for an environment the place has not', async () => {
    expect((await refusal(addSecret(PRODUCTION, ADMIN, key('x')))).code).toBe('not_found')
    expect((await refusal(addVariable(PRODUCTION, ADMIN, 'HOST_NAME', 'x'))).code).toBe('not_found')
  })

  it('can’t read a stored value moved to another environment', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addSecret(PRODUCTION, ADMIN, key(CANARY))
    db.secretRows[0].place = P
    expect((await refusal(valuesForRun(P, ['KEY']))).code).toBe('unreadable')
  })

  it('gives masking every environment’s values, and no other place’s', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addSecret(P, ADMIN, key('CANARY-default'))
    await addSecret(PRODUCTION, ADMIN, key('CANARY-production'))
    await addSecret(OTHER, ADMIN, key('CANARY-other'))
    expect((await valuesToMask(P)).map(v => [v.name, v.environment, v.value.toString()])).toEqual([
      ['KEY', 'Default', 'CANARY-default'], ['KEY', 'Production', 'CANARY-production'],
    ])
  })

  it('records a use and a leak against the environment it came from', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addSecret(P, ADMIN, key('a'))
    await addSecret(PRODUCTION, ADMIN, key('b'))
    await recordUse(P, 'run-1', ['KEY'], MEMBER)
    await recordPrinted(P, 'run-1', ['KEY (Production)'])
    expect((await secretHistory(P, 'KEY')).map(r => r.action)).toEqual(['USED', 'SET'])
    expect((await secretHistory(PRODUCTION, 'KEY')).map(r => r.action)).toEqual(['PRINTED', 'SET'])
  })

  it('lets a secret be deleted while a workflow uses the same name of another environment, not its own', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addSecret(P, ADMIN, key('a'))
    await addSecret(PRODUCTION, ADMIN, key('b'))
    db.approve(P, { workflowId: 'w1', workflowName: 'deploy', enabled: true, definition: { environment: 'Production', steps: [{ secrets: ['KEY'] }], variables: [] } } as never)
    expect((await refusal(deleteSecret(PRODUCTION, ADMIN, 'KEY'))).code).toBe('in_use')
    await deleteSecret(P, ADMIN, 'KEY')
    expect(await valueIn(PRODUCTION)).toBe('b')
  })

  it('deletes only an empty one that no approved workflow uses, and never Default', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addVariable(PRODUCTION, ADMIN, 'HOST_NAME', 'x')
    expect((await refusal(deleteEnvironment(PRODUCTION, ADMIN))).code).toBe('in_use')
    db.variableRows = []
    db.approve(P, { workflowId: 'w1', workflowName: 'deploy', enabled: false, definition: { environment: 'Production', steps: [], variables: [] } } as never)
    expect(await refusal(deleteEnvironment(PRODUCTION, ADMIN))).toMatchObject({ code: 'in_use', message: expect.stringContaining('deploy') })
    db.versions.clear()
    expect((await refusal(deleteEnvironment(PRODUCTION, MEMBER))).code).toBe('not_allowed')
    expect((await refusal(deleteEnvironment(P, ADMIN))).code).toBe('invalid')
    await deleteEnvironment(PRODUCTION, ADMIN)
    expect(await environmentNames(P)).toEqual(['Default'])
  })

  it('keeps one whose values a Computer still has, and says to release that first @SC-2687', async () => {
    await addEnvironment(P, ADMIN, 'Production')
    db.holding = { on: true, environments: ['Production', 'Staging'] }
    expect(await refusal(deleteEnvironment(PRODUCTION, ADMIN))).toMatchObject({ code: 'in_use', message: expect.stringContaining('A Computer of this project still has the values of Production: release it') })
    db.holding = { on: true, environments: ['Production', 'Production'] }
    expect((await refusal(deleteEnvironment(PRODUCTION, ADMIN))).message).toContain('2 Computers of this project still have the values of Production: release them')
    db.holding = { on: true, environments: ['Staging'] }
    await deleteEnvironment(PRODUCTION, ADMIN)
    expect(await environmentNames(P)).toEqual(['Default'])
  })
})

describe('*Computers may use this environment* @SC-2653', () => {
  const proven = () => {}
  const unproven = () => { throw new Error('prove') }
  const given = () => environmentForComputer('p1', 'Production', MEMBER)

  beforeEach(async () => {
    await addEnvironment(P, ADMIN, 'Production')
    await addSecret(P, ADMIN, key('CANARY-default'))
    await addSecret(PRODUCTION, ADMIN, key('CANARY-production'))
    await addVariable(PRODUCTION, ADMIN, 'HOST_NAME', 'example.com')
  })

  it('is off for every environment until an administrator who proved who they are turns it on', async () => {
    expect(await environmentsForComputers(P)).toEqual([])
    expect(await given()).toBeNull()
    expect((await refusal(setForComputers(PRODUCTION, MEMBER, true, proven))).code).toBe('not_allowed')
    await expect(setForComputers(PRODUCTION, ADMIN, true, unproven)).rejects.toThrow('prove')
    expect(await given()).toBeNull()
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    expect(await environmentsForComputers(P)).toEqual(['Production'])
    expect(db.environmentRows[0]).toMatchObject({ forComputersById: ADMIN, forComputersAt: expect.any(Date) })
  })

  it('gives a Computer all of that environment and nothing of another, and records each secret given', async () => {
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    expect(await given()).toEqual({ name: 'Production', variables: { HOST_NAME: 'example.com' }, secrets: [{ name: 'KEY', base64: Buffer.from('CANARY-production').toString('base64'), file: false }] })
    expect((await secretHistory(PRODUCTION, 'KEY'))[0]).toMatchObject({ action: 'TO_COMPUTER', byUserId: MEMBER, runId: null })
    for (const other of ['Default', 'Staging', 'production', '']) expect(await environmentForComputer('p1', other, MEMBER), other).toBeNull()
    expect(await environmentForComputer('p2', 'Production', MEMBER)).toBeNull()
    expect((await secretHistory(P, 'KEY')).map(r => r.action)).toEqual(['SET'])
  })

  it('takes no proof to turn off, and nothing is given from then on', async () => {
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    await setForComputers(PRODUCTION, ADMIN, false, unproven)
    expect(await given()).toBeNull()
  })

  it('works for Default too, and stays with the environment, not its name, once that is deleted and made again', async () => {
    await setForComputers(P, ADMIN, true, proven)
    expect((await environmentForComputer('p1', 'Default', MEMBER))?.secrets).toHaveLength(1)
    expect(await environmentNames(P)).toEqual(['Default', 'Production'])
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    db.secretRows = []
    db.variableRows = []
    await deleteEnvironment(PRODUCTION, ADMIN)
    await addEnvironment(P, ADMIN, 'Production')
    expect(await given()).toBeNull()
  })

  it('is for a project only: a person’s own storage has no Computers', async () => {
    const own: Place = { type: 'user', id: 'p1' }
    expect((await refusal(setForComputers(own, ADMIN, true, proven))).code).toBe('invalid')
    expect(await environmentsForComputers(own)).toEqual([])
  })

  it('gives the rest when one value can’t be read', async () => {
    await addSecret(PRODUCTION, ADMIN, { ...key('x'), name: 'BROKEN' })
    db.secretRows.at(-1)!.ciphertext = Buffer.from('not what was stored')
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    expect((await given())!.secrets.map(s => s.name)).toEqual(['KEY'])
  })

  it('knows whether any of it has changed since a Computer was given it', async () => {
    const before = new Date(Date.now() - 1000)
    const after = new Date(Date.now() + 1000)
    expect([await db.changedSince(PRODUCTION, before), await db.changedSince(PRODUCTION, after)]).toEqual([true, false])
    db.recordRows = []
    db.changeRows = []
    await setForComputers(PRODUCTION, ADMIN, true, proven)
    await given()
    expect(await db.changedSince(PRODUCTION, before)).toBe(false)
    await replaceSecret(PRODUCTION, ADMIN, 'KEY', text('new'))
    expect([await db.changedSince(PRODUCTION, before), await db.changedSince(P, before)]).toEqual([true, false])
  })
})
