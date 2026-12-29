/**
 * What `list_workflows` and `workflow_run` answer an agent's run (workflows spec part 1, *The agent's tools*), against the
 * real test database: the place's workflows by name with what each needs and never a value, only to a run whose person
 * may read the place, and a run of this place alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createTestTask, createUser, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 9).toString('base64')

import type { WorkflowReadFilesResult } from '@agenthix/core'
import { readProposal } from '../proposalContent'
import { storeVersion } from '../propose'
import { approveWorkflowVersion } from '../approve'
import { listWorkflowsOp, workflowRunOp } from '../agentTools'
import { addSecret } from '../../secrets/store'
import { addVariable } from '../../secrets/variables'
import { addRun } from '../../test/fakes/siteRuntimeStore'
import { claims } from '../../server/controlplane/__tests__/controlPlaneFixtures'
import type { CallerContext } from '../../server/controlplane/types'

const CANARY = 'CANARY-list-workflows-secret-3b7e'
const VARIABLE = 'staging.canary.example.com'
const DIGEST = `sha256:${'1'.repeat(64)}`
const DESC = { description: 'Deploys to staging', issuer: 'staging', renewAt: '' }

let place: { type: 'project'; id: string }
let admin: { id: string }
let member: { id: string }
let viewer: { id: string }
let outsider: { id: string }
let siteId: string
let approved: string | undefined

async function propose(def: Record<string, unknown>, approve: boolean) {
  const sites = {
    async readFiles(): Promise<WorkflowReadFilesResult> {
      return { ok: true, files: [{ path: 'workflow.yaml', contentBase64: Buffer.from(JSON.stringify(def)).toString('base64'), executable: false }] }
    },
  }
  const read = await readProposal('site', { ownerType: 'project', ownerId: place.id, workspaceId: null }, 'workflow.yaml', {
    sites, readYaml: (t) => ({ ok: true, data: JSON.parse(t) }),
    environment: async (name) => (name === 'Default' ? { secretNames: ['KEY', 'OTHER'], variableNames: ['STAGING_HOST'] } : null), executorImageDigest: DIGEST,
  })
  if (!read.ok) throw new Error(read.message)
  const result = await storeVersion(place, read.proposal, { kind: 'starter' }, () => {})
  await prisma.workflowVersion.updateMany({ where: { hash: result.hash }, data: { checkFlags: [], cardMayApprove: true } })
  const workflow = await prisma.workflow.findFirstOrThrow({ where: { placeId: place.id, name: result.workflow } })
  if (approve) await approveWorkflowVersion({ workflowId: workflow.id, hash: result.hash, via: 'review' }, { kind: 'person', userId: admin.id })
  return workflow.id
}

const deploy = (run: string) => ({
  name: 'deploy', description: 'Deploys to staging', variables: ['STAGING_HOST'], parameters: [{ name: 'ref', pattern: '^[a-z]{1,20}$' }],
  steps: [{ name: 'Build', run }, { name: 'Upload', run: 'true', secrets: ['KEY', 'OTHER'] }],
})

/** A run of an agent on behalf of `person`, as its capability says, in the place's project. */
async function runOf(person: { id: string }, runId = 'agent-run-1'): Promise<CallerContext> {
  const task = await createTestTask({ data: { title: 'T', projectId: place.id, number: Math.floor(Math.random() * 1e6), onBehalfOfUserId: person.id } })
  addRun(siteId, { id: runId, sessionId: 's1', taskId: task.id, status: 'RUNNING' })
  return { kind: 'run', claims: claims({ siteId, sessionId: 's1', taskId: task.id, projectId: place.id, runner: { kind: 'project', projectId: place.id }, role: null }) }
}

beforeEach(async () => {
  approved = undefined
  const project = await createProject({ accessLevel: 'PRIVATE' })
  place = { type: 'project', id: project.id }
  admin = await createUser()
  member = await createUser()
  viewer = await createUser()
  outsider = await createUser()
  await joinProjectAs(project.id, admin.id, 'ADMIN')
  await joinProjectAs(project.id, member.id, 'MEMBER')
  await joinProjectAs(project.id, viewer.id, 'VIEWER')
  await addSecret(place, admin.id, { name: 'KEY', value: { kind: 'text', text: CANARY }, ...DESC })
  await addSecret(place, admin.id, { name: 'OTHER', value: { kind: 'text', text: CANARY }, ...DESC })
  await addVariable(place, admin.id, 'STAGING_HOST', VARIABLE)
  siteId = (await prisma.project.findUniqueOrThrow({ where: { id: project.id }, select: { executionSite: { select: { siteId: true } } } })).executionSite!.siteId
})

describe('list_workflows @SC-1303', () => {
  it('answers each workflow by name with its approved version, parameters, secrets and variables, and the version waiting, with no value', async () => {
    await propose(deploy('true'), true)
    await propose(deploy('echo changed'), false)
    await propose({ name: 'nightly', description: 'Runs at night', steps: [{ name: 'Go', run: 'true' }] }, false)
    const answer = await listWorkflowsOp(await runOf(member), { runId: 'agent-run-1' })
    expect(answer.workflows).toEqual([
      {
        name: 'deploy', description: 'Deploys to staging', enabled: true, approvedVersion: 1,
        parameters: [{ kind: 'pattern', name: 'ref', pattern: '^[a-z]{1,20}$' }], secrets: ['KEY', 'OTHER'], variables: ['STAGING_HOST'], waitingVersion: 2,
      },
      { name: 'nightly', description: 'Runs at night', enabled: false, approvedVersion: null, parameters: [], secrets: [], variables: [], waitingVersion: 1 },
    ])
    expect(JSON.stringify(answer)).not.toContain(CANARY)
    expect(JSON.stringify(answer)).not.toContain(VARIABLE)
  })

  it('answers a place with no workflows with none', async () => {
    expect(await listWorkflowsOp(await runOf(member), { runId: 'agent-run-1' })).toEqual({ workflows: [] })
  })

  it.each([['a Viewer', () => viewer], ['someone outside the project', () => outsider]])('refuses a run whose person is %s', async (_who, person) => {
    await propose(deploy('true'), true)
    await expect(listWorkflowsOp(await runOf(person()), { runId: 'agent-run-1' })).rejects.toMatchObject({ code: 'forbidden', message: expect.stringMatching(/can't read this place's workflows/) })
  })

  it('refuses a run that is not the capability\'s own, or has ended', async () => {
    const ctx = await runOf(member)
    await expect(listWorkflowsOp(ctx, { runId: 'someone-elses' })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(listWorkflowsOp(ctx, {})).rejects.toMatchObject({ code: 'invalid' })
    addRun(siteId, { id: 'ended-run', sessionId: 's1', taskId: (ctx as { claims: { taskId: string } }).claims.taskId, status: 'COMPLETED' })
    await expect(listWorkflowsOp(ctx, { runId: 'ended-run' })).rejects.toMatchObject({ code: 'invalid', message: 'This run has already ended' })
  })
})

describe('workflow_run @SC-1303', () => {
  async function finishedRun(onPlace = place.id) {
    approved ??= await propose(deploy('true'), true)
    const workflowId = approved
    const version = await prisma.workflowVersion.findFirstOrThrow({ where: { workflowId } })
    return prisma.workflowRun.create({
      data: {
        workflowId, versionId: version.id, hash: version.hash, placeType: 'project', placeId: onPlace, siteId, onBehalfOfUserId: member.id,
        state: 'FAILED', failureCode: 'step_failed', failureMessage: 'Upload exited with 1', startedAt: new Date(1_000), endedAt: new Date(4_000),
        steps: { create: [
          { index: 0, name: 'Build', state: 'PASSED', output: 'built\n', startedAt: new Date(1_000), endedAt: new Date(2_000), exitCode: 0 },
          { index: 1, name: 'Upload', state: 'FAILED', output: 'no\nway\n', startedAt: new Date(2_000), endedAt: new Date(4_000), exitCode: 1 },
        ] },
      },
    })
  }

  it("answers a run of this place with its version, state, why it failed, each step's time and output, and no more", async () => {
    const run = await finishedRun()
    const answer = await workflowRunOp(await runOf(member), { id: run.id, runId: 'agent-run-1' })
    expect(answer).toEqual({
      id: run.id, workflow: 'deploy', version: 1, state: 'failed', failure: 'Upload exited with 1', durationMs: 3_000,
      steps: [
        { name: 'Build', state: 'passed', durationMs: 1_000, exitCode: 0, output: 'built\n' },
        { name: 'Upload', state: 'failed', durationMs: 2_000, exitCode: 1, output: 'no\nway\n' },
      ],
      filesChanged: [], conflicts: [],
    })
  })

  it('refuses a run of another place, one that does not exist, and a person who may not read', async () => {
    const other = await createProject({ accessLevel: 'PRIVATE' })
    const elsewhere = await finishedRun(other.id)
    const ctx = await runOf(member)
    await expect(workflowRunOp(ctx, { id: elsewhere.id, runId: 'agent-run-1' }))
      .rejects.toMatchObject({ code: 'not_found', message: 'There is no such workflow run in this place' })
    await expect(workflowRunOp(ctx, { id: 'no-such-run', runId: 'agent-run-1' })).rejects.toMatchObject({ code: 'not_found' })
    const own = await finishedRun()
    await expect(workflowRunOp(await runOf(viewer, 'viewers-run'), { id: own.id, runId: 'viewers-run' })).rejects.toMatchObject({ code: 'forbidden' })
  })
})
