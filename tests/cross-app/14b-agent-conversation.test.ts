// An agent conversation across hq and the site (the unit's agent conversations spec, security rules 1 to 3): a task's
// run in Storefront asks Architect, also in Storefront, through hq's data path, the way the site's MCP server forwards
// ask_agent with the calling run's id; hq writes the question, makes Architect's answering worker and dispatches its
// run to the real site, which launches it through the real launch (runLaunch.ts). An ask of Ledger, in Payments, which
// the run's person can also access, is refused before anything is made.
//
// The organisation is given the stand-in vendor's model (harness/fakeVendor.ts), as 06 and 07 give it, so the answering
// run resolves a model at hq and gets to the site's real launch.
//
// What this proves, launch-level: hq dispatches an answering run only as a session of type `answer`, in Storefront's
// own files, to a site that has stated 1.4; the site takes it as one and its launch passes its answering checks
// (the claim, the session type, the runner, container isolation) and its credential check, so the run's end is the
// container's own. Then, as 06 says of this tier: where there is no container runtime the run fails at its container
// and the ask fails; where there is one, it answers through the stand-in vendor, and that answer is written in the
// agent conversation's main part as Architect's. hq's data path, as running, refuses an answering run's writes.
//
// What it cannot prove here: that the container is read-only and offline (site's answeringRun.container.test.ts and
// AgentEngine.answeringLaunch.test.ts prove the key and the container). No model is called for the asking run: it is
// written into the site's database as going, as 10-propose-skill does.
//
// Runs on the pair an earlier file left, or alone (`npx vitest run 14b-agent-conversation`).
import { createDecipheriv, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HQ_URL, SITE_SECRETS_KEY_IN_USE } from './harness/env'
import { generalSpaceId, hqDb, siteDb } from './harness/db'
import { login, op, until } from './harness/hqApi'
import { hqSigningKey, signToken } from './harness/hqSigner'
import { ensureDefaultSite } from './harness/knowledgeSetup'
import { FAKE_KEY, FAKE_MODEL, FakeVendor } from './harness/fakeVendor'

// core's HQ_DATA_PATH and HQ_TOKEN_ISSUER: this package does not depend on core.
const HQ_DATA_PATH = '/api/v1/data'
const HQ_TOKEN_ISSUER = 'agenthix-hq'
const TERMINAL = new Set(['COMPLETED', 'FAILED', 'CANCELLED'])

let siteId: string
let siteCredential: string
let adminId: string
let token: string
let shopId: string
let payId: string
let kernelId: string
let architectId: string
let ledgerId: string
let taskId: string
let vendor: FakeVendor

function decryptSiteSecret(stored: string): string {
  const [iv, tag, ct] = stored.split('.').map(p => Buffer.from(p, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(SITE_SECRETS_KEY_IN_USE, 'base64'), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}

async function capability(claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return signToken({
    iss: HQ_TOKEN_ISSUER, aud: siteId, iat: now, exp: now + 600, tokenType: 'capability', userId: adminId, role: null, siteId,
    workspaceId: null, permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] }, ...claims,
  }, await hqSigningKey())
}

async function forwarded(jwt: string, operation: string, args: Record<string, unknown>): Promise<{ status: number; json: any }> {
  const res = await fetch(new URL(HQ_DATA_PATH, HQ_URL), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${siteCredential}`, 'X-Site-Id': siteId, 'X-Run-Capability': jwt },
    body: JSON.stringify({ operation, args }),
  })
  return { status: res.status, json: await res.json().catch(() => ({})) }
}

/** Kernel's task run in Storefront, going on the site, and the capability hq mints for it. */
async function askingRun(): Promise<{ runId: string; jwt: string }> {
  // A task has one session (taskId is unique on it); each test's run is a new run in it.
  const existing = await hqDb.agentSession.findFirst({ where: { taskId }, select: { id: true } })
  const sessionId = existing?.id ?? randomUUID()
  const runId = randomUUID()
  if (!existing) {
    await hqDb.agentSession.create({ data: { id: sessionId, agentId: kernelId, userId: adminId, sessionType: 'task', taskId, primaryOwnerType: 'project', primaryOwnerId: shopId } })
    await siteDb.agentSession.create({
      data: { id: sessionId, sessionKey: randomUUID(), agentId: kernelId, userId: adminId, sessionType: 'task', taskId, createdAt: new Date() },
    })
  }
  await siteDb.agentRun.create({ data: { id: runId, agentId: kernelId, sessionId, taskId, status: 'RUNNING', inputText: 'Execute your assigned task.', model: 'stand-in', startedAt: new Date() } })
  const jwt = await capability({
    runner: { kind: 'project', projectId: shopId }, startedBy: 'person', onBehalfOfUserId: adminId, agentId: kernelId, sessionId,
    projectId: shopId, taskId,
  })
  return { runId, jwt }
}

beforeAll(async () => {
  await ensureDefaultSite()
  const [config, connection] = await Promise.all([siteDb.siteConfig.findFirst(), siteDb.hqConnection.findFirst()])
  siteId = config.siteId
  siteCredential = decryptSiteSecret(connection.connectionToken)
  const identity = await hqDb.authIdentity.findUniqueOrThrow({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: 'e2e-admin' } }, include: { auth: true },
  })
  adminId = identity.auth.userId
  token = await login('e2e-admin', 'E2eAdmin!2026')
  // The organisation's models, as 06 and 07 give them: the answering run resolves one, so it gets as far as the launch
  // rather than failing at hq for want of a working provider. An organisation holds one own endpoint.
  vendor = await FakeVendor.start()
  await hqDb.aiProvider.deleteMany({ where: { vendor: 'openai_compatible', ownerUserId: null } })
  const added = await op(HQ_URL, 'add-ai-provider', { vendor: 'openai_compatible', key: FAKE_KEY, name: 'Agent conversation stand-in', baseUrl: vendor.baseUrl }, token)
  expect(added.status, JSON.stringify(added.json)).toBe(200)
  const defaults = await op(HQ_URL, 'set-model-defaults', { conversation: `${added.json.provider.id}/${FAKE_MODEL}` }, token)
  expect(defaults.status, JSON.stringify(defaults.json)).toBe(200)
  const stamp = Date.now().toString(36)
  const make = async (name: string, args: Record<string, unknown>) => {
    const made = await op(HQ_URL, name, args, token)
    expect(made.status, JSON.stringify(made.json)).toBe(200)
    return made.json.id as string
  }
  shopId = await make('create-project', { name: `Cross-App Storefront ${stamp}`, spaceId: await generalSpaceId() })
  payId = await make('create-project', { name: `Cross-App Payments ${stamp}`, spaceId: await generalSpaceId() })
  kernelId = await make('create-agent', { name: 'Cross-App Kernel', handle: `crossapp-kernel-${stamp}` })
  architectId = await make('create-agent', { name: 'Cross-App Architect', handle: `crossapp-architect-${stamp}` })
  ledgerId = await make('create-agent', { name: 'Cross-App Ledger', handle: `crossapp-ledger-${stamp}` })
  await hqDb.projectAgent.createMany({ data: [{ projectId: shopId, agentId: kernelId }, { projectId: shopId, agentId: architectId }, { projectId: payId, agentId: ledgerId }] })
  taskId = await make('create-task', { projectId: shopId, title: 'Checkout', assignedAgentId: kernelId })
}, 600_000)

afterAll(async () => {
  await vendor?.close()
})

describe('an agent asks another, through the site and the real launch @agent-conversations @SC-2293', () => {
  it('the site states the protocol that understands an answering run', async () => {
    const site = await hqDb.executionSite.findUniqueOrThrow({ where: { siteId } })
    expect(site.protocolVersion).toMatch(/^1\.([4-9]|\d{2,})$/)
  })

  it('refuses an ask of an agent in another project the run’s person can access: nobody is asked, nothing is made', async () => {
    const { runId, jwt } = await askingRun()
    const payKey = (await hqDb.project.findUniqueOrThrow({ where: { id: payId }, select: { key: true } })).key
    const refused = await forwarded(jwt, 'ask_agent', { agent: 'Cross-App Ledger', project: payKey, question: 'How are payments reconciled?', runId })
    expect(refused.status, JSON.stringify(refused.json)).toBe(403)
    expect(JSON.stringify(refused.json)).toContain('You can ask only agents in')
    expect(await hqDb.agentAsk.count({ where: { askingTaskId: taskId } })).toBe(0)
    expect(await hqDb.agentConversation.count({ where: { askingTaskId: taskId } })).toBe(0)
    expect(await hqDb.agentSession.count({ where: { sessionType: 'answer', agentId: ledgerId } })).toBe(0)
  })

  it('hq takes an ask in its own project and dispatches an answering run the site launches past its answering checks; its answer, if any, is Architect’s', async () => {
    const { runId, jwt } = await askingRun()
    const sent = await forwarded(jwt, 'ask_agent', { agent: 'Cross-App Architect', question: 'How are payments reconciled?', runId })
    expect(sent.status, JSON.stringify(sent.json)).toBe(200)
    expect(sent.json.result).toMatchObject({ asked: true })

    const ask = await hqDb.agentAsk.findFirstOrThrow({ where: { askingTaskId: taskId } })
    expect(ask).toMatchObject({ place: `project:${shopId}`, askingPlace: `project:${shopId}`, personId: adminId, askingRunId: runId })
    const worker = await hqDb.agentSession.findUniqueOrThrow({ where: { id: ask.answeringSessionId! } })
    expect(worker).toMatchObject({ sessionType: 'answer', primaryOwnerType: 'project', primaryOwnerId: shopId, primaryWorkspaceId: null, agentId: architectId })

    // The site holds it as an answering session.
    const onSite = await until(async () => siteDb.agentSession.findUnique({ where: { id: worker.id } }), 'the site to hold the answering session', 60_000)
    expect(onSite.sessionType).toBe('answer')
    const ended = await until(async () => {
      const run = await siteDb.agentRun.findFirst({ where: { sessionId: worker.id }, orderBy: { createdAt: 'desc' } })
      return run && TERMINAL.has(run.status) ? run : null
    }, 'the answering run to end', 150_000)
    // It got past hq's model and the launch's answering checks: its end is the container's, not a refusal before it.
    const error = String(ended.error ?? '')
    expect(error, error).not.toMatch(/model provider|no model credential/i)
    expect(error, error).not.toMatch(/answering (run|session|claim)|isolation/i)

    if (ended.status === 'FAILED') {
      // Where there is no container runtime the launch fails at its container, as 06's runs do here: the ask fails.
      await until(async () => (await hqDb.agentAsk.findUnique({ where: { id: ask.id } }))?.state === 'FAILED' || null, 'the ask to fail', 60_000)
      return
    }
    // Where there is one, the run answers through the stand-in vendor: the answer goes straight back, in the main
    // part, named by Architect.
    expect(ended.status).toBe('COMPLETED')
    const answered = await until(async () => {
      const a = await hqDb.agentAsk.findUnique({ where: { id: ask.id } })
      return a?.state === 'ANSWERED' ? a : null
    }, 'the answer to come back', 60_000)
    const answer = await hqDb.conversationMessage.findUniqueOrThrow({ where: { id: answered.answerMessageId! } })
    expect(answer).toMatchObject({ role: 'AGENT', agentId: architectId, channelId: null })
  })

  it('a run of an answering worker may read in its project and write nothing there through hq', async () => {
    const worker = await hqDb.agentSession.findFirstOrThrow({ where: { sessionType: 'answer', primaryOwnerId: shopId } })
    const jwt = await capability({
      runner: { kind: 'project', projectId: shopId }, startedBy: 'agent', onBehalfOfUserId: adminId, agentId: architectId,
      sessionId: worker.id, projectId: shopId, taskId: null, answering: { conversationId: worker.conversationId, projectId: shopId },
    })
    expect((await forwarded(jwt, 'list_tasks', { projectId: shopId })).status).toBe(200)
    for (const [operation, args] of [
      ['create_task', { projectId: shopId, title: 'Planted' }],
      ['remember', { title: 'x', body: 'y' }],
      ['add_comment', { taskId, content: 'Planted' }],
      ['ask_agent', { agent: 'Cross-App Kernel', question: 'q', runId: randomUUID() }],
    ] as const) {
      const refused = await forwarded(jwt, operation, args)
      expect(refused.status, `${operation}: ${JSON.stringify(refused.json)}`).toBe(403)
    }
    expect(await hqDb.task.findFirst({ where: { projectId: shopId, title: 'Planted' } })).toBeNull()
  })
})
