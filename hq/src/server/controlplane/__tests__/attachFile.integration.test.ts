/**
 * attach_file, deprecated (adr-0204), against the real test database: who may write to a task (its project's
 * entitlement), that a file name is one plain name, and that the file goes into the task's own folder through the
 * site's checked write (replaced here), under attachments/, with no row on hq and a reference to the task's file.
 * A refusal writes nothing. get_task_details lists no attachments.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))

import { attachFileOp, getTaskDetailsOp } from '../taskOps'
import { ControlPlaneError } from '../types'
import { seedWorld, chatCtx, runCtx, connCtx, expectForbidden, expectNoTask, type World } from './controlPlaneFixtures'

const saved = { hqStorageRoot: process.env.HQ_STORAGE_ROOT, serverUrl: process.env.WASP_SERVER_URL }
let root: string
const restoreEnv = (key: 'HQ_STORAGE_ROOT' | 'WASP_SERVER_URL', value: string | undefined) => {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'attach-file-'))
  process.env.HQ_STORAGE_ROOT = root
  process.env.WASP_SERVER_URL = 'https://hq.example'
})
afterAll(async () => {
  restoreEnv('HQ_STORAGE_ROOT', saved.hqStorageRoot)
  restoreEnv('WASP_SERVER_URL', saved.serverUrl)
  await fs.rm(root, { recursive: true, force: true })
})

let w: World
let writes: unknown[][]
const write = vi.fn(async (loc: unknown, folder: string, name: string, bytes: Buffer) => {
  writes.push([loc, folder, name, bytes.toString('utf8')])
  return { name, path: `${folder}/${name}` }
})
beforeEach(async () => {
  writes = []
  w = await seedWorld()
})

const attach = (ctx: Parameters<typeof attachFileOp>[0], filename = 'notes.md', content = 'hello') =>
  attachFileOp(ctx, { taskId: w.task.id, filename, content }, write)

describe('attach_file — project entitlement @SC-2268', () => {
  it("writes into the task's folder for a member of its project, with no row on hq", async () => {
    const result = await attach(chatCtx(w.member.id))
    expect(result.success).toBe(true)
    expect(writes).toEqual([[{ ownerType: 'project', ownerId: w.project.id, workspaceId: null, taskId: w.task.id }, 'attachments', 'notes.md', 'hello']])
    expect(await fs.readdir(root)).toEqual([])
  })

  it("refuses a chat caller who is not entitled to the task's project, and writes nothing", async () => {
    await expectNoTask(attach(chatCtx(w.outsider.id)))
    expect(writes).toEqual([])
  })

  it('refuses an unattended run confined to another project, and writes nothing', async () => {
    await expectForbidden(attach(runCtx('another-project', { userId: w.member.id })))
    expect(writes).toEqual([])
  })

  it('404s an unknown task before any write', async () => {
    const attempt = attachFileOp(runCtx(w.project.id), { taskId: 'no-such-task', filename: 'notes.md', content: 'hello' }, write)
    await expect(attempt).rejects.toMatchObject({ code: 'not_found' })
    expect(writes).toEqual([])
  })
})

describe('attach_file — file name', () => {
  const UNSAFE = ['../../escape.md', 'nested/notes.md', 'nested\\notes.md', '..', '.', '', 'bad\u0000.md', 'line\nbreak.md', 'x'.repeat(256)]

  it.each(UNSAFE)('refuses %j as invalid and writes nothing', async (filename) => {
    const attempt = attach(runCtx(w.project.id), filename)
    await expect(attempt).rejects.toBeInstanceOf(ControlPlaneError)
    await expect(attempt).rejects.toMatchObject({ code: 'invalid' })
    expect(writes).toEqual([])
  })

  it("answers the file's reference in the task's folder, as the site named it — no URL, no path @SC-1548", async () => {
    const result = await attach(runCtx(w.project.id), 'notes v2.md')
    const project = await prisma.project.findUniqueOrThrow({ where: { id: w.project.id } })
    expect(result).toEqual({ success: true, fileName: 'notes v2.md', reference: `tasks/${project.key}-1/attachments/notes%20v2.md` })
    expect(JSON.stringify(result)).not.toContain(root)
    expect(JSON.stringify(result)).not.toContain('hq.example')
  })
})

describe('get_task_details — no attachments (adr-0204) @SC-1548', () => {
  it("answers an empty attachments list, and the task's own key and reference", async () => {
    await attach(chatCtx(w.member.id))
    const project = await prisma.project.findUniqueOrThrow({ where: { id: w.project.id } })
    const details = await getTaskDetailsOp(chatCtx(w.member.id), { taskId: w.task.id })
    expect(details.reference).toBe(`tasks/${project.key}-1`)
    expect(details.attachments).toEqual([])
  })
})
