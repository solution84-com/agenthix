/**
 * The tool adapter (conversation layer spec, Tool execution contract): a call within the wait limit answers in
 * the turn; past it the same call is detached — started once, never again — and its late result is settled on its
 * own row, once. A tool at Ask is offered with a reason and its call waits for a person instead of running. The
 * operation rows are an in-memory stand-in here; the real rows are tested against the database in
 * operationRows.integration.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { RESULT_CAP_CHARS, RESULT_TOO_LARGE } from '../../../shared/conversations/protocol'
import { ControlPlaneError } from '../../../server/controlplane/types'
import { idempotencyKey } from '../turnTools'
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

describe('a call that answers within the wait limit @SC-957', () => {
  it("is done in the turn, its row created first and completed at once, and the mailbox is not told", async () => {
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(outcome).toEqual({ status: 'done', operationId: 'op-1', result: { tasks: [] }, sourcePlaces: ['person:u1'] })
    expect(rows.rows).toMatchObject([{ id: 'op-1', state: 'COMPLETED', promoted: false }])
    expect(call).toHaveBeenCalledWith('list_tasks', capability, { projectId: 'p1' })
    expect(mailbox.operationSettled).not.toHaveBeenCalled()
  })

  it('returns a result over the cap cut to fit, with the line telling the lead to brief a worker', async () => {
    call.mockResolvedValueOnce({ text: 'x'.repeat(RESULT_CAP_CHARS * 2) })
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(outcome.status).toBe('done')
    const result = (outcome as { result: unknown }).result as string
    expect(typeof result).toBe('string')
    expect(result.length).toBeLessThanOrEqual(RESULT_CAP_CHARS)
    expect(result.endsWith(`[${RESULT_TOO_LARGE}]`)).toBe(true)
    expect(rows.rows[0].settlement).toEqual({ state: 'COMPLETED', result })
  })

  it("is refused in the operation's own words when the operation refuses it, and leaves nothing running", async () => {
    call.mockRejectedValueOnce(new ControlPlaneError('forbidden', 'list_tasks requires membership of this project'))
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: 'list_tasks requires membership of this project' })
    expect(rows.rows).toMatchObject([{ state: 'FAILED' }])
  })

  it('is refused without the internal error when the operation fails unexpectedly, and the failure is logged', async () => {
    call.mockRejectedValueOnce(new Error('connection string postgres://secret'))
    const outcome = await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: 'list_tasks failed' })
    expect(logError).toHaveBeenCalledOnce()
  })
})

describe('a call past the wait limit is detached, never restarted @SC-957', () => {
  it('returns accepted, carries on, and settles its late result on the same row, with its report turn', async () => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    const outcome = await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1', title: 'New' } }, options(10))
    expect(outcome).toEqual({ status: 'accepted', operationId: 'op-1' })
    expect(rows.rows).toMatchObject([{ id: 'op-1', state: 'RUNNING', promoted: true }])
    expect(settle).not.toHaveBeenCalled()

    slow.resolve({ success: true })
    await tick()
    await tick()
    expect(rows.rows).toHaveLength(1)
    expect(settle).toHaveBeenCalledExactlyOnceWith('op-1', { state: 'COMPLETED', result: { summary: '{"success":true}' } })
    expect(rows.rows[0]).toMatchObject({ id: 'op-1', state: 'COMPLETED' })
    expect(call).toHaveBeenCalledOnce()
  })

  it('an identical call while it runs is that call: the same id, and nothing starts again', async () => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    const first = await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1', title: 'New' } }, options(10))
    const again = await adapter.call(capability, { id: 'c2', name: 'update_task', input: { title: 'New', taskId: 't1' } }, options(10))
    expect(again).toEqual({ status: 'accepted', operationId: (first as { operationId: string }).operationId })
    expect(call).toHaveBeenCalledOnce()
    slow.resolve({ success: true })
  })

  it('a late refusal settles the row as failed, in its own words', async () => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options(10))
    slow.reject(new ControlPlaneError('unavailable', 'The project\'s site is offline'))
    await tick()
    await tick()
    expect(settle).toHaveBeenCalledExactlyOnceWith('op-1', { state: 'FAILED', error: "The project's site is offline" })
  })

  it.each(['stop', 'interrupt'])('a turn a person cut (%s) while it waits detaches the call, which completes to a card with no report turn', async (reason) => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    const stop = new AbortController()
    const pending = adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options(60_000, stop.signal))
    await tick()
    stop.abort(reason)
    expect(await pending).toEqual({ status: 'accepted', operationId: 'op-1' })
    slow.resolve({ tasks: [] })
    await tick()
    await tick()
    expect(rows.rows[0].state).toBe('COMPLETED')
    expect(rows.rows[0].end).toMatchObject({ state: 'COMPLETED', noReport: true })
    expect(call).toHaveBeenCalledOnce()
  })

  it('a turn lost to recovery, not cut by a person, still gets its report turn', async () => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    const stop = new AbortController()
    const pending = adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options(60_000, stop.signal))
    await tick()
    stop.abort('lost')
    await pending
    slow.resolve({ tasks: [] })
    await tick()
    await tick()
    expect(rows.rows[0].end).not.toHaveProperty('noReport')
  })

  it('a detached call stopped meanwhile keeps its stopped end: the late result is abandoned', async () => {
    const slow = deferred<unknown>()
    call.mockReturnValueOnce(slow.promise)
    await adapter.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 't1' } }, options(10))
    rows.rows[0].state = 'CANCELLED'
    slow.resolve({ success: true })
    await tick()
    await tick()
    expect(rows.rows[0].state).toBe('CANCELLED')
    expect(rows.rows[0].end).toBeUndefined()
  })

  it('once it has ended, the same call made again is a new call', async () => {
    await adapter.call(capability, { id: 'c1', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    await adapter.call(capability, { id: 'c2', name: 'list_tasks', input: { projectId: 'p1' } }, options())
    expect(call).toHaveBeenCalledTimes(2)
    expect(rows.rows.map(r => r.id)).toEqual(['op-1', 'op-2'])
  })
})

describe('a task given by its key @SC-957', () => {
  const resolveTask = async <T,>(args: T): Promise<T> => {
    const given = (args as { taskId: string }).taskId
    if (given !== 'WAL-2') throw new ControlPlaneError('not_found', 'There is no task with the key or id "WAL-9"')
    return { ...args, taskId: 't2' }
  }

  it('is called, and keyed for idempotency, by the task\'s id', async () => {
    adapter = createToolAdapter({ rows, call, ask, settle, logError, resolveTask })
    await adapter.call(capability, { id: 'c1', name: 'get_task_details', input: { taskId: 'WAL-2' } }, options())
    expect(call).toHaveBeenCalledWith('get_task_details', capability, { taskId: 't2' })
    expect(rows.rows[0]!.key).toBe(idempotencyKey('get_task_details', { taskId: 't2' }))
  })

  it('is refused in the lookup\'s words when it names no task, with no row', async () => {
    adapter = createToolAdapter({ rows, call, ask, settle, logError, resolveTask })
    const outcome = await adapter.call(capability, { id: 'c1', name: 'get_task_details', input: { taskId: 'WAL-9' } }, options())
    expect(outcome).toEqual({ status: 'refused', reason: 'There is no task with the key or id "WAL-9"' })
    expect(rows.rows).toHaveLength(0)
    expect(call).not.toHaveBeenCalled()
  })
})

describe('the idempotency key @SC-957', () => {
  it('is the same for the same arguments in any order, and differs for different ones', () => {
    expect(idempotencyKey('update_task', { taskId: 't1', title: 'A' })).toBe(idempotencyKey('update_task', { title: 'A', taskId: 't1' }))
    expect(idempotencyKey('update_task', { taskId: 't1', title: 'A' })).not.toBe(idempotencyKey('update_task', { taskId: 't1', title: 'B' }))
    expect(idempotencyKey('update_task', { taskId: 't1' })).not.toBe(idempotencyKey('archive_task', { taskId: 't1' }))
  })
})
