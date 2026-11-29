/**
 * A run's `attachment_copy` reaches its operation through POST /api/v1/data. It once answered 404 "Unknown operation"
 * because hq had no schema for it; here it is answered by the operation itself, which refuses a call that is not for
 * work a conversation handed to the run, and refuses an argument its schema does not accept.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { CapabilityClaims } from '@agenthix/core'
import { prisma } from '../../../test/db'
import { createAgent, createProject, createTestTask, createUserWithRole } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))

import { addRun } from '../../../test/fakes/siteRuntimeStore'
import { dataHandler } from '../dataApi'
import { signCapability } from '../../identity/tokenService'
import { ensureHqSigningKey } from '../../identity/signingKeyService'
import { hashCredential } from '../../../sites/credentials'

const SITE = 'site-attachment-copy'
const CREDENTIAL = 'smc_data_credential'

function response() {
  // `any`: the handler answers several JSON shapes, which the tests read field by field.
  const r = { code: 200, body: undefined as any, status(c: number) { r.code = c; return r }, json(b: unknown) { r.body = b; return r } }
  return r
}
// The Wasp API type wants Express's request and response; these pass the fields the handler reads.
async function call(headers: Record<string, string>, body: unknown) {
  const r = response()
  await (dataHandler as unknown as (req: unknown, res: unknown, ctx: unknown) => Promise<void>)({ headers, body }, r, {})
  return r
}

let user: { id: string }
let agentId: string
let project: { id: string }
let task: { id: string }

async function capability(over: Partial<Omit<CapabilityClaims, 'tokenType'>> = {}) {
  return (await signCapability({
    userId: user.id, runner: { kind: 'project', projectId: project.id }, startedBy: 'person', agentId, sessionId: 's1',
    projectId: project.id, workspaceId: null, taskId: task.id, role: null, siteId: SITE,
    permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
    ...over,
  })).token
}
async function headers(over: Partial<Omit<CapabilityClaims, 'tokenType'>> = {}) {
  return { authorization: `Bearer ${CREDENTIAL}`, 'x-site-id': SITE, 'x-run-capability': await capability(over) }
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await ensureHqSigningKey()
  await prisma.executionSite.create({ data: { siteId: SITE, label: 'Data site', credentialHash: hashCredential(CREDENTIAL) } })
  // Every call is checked against the run's person (adr-0101): an admin, a member of the project, whose chat s1 is.
  user = await createUserWithRole('ADMIN')
  agentId = (await createAgent()).id
  project = await createProject()
  await prisma.projectMember.create({ data: { projectId: project.id, userId: user.id } })
  await prisma.agentSession.create({ data: { id: 's1', userId: user.id, agentId, sessionType: 'chat' } })
  task = await createTestTask({ data: { title: 'A task', projectId: project.id, number: 1, onBehalfOfUserId: user.id } })
})


describe('attachment_copy on the data path @SC-2267', () => {
  it('reaches the operation: its own refusal, not an unknown operation', async () => {
    const r = await call(await headers(), { operation: 'attachment_copy', args: { id: '20261124T101200456Z-3f2e1d0c', to: 'files/reports', runId: 'r1' } })
    expect(r.body.error).not.toContain('Unknown operation')
    expect(r).toMatchObject({ code: 403 })
    expect(r.body.error).toContain('attachment_copy is for work a conversation handed to you')
  })

  it('a run of the capability that serves no conversation is refused the same way', async () => {
    addRun(SITE, { id: 'r1', sessionId: 's1', taskId: task.id })
    const r = await call(await headers(), { operation: 'attachment_copy', args: { id: '20261124T101200456Z-3f2e1d0c', to: 'files/reports', runId: 'r1' } })
    expect(r).toMatchObject({ code: 403 })
  })

  it.each([
    ['no folder', { id: '20261124T101200456Z-3f2e1d0c' }],
    ['an id past its length', { id: 'x'.repeat(65), to: 'files' }],
  ])('400s %s, before the operation', async (_what, args) => {
    expect((await call(await headers(), { operation: 'attachment_copy', args })).code).toBe(400)
  })
})
