/**
 * The tool adapter (conversation layer spec, Tool execution contract): a call within the wait limit answers in
 * the turn; past it the same call is detached — started once, never again — and its late result is settled on its
 * own row, once. A tool at Ask is offered with a reason and its call waits for a person instead of running. The
 * operation rows are an in-memory stand-in here; the real rows are tested against the database in
 * operationRows.integration.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { MailboxSink, OperationEnd, ToolCallOutcome, TurnCapability } from '../../contract'
import type { AskInput } from '../../work/toolCalls/ask'
import { createToolAdapter, leadToolOffer } from '../toolAdapter'
import { conversationTools } from '../../work/registry'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'
import { memoryRows } from './toolAdapterHarness'

// start_work reads the database to find the places it may offer; it is tested beside its own code.
vi.mock('../../work/workers', () => ({ workerTools: () => [], workerOwner: {} }))
// answer_approval and cancel_operation count what waits in the conversation; they are tested beside their own code.
vi.mock('../../work/toolCalls', () => ({ toolCallTools: () => [], toolCallOwner: {} }))
// The lead's own recall, remember, forget and used_memory read memory; they are tested beside their own code.
vi.mock('../../memory', () => ({ memoryTools: [] }))
// The lead's knowledge tools are tested beside their own code.
vi.mock('../../memory/leadKnowledgeTools', () => ({ knowledgeTools: [] }))
// suggest_place is tested beside its own code.
vi.mock('../../placesSuggest', () => ({ placeTools: [] }))
// The lead's ledger tool is tested beside its own code.
vi.mock('../../long/ledgerTool', () => ({ ledgerTool: { name: 'ledger', offered: async () => false } }))
// expand, messages and offer_new_conversation read the record; they are tested beside their own code.
vi.mock('../../long/zoom', () => ({ zoomTools: [] }))
// keep_listening reads the voice turn block's flag, and is tested beside its own code.
vi.mock('../../coordinator/keepListening', async importOriginal => ({
  ...(await importOriginal<typeof import('../../coordinator/keepListening')>()), keepListeningTool: { name: 'keep_listening', offered: async () => false },
}))
// set_listening_style reads adaptive voice listening's flag, and is tested beside its own code.
vi.mock('../../voice/listening/styleTool', () => ({ listeningStyleTool: { name: 'set_listening_style', offered: async () => false } }))

let rows: ReturnType<typeof memoryRows>
let call: ReturnType<typeof vi.fn<(name: string, capability: TurnCapability, args: unknown) => Promise<unknown>>>
let logError: ReturnType<typeof vi.fn<(message: string, err: unknown) => void>>
let mailbox: MailboxSink & { operationSettled: ReturnType<typeof vi.fn<MailboxSink['operationSettled']>> }
let ask: ReturnType<typeof vi.fn<(input: AskInput) => Promise<ToolCallOutcome>>>
let settle: ReturnType<typeof vi.fn<(id: string, end: OperationEnd) => Promise<boolean>>>
let adapter: ReturnType<typeof createToolAdapter>
const capability = turnCapability()
/** Every tool the turn may use, shown or found by search. */
const offerOf = (c: TurnCapability) => leadToolOffer(c, conversationTools())

function options(waitLimitMs = 50, signal = new AbortController().signal) {
  return { waitLimitMs, signal, mailbox }
}

beforeEach(() => {
  rows = memoryRows()
  call = vi.fn(async () => ({ tasks: [] }))
  logError = vi.fn<(message: string, err: unknown) => void>()
  mailbox = { operationSettled: vi.fn<MailboxSink['operationSettled']>() }
  ask = vi.fn(async () => ({ status: 'waitingApproval' as const, operationId: 'asked-1' }))
  // As settleOperation: once, from a running row only.
  settle = vi.fn(async (id: string, end: OperationEnd) => {
    const row = rows.rows.find(r => r.id === id)!
    if (row.state !== 'RUNNING') return false
    row.state = end.state
    row.end = end
    return true
  })
  adapter = createToolAdapter({ rows, call, ask, settle, logError })
})

describe('a call refused before it starts leaves no row @SC-958', () => {
  it.each([
    ['a tool that starts work', 'run_task', { taskId: 't1' }],
    ["the data path's memory", 'remember', { scope: 'person', title: 'Tea', body: 'Prefers tea to coffee.', kind: 'preference' }],
    ['a name no tool has', 'drop_database', {}],
  ])('%s', async (_what, name, input) => {
    const outcome = await adapter.call(capability, { id: 'c1', name, input }, options())
    expect(outcome.status).toBe('refused')
    expect(rows.rows).toHaveLength(0)
    expect(call).not.toHaveBeenCalled()
  })

  it('arguments that do not fit the tool', async () => {
    const outcome = await adapter.call(capability, { id: 'c1', name: 'get_task_details', input: { taskId: 42 } }, options())
    expect(outcome).toMatchObject({ status: 'refused', reason: expect.stringContaining('taskId') })
    expect(rows.rows).toHaveLength(0)
  })

  it("a tool the agent may not use without asking, or at all", async () => {
    const limited = turnCapability({ permissions: { bypassed: false, allowedTools: [{ name: 'delete_task', state: 'never' }], allowedBashPatterns: [], neverTools: ['delete_task'] } })
    expect((await adapter.call(limited, { id: 'c1', name: 'delete_task', input: { taskId: 't1' } }, options())).status).toBe('refused')
    expect((await adapter.call(limited, { id: 'c2', name: 'list_tasks', input: { projectId: 'p1' } }, options())).status).toBe('refused')
    expect(rows.rows).toHaveLength(0)
  })

  it('a turn already stopped', async () => {
    const stop = new AbortController()
    stop.abort()
    expect((await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options(50, stop.signal))).status).toBe('refused')
    expect(rows.rows).toHaveLength(0)
  })
})

describe('a call that only reads, which may run beside others in its step (#28) @SC-1838', () => {
  const asked = (name: string) => ({ id: 'c1', name, input: {} })

  it('is a read tool the turn calls as asked', () => {
    expect(adapter.readsOnly!(capability, asked('list_tasks'))).toBe(true)
    expect(adapter.readsOnly!(capability, asked('list_projects'))).toBe(true)
  })

  it('is never a call that writes, starts work, is the conversation\'s own, waits for approval or is refused', () => {
    for (const name of ['create_task', 'run_task', 'keep_listening', 'drop_database']) expect(adapter.readsOnly!(capability, asked(name))).toBe(false)
    const asking = turnCapability({ permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] } })
    expect(adapter.readsOnly!(asking, asked('list_tasks'))).toBe(false)
    expect(adapter.readsOnly!(turnCapability({ trigger: 'REPORT' }), asked('list_tasks'))).toBe(false)
  })
})

describe('the tools the lead is given @SC-958', () => {
  it("are the quick tools the agent may use in the place, without the ones that start work or the data path's", async () => {
    const names = (await offerOf(capability)).map(t => t.name)
    expect(names).toEqual(expect.arrayContaining(['list_tasks', 'get_task_details', 'create_task', 'add_comment']))
    for (const absent of ['set_task_schedule', 'create_routine', 'update_routine', 'remember', 'forget', 'recall', 'start_app', 'tick_subtask', 'set_result']) {
      expect(names).not.toContain(absent)
    }
  })

  it("offer run_task and create_task as the conversation's own, which start work as an operation", async () => {
    const tools = await adapter.toolsFor(capability)
    expect(tools.filter(t => t.name === 'run_task')).toHaveLength(1)
    expect(tools.find(t => t.name === 'run_task')!.description).toMatch(/do not wait for it/)
    expect(tools.find(t => t.name === 'create_task')!.input.safeParse({ title: 't', projectId: 'p', orgId: 'o' }).success).toBe(false)
  })

  it('leave out what the agent may never use, and offer what it may use only by asking with a reason to give', async () => {
    const limited = turnCapability({ permissions: { bypassed: false, allowedTools: [{ name: 'list_tasks', state: 'always' }, { name: 'get_task_details', state: 'ask' }, { name: 'delete_task', state: 'never' }], allowedBashPatterns: [], neverTools: ['delete_task'] } })
    const tools = await offerOf(limited)
    const asking = tools.filter(t => t.description.includes("approval first"))
    expect(tools.filter(t => !asking.includes(t)).map(t => t.name)).toEqual(['list_tasks'])
    expect(asking.map(t => t.name)).toEqual(expect.arrayContaining(['get_task_details', 'run_task', 'create_task']))
    expect(tools.map(t => t.name)).not.toContain('delete_task')
    const getTask = tools.find(t => t.name === 'get_task_details')!
    expect(getTask.input.safeParse({ taskId: 't1' }).success).toBe(false)
    expect(getTask.input.safeParse({ taskId: 't1', reason: 'to see what is left' }).success).toBe(true)
  })

  it('are only the reading tools for a turn that answers no one', async () => {
    const names = (await adapter.toolsFor(turnCapability({ actingUserId: null, readerUserId: 'u1' }))).map(t => t.name)
    expect(names).toContain('list_tasks')
    expect(names).not.toContain('create_task')
    expect(names).not.toContain('add_comment')
  })

  it('are none in a report turn, which speaks and starts no work, and a call it makes anyway is refused', async () => {
    const report = turnCapability({ actingUserId: null, readerUserId: 'u1', trigger: 'REPORT' })
    expect(await adapter.toolsFor(report)).toEqual([])
    expect(await adapter.call(report, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())).toMatchObject({ status: 'refused' })
    expect(call).not.toHaveBeenCalled()
    expect(rows.rows).toHaveLength(0)
  })

  it('are the authorising person\'s in a continuation turn', async () => {
    const names = (await adapter.toolsFor(turnCapability({ trigger: 'CONTINUATION', continuationDepth: 1 }))).map(t => t.name)
    expect(names).toContain('create_task')
  })

  it('carry a description and a schema the call is checked against', async () => {
    const getTask = (await adapter.toolsFor(capability)).find(t => t.name === 'get_task_details')!
    expect(getTask.description).toMatch(/^A task with its comments and attachments\. Each attachment has a reference/)
    expect(getTask.input.safeParse({ taskId: 't1' }).success).toBe(true)
    expect(getTask.input.safeParse({}).success).toBe(false)
  })
})

describe('the tool search under a part that is not offered a tool', () => {
  const viaUseTool = { id: 'c1', name: 'use_tool', input: { name: 'list_boards', input: { projectId: 'p1' } } }

  it('runs a folded tool through use_tool as before when the part is offered it', async () => {
    expect((await offerOf(capability)).map(t => t.name)).toContain('list_boards')
    expect(await adapter.call(capability, viaUseTool, options())).toMatchObject({ status: 'done' })
  })

  it('refuses it as no tool of this turn, without running it, when the part is not offered it', async () => {
    const outcome = await adapter.call(capability, viaUseTool, { ...options(), notOffered: name => name === 'list_boards' })
    expect(outcome).toMatchObject({ status: 'refused' })
    expect(call).not.toHaveBeenCalled()
    expect(rows.rows).toHaveLength(0)
  })
})
