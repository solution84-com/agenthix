/**
 * Runs against the real test database (spec part 2, *From run to result*, hq's steps 1–3 and 7): the checks before a
 * run, what the run instruction carries and what it never does, the record of use, the step events and the result,
 * the agent's limit, stopping, and the switch's history. The site is a stand-in that captures what it is sent. Every
 * value is a canary.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser, joinProjectAs } from '../../test/factories'
import { withFeature } from '../../test/withFeature'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
// The site's answer for the workspace's connection: none, so the mint gate refuses GITHUB_TOKEN.
// The token's issuer: revoking one is asked of GitHub, which a test never reaches.
const revoked = vi.hoisted(() => [] as string[])
vi.mock('../../github/mintGate', async () => ({
  ...(await vi.importActual<object>('../../github/mintGate')),
  revokeGateToken: vi.fn(async (token: string) => { revoked.push(token); return true }),
}))
vi.mock('../../storage/workspaceStore', async () => ({
  ...(await vi.importActual<object>('../../storage/workspaceStore')),
  getRepoForTarget: vi.fn(async () => null),
}))

process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 9).toString('base64')

import type { WorkflowReadFilesResult, WorkflowRunInstruction } from '@agenthix/core'
import { readProposal } from '../proposalContent'
import { storeVersion } from '../propose'
import { approveWorkflowVersion } from '../approve'
import { setWorkflowEnabled, turnOffWorkflows, listWorkflowSwitches } from '../switch'
import { startWorkflowRun, stopWorkflowRun, type RunDeps, type RunStarter } from '../runs'
import { handleWorkflowResultEvent, handleWorkflowStepEvent } from '../runsEvents'
import { addSecret, replaceSecret } from '../../secrets/store'
import { addEnvironment, namesOfEnvironment } from '../../secrets/environments'
import { addVariable } from '../../secrets/variables'
import { maskFormHmac } from '../runsMasking'
import { encryptBytesBound } from '../../server/crypto/secretCrypto'
import { mintedTokenAssociatedData } from '../integrationValues'

const CANARY = 'CANARY-7c1a-not-a-real-secret-55e2'
const OTHER = 'CANARY-other-secret-of-the-place-91'
const DIGEST = `sha256:${'1'.repeat(64)}`
const DESC = { description: 'Deploys to staging', issuer: 'staging', renewAt: '' }

const definition = {
  name: 'deploy',
  description: 'Deploy',
  variables: ['STAGING_HOST'],
  parameters: [{ name: 'ref', pattern: '^[a-z]{1,20}$' }],
  steps: [
    { name: 'Build', run: 'true' },
    { name: 'Upload', run: 'true', secrets: ['KEY'] },
  ],
}

type Sent = { siteId: string; instruction: WorkflowRunInstruction }

function standInSite(answer: 'accepted' | 'refused' | 'unreachable' = 'accepted') {
  const sent: Sent[] = []
  const stops: string[] = []
  const deps: RunDeps = {
    site: {
      async run(siteId, instruction) {
        sent.push({ siteId, instruction })
        return answer === 'refused' ? { sent: 'refused', message: 'This site is busy. Nothing was changed.' } : { sent: answer }
      },
      async get() { return null },
    },
    stop: { async stop(_siteId, p) { stops.push(p.runId); return { stopped: true, reached: true } } },
  }
  return { deps, sent, stops }
}

let place: { type: 'project'; id: string }
let admin: { id: string }
let member: { id: string }
let viewer: { id: string }
let workflowId: string
let siteId: string

async function proposeAndApprove(def: Record<string, unknown> = definition, approver = admin.id) {
  const sites = {
    async readFiles(): Promise<WorkflowReadFilesResult> {
      return { ok: true, files: [{ path: 'workflow.yaml', contentBase64: Buffer.from(JSON.stringify(def)).toString('base64'), executable: false }] }
    },
  }
  const read = await readProposal('site', { ownerType: 'project', ownerId: place.id, workspaceId: null }, 'workflow.yaml', {
    sites, readYaml: (t) => ({ ok: true, data: JSON.parse(t) }),
    environment: (name) => namesOfEnvironment(place, name), executorImageDigest: DIGEST,
  })
  if (!read.ok) throw new Error(read.message)
  const result = await storeVersion(place, read.proposal, { kind: 'starter' }, () => {})
  await prisma.workflowVersion.updateMany({ where: { hash: result.hash }, data: { checkFlags: [], cardMayApprove: true } })
  const workflow = await prisma.workflow.findFirstOrThrow({ where: { placeId: place.id, name: result.workflow } })
  await approveWorkflowVersion({ workflowId: workflow.id, hash: result.hash, via: 'review' }, { kind: 'person', userId: approver })
  return workflow.id
}

const workspace = () => ({ ownerType: 'project' as const, ownerId: place.id, workspaceId: null })
const asPerson = (userId: string): RunStarter => ({ kind: 'person', userId })
const asAgent = (n = 1): RunStarter => ({ kind: 'agent', agentId: 'agent-1', agentRunId: `agent-run-${n}`, onBehalfOfUserId: member.id, sessionId: 'session-1' })

function start(starter: RunStarter, deps: RunDeps, parameters: Record<string, unknown> = { ref: 'main' }) {
  return startWorkflowRun({ place, workspace: workspace(), workflow: { name: 'deploy' }, parameters, starter }, deps)
}

beforeEach(async () => {
  const project = await createProject()
  place = { type: 'project', id: project.id }
  admin = await createUser()
  member = await createUser()
  viewer = await createUser()
  await joinProjectAs(project.id, admin.id, 'ADMIN')
  await joinProjectAs(project.id, member.id, 'MEMBER')
  await joinProjectAs(project.id, viewer.id, 'VIEWER')
  await addSecret(place, admin.id, { name: 'KEY', value: { kind: 'text', text: CANARY }, ...DESC })
  await addSecret(place, admin.id, { name: 'OTHER', value: { kind: 'text', text: OTHER }, ...DESC })
  await addVariable(place, admin.id, 'STAGING_HOST', 'staging.example.com')
  workflowId = await proposeAndApprove()
  siteId = (await prisma.project.findUniqueOrThrow({ where: { id: project.id }, select: { executionSite: { select: { siteId: true } } } })).executionSite!.siteId
})

describe('starting a run', () => {
  it('sends each step only the secrets it names, the variables, the checked parameters and the image @SC-1293', async () => {
    const { deps, sent } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    expect(sent).toHaveLength(1)
    const ins = sent[0].instruction
    expect(sent[0].siteId).toBe(siteId)
    expect(ins.runId).toBe(runId)
    expect(ins.steps).toEqual([{ secrets: {} }, { secrets: { KEY: Buffer.from(CANARY).toString('base64') } }])
    expect(ins.variables).toEqual({ STAGING_HOST: 'staging.example.com' })
    expect(ins.parameters).toEqual({ ref: 'main' })
    expect(ins.executorImageDigest).toBe(DIGEST)
    const run = await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId }, include: { steps: true } })
    expect(run).toMatchObject({ state: 'WAITING', onBehalfOfUserId: member.id, agentId: null, siteId })
    expect(run.steps.map((s) => s.name).sort()).toEqual(['Build', 'Upload'])
  })

  withFeature('livePreview', () => {
    it('aimed at a live preview, goes to the site it runs on and names it, recorded there', async () => {
      const { deps, sent } = standInSite()
      const { runId } = await startWorkflowRun({
        place, workspace: workspace(), workflow: { name: 'deploy' }, parameters: { ref: 'main' }, starter: asPerson(member.id),
        livePreview: { id: 'lp-1', siteId: 'preview-site' },
      }, deps)
      expect(sent.map(x => x.siteId)).toEqual(['preview-site'])
      expect(sent[0].instruction.livePreview).toEqual({ livePreviewId: 'lp-1' })
      expect(await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ siteId: 'preview-site' })
    })
  })

  it("aimed at a live preview while its flag is off, is refused as not available, and records and sends nothing", async () => {
    const { deps, sent } = standInSite()
    await expect(startWorkflowRun({
      place, workspace: workspace(), workflow: { name: 'deploy' }, parameters: { ref: 'main' }, starter: asPerson(member.id),
      livePreview: { id: 'lp-1', siteId: 'preview-site' },
    }, deps)).rejects.toMatchObject({ statusCode: 404 })
    expect(sent).toEqual([])
    expect(await prisma.workflowRun.count()).toBe(0)
  })

  it('aimed at no live preview, names none', async () => {
    const { deps, sent } = standInSite()
    await start(asPerson(member.id), deps)
    expect(sent[0].instruction).not.toHaveProperty('livePreview')
  })

  it('masks every secret of the place, but sends no other secret in any form @SC-1293', async () => {
    const { deps, sent } = standInSite()
    await start(asPerson(member.id), deps)
    const ins = sent[0].instruction
    const key = Buffer.from(ins.masking.key, 'base64')
    const names = new Set(ins.masking.forms.map((f) => f.secretName))
    expect(names).toEqual(new Set(['KEY', 'OTHER']))
    expect(ins.masking.forms).toContainEqual(expect.objectContaining({ length: OTHER.length, hmac: maskFormHmac(key, Buffer.from(OTHER)), secretName: 'OTHER', class: 'raw' }))
    const wire = JSON.stringify(ins)
    expect(wire.includes(OTHER)).toBe(false)
    expect(wire.includes(Buffer.from(OTHER).toString('base64'))).toBe(false)
    expect(JSON.stringify(ins.masking).includes(CANARY)).toBe(false)
  })

  it('records the use of each secret given, never of one only masked @SC-1293', async () => {
    const { deps } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    const used = await prisma.secretRecord.findMany({ where: { runId, action: 'USED' } })
    expect(used.map((u) => u.secretName)).toEqual(['KEY'])
    expect(used[0].byUserId).toBe(member.id)
  })

  it('refuses a viewer, and an agent run on behalf of one @SC-1292', async () => {
    const { deps, sent } = standInSite()
    await expect(start(asPerson(viewer.id), deps)).rejects.toMatchObject({ statusCode: 403 })
    await expect(start({ ...asAgent(), onBehalfOfUserId: viewer.id } as RunStarter, deps)).rejects.toMatchObject({ statusCode: 403 })
    expect(sent).toHaveLength(0)
  })

  it('refuses a workflow that is off, a bad parameter, and leaves nothing behind @SC-1292', async () => {
    const { deps, sent } = standInSite()
    await expect(start(asPerson(member.id), deps, { ref: '--force' })).rejects.toMatchObject({ statusCode: 422 })
    await setWorkflowEnabled(workflowId, false, { kind: 'person', userId: admin.id })
    await expect(start(asPerson(member.id), deps)).rejects.toMatchObject({ statusCode: 409 })
    expect(sent).toHaveLength(0)
    expect(await prisma.workflowRun.count({ where: { workflowId } })).toBe(0)
  })

  it('refuses a run asked from another place @SC-1292', async () => {
    const { deps } = standInSite()
    const other = await createProject()
    await joinProjectAs(other.id, member.id, 'MEMBER')
    await expect(startWorkflowRun({
      place: { type: 'project', id: other.id }, workspace: { ownerType: 'project', ownerId: other.id, workspaceId: null },
      workflow: { id: workflowId }, parameters: { ref: 'main' }, starter: asPerson(member.id),
    }, deps)).rejects.toMatchObject({ statusCode: 403 })
  })

  it('refuses a version whose stored content no longer hashes as approved @SC-1292', async () => {
    const { deps, sent } = standInSite()
    const v = await prisma.workflowVersion.findFirstOrThrow({ where: { workflowId, state: 'APPROVED' } })
    await prisma.workflowVersion.update({ where: { id: v.id }, data: { definition: { ...(v.definition as object), description: 'changed' } } })
    await expect(start(asPerson(member.id), deps)).rejects.toMatchObject({ statusCode: 409 })
    expect(sent).toHaveLength(0)
  })

  it('stops an agent at its runs for the hour, and not a person @SC-1292', async () => {
    const { deps } = standInSite()
    await prisma.workflow.update({ where: { id: workflowId }, data: { agentRunsPerHour: 2 } })
    await start(asAgent(1), deps)
    await start(asAgent(2), deps)
    await expect(start(asAgent(3), deps)).rejects.toMatchObject({ statusCode: 429 })
    await start(asPerson(member.id), deps)
  })

  it('leaves nothing when the site refuses or cannot be reached @SC-1292', async () => {
    await expect(start(asPerson(member.id), standInSite('refused').deps)).rejects.toThrow(/busy/)
    await expect(start(asPerson(member.id), standInSite('unreachable').deps)).rejects.toMatchObject({ statusCode: 503 })
    expect(await prisma.workflowRun.count({ where: { workflowId } })).toBe(0)
    expect(await prisma.secretRecord.count({ where: { action: 'USED' } })).toBe(0)
  })

  describe('when the site may or may not have taken it @SC-1292', () => {
    const TOKEN = 'ghs_canary_minted_for_the_run_5d1e'

    /** A site that holds the run's token as hq minted it, then answers that it lost touch (`sent: 'unknown'`). */
    function lostTouch(during?: (runId: string) => Promise<void>, stopFails = false) {
      const { deps, sent, stops } = standInSite()
      deps.site = {
        ...deps.site,
        async run(_siteId, instruction) {
          sent.push({ siteId, instruction })
          const id = crypto.randomUUID()
          await prisma.workflowMintedToken.create({
            data: { id, runId: instruction.runId, placeType: 'project', placeId: place.id, name: 'GITHUB_TOKEN',
              ciphertext: encryptBytesBound(Buffer.from(TOKEN), mintedTokenAssociatedData(id, place)), expiresAt: new Date(Date.now() + 3_600_000) },
          })
          await during?.(instruction.runId)
          return { sent: 'unknown' }
        },
      }
      deps.stop = { async stop(_siteId, p) { stops.push(p.runId); if (stopFails) throw new Error('no answer'); return { stopped: true, reached: true } } }
      return { deps, stops }
    }

    it('fails the run saying it may have run in part, asks the site to stop it, revokes its tokens, and keeps what it recorded', async () => {
      revoked.length = 0
      const { deps, stops } = lostTouch()
      const { runId } = await start(asPerson(member.id), deps)
      const run = await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })
      expect(run).toMatchObject({ state: 'FAILED', failureCode: 'site_error', failureMessage: expect.stringMatching(/may have run in part.*asked the site to stop it/) })
      expect(run.endedAt).not.toBeNull()
      expect(stops).toEqual([runId])
      expect(revoked).toEqual([TOKEN])
      expect(await prisma.workflowMintedToken.findMany({ where: { runId }, select: { revokedAt: true } })).toEqual([{ revokedAt: expect.any(Date) }])
      expect(await prisma.secretRecord.count({ where: { action: 'USED' } })).toBeGreaterThan(0)
    })

    it('is as failed when the site cannot be asked to stop it', async () => {
      revoked.length = 0
      const { deps, stops } = lostTouch(undefined, true)
      const { runId } = await start(asPerson(member.id), deps)
      expect(stops).toEqual([runId])
      expect((await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).state).toBe('FAILED')
      expect(revoked).toEqual([TOKEN])
    })

    it('leaves a run alone that the site already ended before the answer was lost', async () => {
      revoked.length = 0
      const { deps } = lostTouch(async (runId) => {
        await prisma.workflowRun.update({ where: { id: runId }, data: { state: 'PASSED', endedAt: new Date() } })
      })
      const { runId } = await start(asPerson(member.id), deps)
      expect(await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ state: 'PASSED', failureCode: null })
    })
  })

  it('refuses GITHUB_TOKEN through the mint gate when the workspace has no repository connected, leaving nothing @SC-1304', async () => {
    const { deps, sent } = standInSite()
    await proposeAndApprove({ name: 'push', github: { contents: 'write' }, steps: [{ name: 'Push', run: 'true', secrets: ['GITHUB_TOKEN'] }] })
    await expect(startWorkflowRun({ place, workspace: workspace(), workflow: { name: 'push' }, parameters: {}, starter: asPerson(member.id) }, deps))
      .rejects.toThrow(/no GitHub repository connected/)
    expect(sent).toHaveLength(0)
    expect(await prisma.workflowRun.count({ where: { workflow: { name: 'push' } } })).toBe(0)
    expect(await prisma.workflowMintedToken.count()).toBe(0)
  })
})

describe('a workflow that names its environment', () => {
  const PRODUCTION_KEY = 'canary-of-production-4b7e'
  const inEnvironment = (environment: string) => ({ ...definition, environment })
  const production = () => ({ ...place, environment: 'Production' })
  const keyOf = (ins: { steps: { secrets: Record<string, string> }[] }) => Buffer.from(ins.steps[1].secrets.KEY, 'base64').toString()

  beforeEach(async () => {
    await addEnvironment(place, admin.id, 'Production')
    await addSecret(production(), admin.id, { name: 'KEY', value: { kind: 'text', text: PRODUCTION_KEY }, ...DESC })
    await addVariable(production(), admin.id, 'STAGING_HOST', 'example.com')
  })

  it('runs on Default until a version naming another is approved, and on that one from then @SC-2652', async () => {
    const { deps, sent } = standInSite()
    await start(asPerson(member.id), deps)
    expect(keyOf(sent[0].instruction)).toBe(CANARY)
    expect(sent[0].instruction.definition).not.toHaveProperty('environment')
    await expect(proposeAndApprove(inEnvironment('Production'), member.id)).rejects.toMatchObject({ statusCode: 403 })
    await start(asPerson(member.id), deps)
    expect(keyOf(sent[1].instruction)).toBe(CANARY)
    await approveWorkflowVersion({ workflowId, hash: (await prisma.workflowVersion.findFirstOrThrow({ where: { workflowId, state: 'PROPOSED' } })).hash, via: 'review' }, { kind: 'person', userId: admin.id })
    await start(asPerson(member.id), deps)
    expect(keyOf(sent[2].instruction)).toBe(PRODUCTION_KEY)
    expect(sent[2].instruction).toMatchObject({ definition: { environment: 'Production' }, variables: { STAGING_HOST: 'example.com' } })
    expect(sent[2].instruction.versionHash).not.toBe(sent[1].instruction.versionHash)
  })

  it('refuses a stored version whose environment was changed after it was approved @SC-2652', async () => {
    const { deps, sent } = standInSite()
    const v = await prisma.workflowVersion.findFirstOrThrow({ where: { workflowId, state: 'APPROVED' } })
    await prisma.workflowVersion.update({ where: { id: v.id }, data: { definition: { ...(v.definition as object), environment: 'Production' } } })
    await expect(start(asPerson(member.id), deps)).rejects.toMatchObject({ statusCode: 409 })
    expect(sent).toHaveLength(0)
  })

  it('stops, saying which name is missing and where, and never takes another environment’s @SC-2652', async () => {
    const { deps, sent } = standInSite()
    await proposeAndApprove(inEnvironment('Production'))
    await prisma.placeSecret.deleteMany({ where: { placeId: place.id, environment: 'Production' } })
    await expect(start(asPerson(member.id), deps)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('The environment Production no longer has the secret KEY') })
    expect(sent).toHaveLength(0)
    expect(await prisma.workflowRun.count({ where: { workflowId } })).toBe(0)
  })

  it('refuses to propose for an environment the place has not, or one without a name it uses @SC-2652', async () => {
    await expect(proposeAndApprove(inEnvironment('Preview'))).rejects.toThrow('This place has no environment Preview')
    await addEnvironment(place, admin.id, 'Staging')
    await expect(proposeAndApprove(inEnvironment('Staging'))).rejects.toThrow(/The environment Staging has no secret KEY/)
  })

  it('gives a value replaced after approval to the next run, and leaves a run already going as it was @SC-2652', async () => {
    const { deps, sent } = standInSite()
    await proposeAndApprove(inEnvironment('Production'))
    const { runId } = await start(asPerson(member.id), deps)
    await replaceSecret(production(), admin.id, 'KEY', { kind: 'text', text: 'canary-replaced-9c1d' })
    expect(await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ state: 'WAITING' })
    await start(asPerson(member.id), deps)
    expect(sent.map(x => keyOf(x.instruction))).toEqual([PRODUCTION_KEY, 'canary-replaced-9c1d'])
  })

  it('masks both values of the one name, and records a leak against the environment it came from @SC-2652', async () => {
    const { deps, sent } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    expect(new Set(sent[0].instruction.masking.forms.map((f) => f.secretName))).toEqual(new Set(['KEY', 'OTHER', 'KEY (Production)']))
    const now = new Date().toISOString()
    await handleWorkflowResultEvent(siteId, { runId, state: 'passed', startedAt: now, endedAt: now, failure: null, steps: [], printedSecretNames: ['KEY (Production)'], leaks: [], writeBack: null })
    expect(await prisma.secretRecord.findMany({ where: { runId, action: 'PRINTED' }, select: { secretName: true, environment: true } })).toEqual([{ secretName: 'KEY', environment: 'Production' }])
    expect(await prisma.secretRecord.findMany({ where: { runId, action: 'USED' }, select: { secretName: true, environment: true } })).toEqual([{ secretName: 'KEY', environment: 'Default' }])
  })
})

describe('events and the result', () => {
  it('moves the steps, ends the run, and records and tells of a printed secret @SC-1295', async () => {
    const { deps } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    const now = new Date().toISOString()
    await handleWorkflowStepEvent(siteId, { runId, index: 0, name: 'Build', state: 'running', startedAt: now, endedAt: null, exitCode: null, outputTail: 'building', outputTruncated: false })
    expect(await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ state: 'RUNNING' })
    await handleWorkflowResultEvent(siteId, {
      runId, state: 'passed', startedAt: now, endedAt: now, failure: null,
      steps: [
        { index: 0, name: 'Build', state: 'passed', startedAt: now, endedAt: now, exitCode: 0, output: 'built\n', outputTruncated: false },
        { index: 1, name: 'Upload', state: 'passed', startedAt: now, endedAt: now, exitCode: 0, output: 'key: ***\n', outputTruncated: false },
      ],
      printedSecretNames: ['KEY'], leaks: [], writeBack: { changed: ['dist/app.js'], conflicts: [] },
    })
    const run = await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId }, include: { steps: { orderBy: { index: 'asc' } } } })
    expect(run).toMatchObject({ state: 'PASSED', printedSecret: true, writeBack: { changed: ['dist/app.js'], conflicts: [] } })
    expect(run.steps.map((s) => s.state)).toEqual(['PASSED', 'PASSED'])
    expect(await prisma.secretRecord.count({ where: { runId, action: 'PRINTED', secretName: 'KEY' } })).toBe(1)
    expect(await prisma.notification.count({ where: { userId: admin.id, type: 'workflow_printed_secret' } })).toBe(1)
  })

  it('ignores a frame from a site that does not run it @SC-1295', async () => {
    const { deps } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    await handleWorkflowStepEvent('another-site', { runId, index: 0, name: 'Build', state: 'running', startedAt: null, endedAt: null, exitCode: null, outputTail: '', outputTruncated: false })
    expect(await prisma.workflowRun.findUniqueOrThrow({ where: { id: runId } })).toMatchObject({ state: 'WAITING' })
  })

  it('stops a run for a member, refuses a viewer @SC-1296', async () => {
    const { deps, stops } = standInSite()
    const { runId } = await start(asPerson(member.id), deps)
    await expect(stopWorkflowRun(runId, viewer.id, deps.stop)).rejects.toMatchObject({ statusCode: 403 })
    expect(await stopWorkflowRun(runId, member.id, deps.stop)).toEqual({ stopped: true })
    expect(stops).toEqual([runId])
  })
})

describe('the switch history @SC-1287', () => {
  it('keeps every switch, who and why', async () => {
    await setWorkflowEnabled(workflowId, false, { kind: 'person', userId: admin.id })
    await setWorkflowEnabled(workflowId, true, { kind: 'person', userId: admin.id })
    await turnOffWorkflows([workflowId], 'the secret KEY was turned off', admin.id, { readFiles: vi.fn(), stop: async () => ({ stopped: false, reached: true }) } as any)
    const switches = await listWorkflowSwitches(workflowId)
    expect(switches.map((s) => [s.enabled, s.byUserId, s.reason])).toEqual([
      [false, admin.id, 'the secret KEY was turned off'],
      [true, admin.id, 'turned on'],
      [false, admin.id, 'turned off'],
      [true, admin.id, 'first version approved'],
    ])
  })
})
