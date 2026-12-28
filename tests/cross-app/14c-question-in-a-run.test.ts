// An Agenthix agent asks a person while it runs a task, across hq and the site: the real loop, with the stand-in
// vendor (harness/fakeVendor.ts) playing the model. A person runs the task; the agent's run, in its container, calls
// ask_question through the site's MCP server and hq's data path; the run ends, hq hears it and leaves the task waiting;
// the person answers in hq, which starts a new run by itself, and that run's first message carries the answer.
//
// It needs a container runtime and the agent image. Where the run can't start there is no question to follow, so the
// test is skipped and says so; hq's side is then covered by hq's askedInRun.integration.test.ts alone.
//
// Runs on the pair an earlier file left, or alone (`npx vitest run 14c-question-in-a-run`).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HQ_URL } from './harness/env'
import { generalSpaceId, hqDb, siteDb } from './harness/db'
import { login, op, until } from './harness/hqApi'
import { ensureDefaultSite } from './harness/knowledgeSetup'
import { FAKE_KEY, FAKE_MODEL, FakeVendor, type ChatRequest, type ScriptedAnswer } from './harness/fakeVendor'

const TERMINAL = new Set(['COMPLETED', 'FAILED', 'CANCELLED'])
const QUESTION = 'Which plan does the page name?'
const ANSWER = 'The yearly plan, from May'
const CARRIED_ON = 'I carried on with what was answered.'

let token: string
let taskId: string
let agentId: string
let vendor: FakeVendor
const toolResults: string[] = []

/** The model: asks once, ends its turn on the tool's result, and in a run that was given the answer says so. */
function script(request: ChatRequest): ScriptedAnswer | null {
  const tool = request.tools?.map(t => t.function?.name ?? '').find(n => n.endsWith('ask_question'))
  if (!tool) return null
  const messages = request.messages ?? []
  if (JSON.stringify(messages).includes(ANSWER)) return { text: CARRIED_ON }
  const result = messages.find(m => m.role === 'tool')
  if (result) {
    toolResults.push(JSON.stringify(result.content))
    return { text: 'I asked which plan it is, and wait for the answer.' }
  }
  return { toolCall: { name: tool, args: { question: QUESTION, why: 'The page says what it costs.', options: [{ label: 'Monthly' }, { label: 'Yearly' }], recommended: [2], heldUpMinutes: 90 } } }
}

beforeAll(async () => {
  await ensureDefaultSite()
  token = await login('e2e-admin', 'E2eAdmin!2026')
  vendor = await FakeVendor.start()
  vendor.script = script
  const call = async (name: string, args: Record<string, unknown>) => {
    const made = await op(HQ_URL, name, args, token)
    expect(made.status, `${name}: ${JSON.stringify(made.json)}`).toBe(200)
    return made.json
  }
  // An organisation holds one own endpoint, and an earlier file leaves its stand-in in place.
  await hqDb.aiProvider.deleteMany({ where: { vendor: 'openai_compatible', ownerUserId: null } })
  const { provider } = await call('add-ai-provider', { vendor: 'openai_compatible', key: FAKE_KEY, name: 'Question stand-in', baseUrl: vendor.baseUrl })
  await call('set-model-defaults', { conversation: `${provider.id}/${FAKE_MODEL}` })
  const stamp = Date.now().toString(36)
  const projectId = (await call('create-project', { name: `Cross-App Questions ${stamp}`, spaceId: await generalSpaceId() })).id
  agentId = (await call('create-agent', { name: 'Cross-App Asker', handle: `crossapp-asker-${stamp}` })).id
  await hqDb.projectAgent.create({ data: { projectId, agentId } })
  taskId = (await call('create-task', { projectId, title: 'Write the price page', assignedAgentId: agentId })).id
}, 600_000)

afterAll(async () => {
  await vendor?.close()
})

const runs = () => siteDb.agentRun.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' } })
const task = () => hqDb.task.findUniqueOrThrow({ where: { id: taskId } })
const ended = (n: number, what: string) => until(async () => {
  const run = (await runs())[n]
  return run && TERMINAL.has(run.status) ? run : null
}, what, 240_000)

describe('an agent asks a person during a run and carries on with the answer @SC-2660', () => {
  it('its run ends, the task waits, and the answer alone starts the run that carries on, for the same person', async ctx => {
    const started = await op(HQ_URL, 'run-task', { taskId }, token)
    expect(started.status, JSON.stringify(started.json)).toBe(200)
    const first = await ended(0, 'the asking run to end')
    if (first.status !== 'COMPLETED' && vendor.seen.every(r => !r.path.endsWith('/chat/completions'))) {
      const why = `the agent never reached its model here: ${String(first.error).slice(0, 300)}`
      console.warn(`[14c] skipped: ${why}`)
      return ctx.skip(why)
    }
    expect(first.status, String(first.error)).toBe('COMPLETED')

    const question = await hqDb.question.findFirstOrThrow({ where: { taskId } })
    expect(question, toolResults.join('\n')).toMatchObject({ title: QUESTION, askedByAgentId: agentId, state: 'OPEN', holdsUpWork: true, heldUpMinutes: 90, several: false, recommendedIds: ['2'] })
    const waiting = await until(async () => { const t = await task(); return t.runState === 'RUN_BLOCKED' ? t : null }, 'the task to wait for the answer', 60_000)
    expect(waiting.runOnBehalfOfUserId ?? waiting.onBehalfOfUserId).toBe(question.forUserId)
    // Nothing runs while it waits, and it isn't started by hand.
    expect((await op(HQ_URL, 'run-task', { taskId }, token)).status).toBe(409)
    expect(await runs()).toHaveLength(1)

    const answered = await op(HQ_URL, 'answer-question', { questionId: question.id, optionIds: [], text: ANSWER }, token)
    expect(answered.status, JSON.stringify(answered.json)).toBe(200)
    const second = await ended(1, 'the run that carries on to end')
    expect(second.status, String(second.error)).toBe('COMPLETED')
    // Its first message, as the model was given it, holds the question and the answer.
    const given = vendor.seen.filter(r => r.path.endsWith('/chat/completions') && r.body.includes(ANSWER))
    expect(given.length).toBeGreaterThan(0)
    expect(given[0].body).toContain(QUESTION)
    const settled = await until(async () => { const t = await task(); return t.runState === 'RUN_NONE' ? t : null }, 'the task to stop waiting', 60_000)
    expect(settled.runOnBehalfOfUserId ?? settled.onBehalfOfUserId).toBe(question.forUserId)
    expect(await runs()).toHaveLength(2)
    expect((await hqDb.question.findUniqueOrThrow({ where: { id: question.id } })).givenToRunAt).not.toBeNull()
  }, 600_000)
})
