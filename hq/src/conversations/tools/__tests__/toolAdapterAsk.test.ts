/**
 * The tool adapter (conversation layer spec, Tool execution contract): a call within the wait limit answers in
 * the turn; past it the same call is detached — started once, never again — and its late result is settled on its
 * own row, once. A tool at Ask is offered with a reason and its call waits for a person instead of running. The
 * operation rows are an in-memory stand-in here; the real rows are tested against the database in
 * operationRows.integration.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ControlPlaneError } from '../../../server/controlplane/types'
import { noteProjectRead } from '../../placesRead'
import type { MailboxSink, OperationEnd, ToolCallOutcome, TurnCapability } from '../../contract'
import type { AskInput } from '../../work/toolCalls/ask'
import { createToolAdapter } from '../toolAdapter'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'
import { deferred, memoryRows, tick } from './toolAdapterHarness'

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

describe('a call of a tool at Ask @SC-959', () => {
  const asking = turnCapability({ permissions: { bypassed: false, allowedTools: [{ name: 'run_task', state: 'always' }, { name: 'update_task', state: 'ask' }, { name: 'create_task', state: 'ask' }], allowedBashPatterns: [], neverTools: [] } })

  it('does not run: it asks, with the reason apart from the arguments, and the lead is told it waits', async () => {
    const outcome = await adapter.call(asking, { id: 'c1', name: 'update_task', input: { taskId: 't1', title: 'New', reason: 'to rename it as asked' } }, options())
    expect(outcome).toEqual({ status: 'waitingApproval', operationId: 'asked-1' })
    expect(ask).toHaveBeenCalledExactlyOnceWith({ capability: asking, toolName: 'update_task', args: { taskId: 't1', title: 'New' }, reason: 'to rename it as asked' })
    expect(call).not.toHaveBeenCalled()
    expect(rows.rows).toHaveLength(0)
  })

  it('is refused without a reason, and asks nothing', async () => {
    const outcome = await adapter.call(asking, { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options())
    expect(outcome).toMatchObject({ status: 'refused', reason: expect.stringContaining('reason') })
    expect(ask).not.toHaveBeenCalled()
  })

  it("asks for the conversation's own tool at Ask, such as create_task, without running it", async () => {
    const input = { title: 'Fix it', projectId: 'p1', when: 'now', assignedAgentId: 'a1', workspaceId: null, reason: 'so it gets done today' }
    const outcome = await adapter.call(asking, { id: 'c1', name: 'create_task', input }, options())
    expect(outcome.status).toBe('waitingApproval')
    const { reason: _reason, ...args } = input
    expect(ask).toHaveBeenCalledExactlyOnceWith({ capability: asking, toolName: 'create_task', args, reason: 'so it gets done today' })
  })

  it('never asks for a tool at Never, nor for a turn that acts for no one', async () => {
    const never = turnCapability({ permissions: { bypassed: false, allowedTools: [{ name: 'update_task', state: 'never' }], allowedBashPatterns: [], neverTools: ['update_task'] } })
    expect((await adapter.call(never, { id: 'c1', name: 'update_task', input: { taskId: 't1', reason: 'x' } }, options())).status).toBe('refused')
    const noOne = { ...asking, actingUserId: null, readerUserId: 'u1' }
    expect((await adapter.call(noOne, { id: 'c2', name: 'update_task', input: { taskId: 't1', reason: 'x' } }, options())).status).toBe('refused')
    expect(ask).not.toHaveBeenCalled()
  })

  it('a tool at Always is still called directly', async () => {
    const outcome = await adapter.call(turnCapability(), { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options())
    expect(outcome.status).toBe('done')
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the action line of a call that completed @SC-1010', () => {
  function withActions() {
    const write = vi.fn(async () => undefined)
    const before = vi.fn(async () => null)
    adapter = createToolAdapter({ rows, call, ask, settle, logError, actions: { write, before } })
    return { write, before }
  }

  it('is written once the call is done, with its arguments and result', async () => {
    const { write } = withActions()
    call.mockResolvedValueOnce({ success: true, taskId: 't1' })
    await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options())
    expect(write).toHaveBeenCalledExactlyOnceWith(capability, 'update_task', { taskId: 't1' }, { success: true, taskId: 't1' }, null, ['person:u1'])
  })

  it('is not written for a refused call, nor for one detached past the wait limit', async () => {
    const { write } = withActions()
    call.mockRejectedValueOnce(new ControlPlaneError('forbidden', 'no'))
    await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options())
    call.mockReturnValueOnce(deferred<unknown>().promise)
    await adapter.call(capability, { id: 'c2', name: 'update_task', input: { taskId: 't2' } }, options(5))
    expect(write).not.toHaveBeenCalled()
  })

  it('never fails the call when the line cannot be written', async () => {
    const { write } = withActions()
    write.mockRejectedValueOnce(new Error('database down'))
    const outcome = await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options())
    expect(outcome.status).toBe('done')
    expect(logError).toHaveBeenCalledOnce()
  })
})

describe('what a call read (adr-0206)', () => {
  it('labels its operation and its answer with the places its checks let it into', async () => {
    call.mockImplementationOnce(async () => {
      noteProjectRead('storefront')
      await tick()
      noteProjectRead('payments')
      return { tasks: [] }
    })
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(outcome).toMatchObject({ status: 'done', sourcePlaces: ['person:u1', 'project:payments', 'project:storefront'] })
    expect(rows.rows[0]!.places).toEqual(['person:u1', 'project:payments', 'project:storefront'])
  })

  it('labels a detached call before its end is settled, so its card carries what it read', async () => {
    const answer = deferred<unknown>()
    call.mockImplementationOnce(async () => {
      noteProjectRead('payments')
      return answer.promise
    })
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options(5))
    expect(outcome).toEqual({ status: 'accepted', operationId: 'op-1' })
    let placesWhenSettled: string[] | null = null
    settle.mockImplementationOnce(async (id: string) => { placesWhenSettled = [...rows.rows.find(r => r.id === id)!.places]; return true })
    answer.resolve({ tasks: [] })
    await vi.waitFor(() => expect(settle).toHaveBeenCalled())
    expect(placesWhenSettled).toEqual(['person:u1', 'project:payments'])
  })

  it('notes nothing outside a call', () => {
    expect(() => noteProjectRead('storefront')).not.toThrow()
  })
})
