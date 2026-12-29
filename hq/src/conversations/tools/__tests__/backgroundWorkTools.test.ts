/**
 * What a turn's tool search also finds (backgroundWorkTools.ts): the tools its background work would have and the
 * reply has not, under the turn's own permissions, each marked background work only with how to use it; and a call of
 * one from the reply, through use_tool or by name, refused in the same words with nothing run. The search is by words.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { z } from 'zod'
import { WITHDRAWN_FROM_AGENTS, type FindToolsAnswer } from '@agenthix/core'
import type { ConversationTool, ToolCallOutcome, TurnCapability } from '../../contract'
import type { AskInput } from '../../work/toolCalls/ask'
import { createToolAdapter } from '../toolAdapter'
import { findTools } from '../foldedTools'
import { BACKGROUND_PLACEMENT, BACKGROUND_WORK_ONLY, backgroundOnlyRefusal, backgroundWorkTools } from '../backgroundWorkTools'
import type { ToolOperationRows } from '../operationRows'
import { ALL_CONTROL_PLANE_TOOLS } from '../../../server/controlplane/toolSchemas'
import { isTurnTool } from '../../../server/controlplane/turnCaller'
import { conversationTools } from '../../work/registry'
import { toolsForPart } from '../../coordinator/partTools'
import { partFilterFrom } from '../../members/parts'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'

// The two tools that start work, offered where the test says; the conversation's other tools read the database.
const starter = vi.hoisted(() => ({ startWork: true, runTask: false }))
const stub = (name: string, offered: () => boolean): ConversationTool => ({
  name, area: 'run', input: z.object({ brief: z.string() }), describe: async () => `${name}.`, offered: async () => offered(),
  run: async () => ({ status: 'accepted', operationId: 'op-work' }),
})
vi.mock('../../work/workers', () => ({ workerTools: () => [stub('start_work', () => starter.startWork)], workerOwner: {} }))
vi.mock('../../work/tasks', () => ({ taskTools: () => [stub('run_task', () => starter.runTask)], taskOwner: {} }))
vi.mock('../../work/toolCalls', () => ({ toolCallTools: () => [], toolCallOwner: {} }))
vi.mock('../../memory', () => ({ memoryTools: [] }))
vi.mock('../../memory/leadKnowledgeTools', () => ({ knowledgeTools: [] }))
vi.mock('../../placesSuggest', () => ({ placeTools: [] }))
vi.mock('../../long/ledgerTool', () => ({ ledgerTool: { name: 'ledger', offered: async () => false } }))
vi.mock('../../long/zoom', () => ({ zoomTools: [] }))
vi.mock('../../coordinator/keepListening', async importOriginal => ({
  ...(await importOriginal<typeof import('../../coordinator/keepListening')>()), keepListeningTool: { name: 'keep_listening', offered: async () => false },
}))
vi.mock('../../voice/listening/styleTool', () => ({ listeningStyleTool: { name: 'set_listening_style', offered: async () => false } }))

const admitted: string[] = []
const rows: ToolOperationRows = {
  async admit(input) { admitted.push(input.toolName); return { operationId: `op-${admitted.length}`, alreadyRunning: false } },
  async promote() {},
  async settle() {},
  async addRead(_id, read) { return read },
}
let call: ReturnType<typeof vi.fn<(name: string, capability: TurnCapability, args: unknown) => Promise<unknown>>>
let ask: ReturnType<typeof vi.fn<(input: AskInput) => Promise<ToolCallOutcome>>>
let adapter: ReturnType<typeof createToolAdapter>
const options = (notNamed?: (name: string) => boolean) => ({
  waitLimitMs: 50, signal: new AbortController().signal, mailbox: { operationSettled: () => {} }, ...(notNamed ? { notNamed } : {}),
})
const permissions = (tools: { name: string; state: 'always' | 'ask' | 'never' }[]) => ({
  bypassed: false, allowedTools: tools, allowedBashPatterns: [], neverTools: tools.filter(t => t.state === 'never').map(t => t.name),
})
const find = async (capability: TurnCapability, query: string, notNamed?: (name: string) => boolean) => {
  const outcome = await adapter.call(capability, { id: 'f1', name: 'find_tools', input: { query } }, options(notNamed))
  return (outcome as { result: FindToolsAnswer }).result
}
const names = (answer: FindToolsAnswer) => answer.tools.map(t => t.name)
const ARTEFACT = 'make an artefact page to show'

beforeEach(() => {
  admitted.length = 0
  starter.startWork = true
  starter.runTask = false
  call = vi.fn(async () => ({ success: true }))
  ask = vi.fn(async () => ({ status: 'waitingApproval' as const, operationId: 'asked-1' }))
  adapter = createToolAdapter({ rows, call, ask, settle: async () => true, logError: () => {}, search: { embedder: null }, actions: { write: async () => {}, before: async () => null } })
})

describe("find_tools finds the background work's tools", () => {
  it('marks each background work only, says to start work and name it in the brief, after the turn\'s own', async () => {
    const answer = await find(turnCapability(), ARTEFACT)
    const found = answer.tools.find(t => t.name === 'artefact_new')!
    expect(found.description.startsWith(`${BACKGROUND_WORK_ONLY}: you can't call it in this reply; start the work (start_work) and name the tool in its brief.`)).toBe(true)
    expect(found.input).toMatchObject({ properties: { title: expect.anything(), entry: expect.anything() } })
    expect(found.input).not.toMatchObject({ properties: { runId: expect.anything() } })
    expect(answer.note).toMatch(/^Tools marked "Background work only" are your background work's, not this reply's: to use one, start the work \(start_work\) and name the tool in its brief\./)
    expect(call).not.toHaveBeenCalled()
  })

  it("names run_task in a task's thread, where it is the starter offered", async () => {
    const thread = turnCapability({ home: 'TASK', projectId: 'p1', taskId: 't1' })
    const answer = await findTools({ query: ARTEFACT }, [], { embedder: null }, backgroundWorkTools(thread, [{ name: 'run_task' }], new Set()))
    expect(names(answer)).toContain('artefact_new')
    expect(answer.note).toContain('(run_task)')
  })

  it("leaves the turn's own search as it was: a comment is add_comment first", async () => {
    const answer = await find(turnCapability(), 'add a comment on a task')
    expect(answer.tools[0]!.name).toBe('add_comment')
  })

  it("with add_comment at Never, leaves it out and marks what the work has, never telling the lead it must use it", async () => {
    const answer = await find(turnCapability({ permissions: permissions([{ name: 'add_comment', state: 'never' }]) }), 'add a comment on a task')
    expect(names(answer)).not.toContain('add_comment')
    for (const t of answer.tools.filter(t => t.name.startsWith('comments_'))) expect(t.description.startsWith(BACKGROUND_WORK_ONLY)).toBe(true)
    expect(answer.note).toMatch(/^No tool you may use matches that|When one does what was asked, never say there is no tool for it\./)
  })

  it('never finds a tool at Never for the agent, as the run never would; at Ask it is found', async () => {
    expect(names(await find(turnCapability({ permissions: permissions([{ name: 'artefact_new', state: 'never' }]) }), ARTEFACT))).not.toContain('artefact_new')
    expect(names(await find(turnCapability({ permissions: permissions([{ name: 'artefact_new', state: 'ask' }, { name: 'write_file', state: 'always' }]) }), ARTEFACT))).toContain('artefact_new')
  })

  it("finds no artefact maker for an agent whose run only reads its place's files", async () => {
    const readOnly = turnCapability({ permissions: permissions(['write_file', 'edit_file', 'bash'].map(name => ({ name, state: 'never' as const }))) })
    const found = names(await find(readOnly, 'make an artefact, or list the artefacts'))
    expect(found).not.toContain('artefact_new')
    expect(found).toContain('artefact_list')
  })

  it('finds none where no work can be started: no starter offered, a report, or a turn acting for no one', async () => {
    starter.startWork = false
    expect(names(await find(turnCapability(), ARTEFACT))).not.toContain('artefact_new')
    starter.startWork = true
    expect(backgroundWorkTools(turnCapability({ actingUserId: null }), [{ name: 'start_work' }], new Set()).entries).toEqual([])
    expect(backgroundWorkTools(turnCapability({ trigger: 'REPORT' }), [{ name: 'start_work' }], new Set()).entries).toEqual([])
  })

  it("never finds what is only the run's own, code work's or a live preview's", async () => {
    const all = backgroundWorkTools(turnCapability(), [{ name: 'start_work' }], new Set()).entries.map(e => e.name)
    for (const name of ['set_result', 'commit', 'merge_into_main', 'start_app', 'reload_view', ...WITHDRAWN_FROM_AGENTS]) expect(all).not.toContain(name)
    for (const name of ['artefact_new', 'artefact_show', 'comments_reply', 'run_workflow', 'propose_skill', 'create_routine']) expect(all).toContain(name)
  })

  it("finds ask_agent only in a task's thread in a project, the one run hq answers it for", () => {
    const of = (c: TurnCapability) => backgroundWorkTools(c, [{ name: 'run_task' }], new Set()).entries.map(e => e.name)
    expect(of(turnCapability())).not.toContain('ask_agent')
    expect(of(turnCapability({ home: 'PROJECT', projectId: 'p1' }))).not.toContain('ask_agent')
    expect(of(turnCapability({ home: 'TASK', projectId: 'p1', taskId: 't1' }))).toContain('ask_agent')
  })

  it("finds a Computer's preview from a conversation with one person, as it does from a task's thread", async () => {
    const mine = partFilterFrom(null, new Map([['u1', new Set<string>()]]), async () => new Map())
    const outcome = await toolsForPart(adapter, mine).call(turnCapability(), { id: 'f1', name: 'find_tools', input: { query: 'open a preview of the app running on a computer' } }, options())
    expect(names((outcome as { result: FindToolsAnswer }).result)).toContain('preview_computer_app')
  })

  it('finds none the part may not be told of', async () => {
    expect(names(await find(turnCapability(), ARTEFACT, name => name === 'artefact_new'))).not.toContain('artefact_new')
  })

  it('places every tool only a run can call: found where, or left out and why', () => {
    const own = new Set(conversationTools().map(t => t.name))
    const runOnly = ALL_CONTROL_PLANE_TOOLS.map(t => t.name).filter(n => !isTurnTool(n) && !own.has(n) && !WITHDRAWN_FROM_AGENTS.includes(n))
    expect(runOnly.filter(n => !(n in BACKGROUND_PLACEMENT))).toEqual([])
  })
})

describe("a call of the background work's tool from the reply", () => {
  const refusal = backgroundOnlyRefusal('artefact_new', ['start_work'])

  it('is refused through use_tool, saying how to use it, and nothing is admitted, run or asked', async () => {
    const outcome = await adapter.call(turnCapability(), { id: 'c1', name: 'use_tool', input: { name: 'artefact_new', input: { title: 'Launch', entry: 'index.html' } } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: refusal })
    expect(refusal).toBe('artefact_new is a tool of your background work only, not of this reply: to use it, start the work (start_work) and name artefact_new in its brief. Nothing was run.')
    expect(admitted).toEqual([])
    expect(call).not.toHaveBeenCalled()
    expect(ask).not.toHaveBeenCalled()
  })

  it('is refused in the same words when called by its name', async () => {
    const outcome = await adapter.call(turnCapability(), { id: 'c1', name: 'artefact_new', input: { title: 'Launch', entry: 'index.html' } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: refusal })
    expect(call).not.toHaveBeenCalled()
  })

  it('keeps the ordinary refusal for one at Never', async () => {
    const never = turnCapability({ permissions: permissions([{ name: 'artefact_new', state: 'never' }]) })
    const outcome = await adapter.call(never, { id: 'c1', name: 'use_tool', input: { name: 'artefact_new', input: {} } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: 'artefact_new is not a tool you can use here. Search with find_tools for one that does what you want.' })
  })
})
