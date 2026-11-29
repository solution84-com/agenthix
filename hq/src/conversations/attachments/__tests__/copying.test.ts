/**
 * Copying an attachment into a place (attachments spec sections 6 and 7; rule R3; security rules 6, 8 and 11).
 */
import { describe, it, expect, vi } from 'vitest'
import { HttpError } from 'wasp/server'
import type { ConversationAttachment } from '@prisma/client'
import { ControlPlaneError, type CallerContext } from '../../../server/controlplane/types'
import { UNKNOWN_ATTACHMENT, copyAttachment, copyRefusal, destinationOf, type CopyDeps } from '../copying'
import { attachmentCopyWith, type AgentCopyDeps, type Worker } from '../agentCopy'

const row = (over: Partial<ConversationAttachment> = {}): ConversationAttachment => ({
  id: '20261124T101200456Z-3f2e1d0c', conversationId: 'c1', sourcePlace: null, name: 'table.csv', kind: 'file',
  type: 'text/csv', size: 3, fingerprint: 'f', addedById: 'u1', addedAt: new Date(), messageId: 'm1',
  deletedAt: null, removedAt: null, ...over,
})

function copyDeps(over: Partial<CopyDeps> = {}) {
  const writes: unknown[][] = []
  const d: CopyDeps = {
    bytes: async () => Buffer.from('a,b'),
    mayWork: vi.fn(async () => {}),
    write: vi.fn(async (loc, folder, name) => { writes.push([loc, folder, name]); return { name, path: folder ? `${folder}/${name}` : name } }),
    placeName: async () => 'Payments',
    ...over,
  }
  return { d, writes }
}

const files = (ownerId = 'p1') => ({ ownerType: 'project' as const, ownerId, workspaceId: null, taskId: null })

describe('R3: copies stay in the source place @SC-2267', () => {
  it('lets an attachment with no source place go to any place, and one of a channel only to its place', () => {
    expect(copyRefusal(null, 'project:p2', '')).toBeNull()
    expect(copyRefusal('project:p1', 'project:p1', 'Payments')).toBeNull()
    expect(copyRefusal('project:p1', 'project:p2', 'Payments')).toBe('This came from Payments; copy it there, or share it first.')
  })

  it("Copy to… another place is refused with the reason, and nothing is written", async () => {
    const { d, writes } = copyDeps()
    await expect(copyAttachment(row({ sourcePlace: 'project:p1' }), { loc: files('p2'), folder: '' }, 'u1', d))
      .rejects.toThrow('This came from Payments; copy it there, or share it first.')
    expect(writes).toEqual([])
  })

  it('needs the person to work in the destination, and keeps the name', async () => {
    const refused = copyDeps({ mayWork: async () => { throw new HttpError(403, 'Viewer') } })
    await expect(copyAttachment(row(), { loc: files(), folder: 'in' }, 'u1', refused.d)).rejects.toMatchObject({ statusCode: 403 })
    expect(refused.writes).toEqual([])
    const ok = copyDeps()
    expect(await copyAttachment(row(), { loc: files(), folder: 'in' }, 'u1', ok.d)).toEqual({ name: 'table.csv', path: 'in/table.csv' })
  })

  it('copies nothing of one cleared by retention', async () => {
    const { d, writes } = copyDeps()
    await expect(copyAttachment(row({ removedAt: new Date() }), { loc: files(), folder: '' }, 'u1', d)).rejects.toMatchObject({ statusCode: 404 })
    expect(writes).toEqual([])
  })
})

describe("attachment_copy's to", () => {
  const place = { ownerType: 'project' as const, ownerId: 'p1' }
  it('reads a folder of the place from its root', () => {
    expect(destinationOf(place, 'files/reports')).toEqual({ loc: files(), folder: 'reports' })
    expect(destinationOf(place, 'files')).toEqual({ loc: files(), folder: '' })
    expect(destinationOf(place, 'tasks/t1/data/')).toEqual({ loc: { ...files(), taskId: 't1' }, folder: 'data' })
    expect(destinationOf(place, 'workspaces/w1')).toEqual({ loc: { ...files(), workspaceId: 'w1' }, folder: '' })
  })

  it.each(['', '/projects/p1/files', '../x', 'files/../../etc', 'files//x', 'code/w1', 'knowledge', 'tasks', 'C:/x', undefined, 3])(
    'refuses %j', to => { expect(destinationOf(place, to)).toBeNull() })
})

describe('attachment_copy(id, to)', () => {
  const worker: Worker = { conversationId: 'c1', place: { ownerType: 'project', ownerId: 'p1' }, person: 'u1' }
  const run = { kind: 'run', claims: { sessionId: 's1' } } as unknown as CallerContext

  function agentDeps(rows: ConversationAttachment[], over: Partial<AgentCopyDeps> = {}) {
    const { d, writes } = copyDeps()
    const deps: AgentCopyDeps = {
      ...d,
      worker: async () => worker,
      row: async (conversationId, id) => rows.find(r => r.conversationId === conversationId && r.id === id) ?? null,
      reads: async () => true,
      ...over,
    }
    return { deps, writes }
  }

  async function refusal(promise: Promise<unknown>): Promise<{ code: string; message: string }> {
    const err = await promise.then(() => null, (e: unknown) => e)
    expect(err).toBeInstanceOf(ControlPlaneError)
    return { code: (err as ControlPlaneError).code, message: (err as Error).message }
  }

  it("copies one of the main conversation into the worker's own place, keeping its name", async () => {
    const { deps, writes } = agentDeps([row()])
    expect(await attachmentCopyWith(run, { id: row().id, to: 'files/in', runId: 'r1' }, deps))
      .toEqual({ copied: true, name: 'table.csv', path: 'files/in/table.csv' })
    expect(writes).toEqual([[files(), 'in', 'table.csv']])
  })

  it("answers another channel's, another conversation's, an unsent and an unknown id exactly alike", async () => {
    const other = row({ id: '20261124T101200456Z-00000001', sourcePlace: 'project:p2' })
    const elsewhere = row({ id: '20261124T101200456Z-00000002', conversationId: 'c2' })
    const unsent = row({ id: '20261124T101200456Z-00000003', messageId: null })
    const { deps, writes } = agentDeps([other, elsewhere, unsent])
    const unknown = await refusal(attachmentCopyWith(run, { id: '20261124T101200456Z-ffffffff', to: 'files', runId: 'r1' }, deps))
    expect(unknown).toEqual({ code: 'not_found', message: UNKNOWN_ATTACHMENT })
    for (const r of [other, elsewhere, unsent]) {
      expect(await refusal(attachmentCopyWith(run, { id: r.id, to: 'files', runId: 'r1' }, deps))).toEqual(unknown)
    }
    expect(writes).toEqual([])
  })

  it("reaches one of its own place's channel", async () => {
    const own = row({ sourcePlace: 'project:p1' })
    const { deps } = agentDeps([own])
    await expect(attachmentCopyWith(run, { id: own.id, to: 'files', runId: 'r1' }, deps)).resolves.toMatchObject({ copied: true })
  })

  it('answers as unknown once its person no longer reads the conversation', async () => {
    const { deps, writes } = agentDeps([row()], { reads: async () => false })
    expect(await refusal(attachmentCopyWith(run, { id: row().id, to: 'files', runId: 'r1' }, deps))).toEqual({ code: 'not_found', message: UNKNOWN_ATTACHMENT })
    expect(writes).toEqual([])
  })

  it('refuses a to outside its place, and writes nothing', async () => {
    const { deps, writes } = agentDeps([row()])
    for (const to of ['/etc', '../x', 'files/../../x', undefined]) {
      expect((await refusal(attachmentCopyWith(run, { id: row().id, to, runId: 'r1' }, deps))).code).toBe('invalid')
    }
    expect(writes).toEqual([])
  })

  it('is for a worker run only: a turn, a connection and a run serving no conversation are refused', async () => {
    const { deps } = agentDeps([row()])
    for (const ctx of [{ kind: 'turn' }, { kind: 'connection' }] as unknown as CallerContext[]) {
      expect((await refusal(attachmentCopyWith(ctx, { id: row().id, to: 'files' }, deps))).code).toBe('forbidden')
    }
    const none = agentDeps([row()], { worker: async () => null })
    expect((await refusal(attachmentCopyWith(run, { id: row().id, to: 'files', runId: 'r1' }, none.deps))).code).toBe('forbidden')
  })
})
