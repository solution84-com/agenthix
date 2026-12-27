/**
 * An agent's run and its own place's artefacts and status update, against the real test database: it publishes to its
 * own project and to no other whatever it is told, in its person's own space it has their status update alone and only
 * while nobody else reads the conversation, and what it copies from a conversation came from its own place.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64')

import { prisma } from '../../test/db'
import * as fakeRuntime from '../../test/fakes/siteRuntimeStore'
import { createConversation, createProject, createSession, createUserWithRole, joinProjectAs } from '../../test/factories'
import { writeConversationFile } from '../../storage/conversationStore'
import type { CallerContext } from '../../server/controlplane/types'
import { listArtefactsOp, publishArtefactOp, readArtefactOp, readStatusOp, writeStatusOp } from '../toolOps'

const SITE = 'site-1'
const page = (text: string) => [{ path: 'index.html', text }]
const code = (p: Promise<unknown>) => p.then(() => 'done', (e: { code?: string }) => e.code)

let runs = 0
/** A run for this person, in the project named or in their own storage, for a conversation or for none (a routine's). */
async function run(userId: string, projectId: string | null, opts: { conversationId?: string; writes?: boolean; startedBy?: string } = {}) {
  const session = await createSession({
    userId, primaryOwnerType: projectId ? 'project' : 'user', primaryOwnerId: projectId ?? userId, conversationId: opts.conversationId ?? null,
  })
  const runId = `run-${++runs}`
  fakeRuntime.addRun(SITE, { id: runId, sessionId: session.id, taskId: null, status: 'RUNNING' } as never)
  const ctx = {
    kind: 'run',
    claims: {
      siteId: SITE, sessionId: session.id, taskId: null, projectId, agentId: session.agentId, userId, startedBy: opts.startedBy ?? 'person',
      runner: projectId ? { kind: 'project', projectId } : { kind: 'person', userId },
      permissions: { bypassed: false, neverTools: [], allowedBashPatterns: [], allowedTools: opts.writes === false ? [] : [{ name: 'write_file', state: 'always' }] },
    },
  } as unknown as CallerContext
  return { ctx, runId, agentId: session.agentId as string }
}

async function world() {
  const [avery, viewer] = await Promise.all([1, 2].map(() => createUserWithRole('MEMBER')))
  const project = await createProject({ accessLevel: 'PRIVATE' })
  const other = await createProject({ accessLevel: 'PRIVATE' })
  await joinProjectAs(project.id, avery!.id, 'MEMBER')
  await joinProjectAs(other.id, avery!.id, 'MEMBER')
  await joinProjectAs(project.id, viewer!.id, 'VIEWER')
  return { avery: avery!.id, viewer: viewer!.id, project: project.id, other: other.id }
}

async function shown(conversationId: string, from: string[]) {
  const id = `20261224T1015001${String(++runs).padStart(2, '0')}Z-0000000a`
  await prisma.conversationArtefact.create({
    data: {
      id, conversationId, title: 'Launch board', kind: 'page', entry: 'index.html', madeInPlace: from[0]!, sourcePlaces: from, contentId: `${id}_00000001`,
      files: [{ path: 'index.html', size: 5, sha256: createHash('sha256').update('shown').digest('hex') }],
    },
  })
  await writeConversationFile({ conversationId, kind: 'artefact', itemId: `${id}_00000001` }, 'index.html', Buffer.from('shown'))
  return id
}

describe("a run's own project @SC-2667", () => {
  it('gets its artefact and its status update, named as the agent\'s, a routine\'s run included', async () => {
    const w = await world()
    const { ctx, runId, agentId } = await run(w.avery, w.project, { startedBy: 'schedule' })
    const made = await publishArtefactOp(ctx, { runId, title: 'Plan', files: page('one') })
    expect(await prisma.placeArtefact.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ projectId: w.project, writtenByAgentId: agentId, writtenById: w.avery })
    expect((await listArtefactsOp(ctx, { runId })).artefacts).toMatchObject([{ id: made.id }])
    expect(await writeStatusOp(ctx, { runId, files: page('going well') })).toMatchObject({ title: 'Status update' })
    expect(await readStatusOp(ctx, { runId })).toMatchObject({ status: { text: 'going well' } })
  })

  it('is the only one it reaches, whatever it is told', async () => {
    const w = await world()
    const elsewhere = await run(w.avery, w.other)
    const theirs = await publishArtefactOp(elsewhere.ctx, { runId: elsewhere.runId, title: 'Elsewhere', files: page('x') })
    const { ctx, runId } = await run(w.avery, w.project)
    const made = await publishArtefactOp(ctx, { runId, projectId: w.other, title: 'Plan', files: page('one') })
    expect(await prisma.placeArtefact.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ projectId: w.project })
    expect(await code(readArtefactOp(ctx, { runId, id: theirs.id }))).toBe('not_found')
    expect(await code(publishArtefactOp(ctx, { runId, id: theirs.id, version: theirs.version, files: page('y') }))).toBe('not_found')
  })

  it('is refused to a run that only reads, one that is not its own, and one for a Viewer', async () => {
    const w = await world()
    const reads = await run(w.avery, w.project, { writes: false })
    expect(await code(writeStatusOp(reads.ctx, { runId: reads.runId, files: page('x') }))).toBe('forbidden')
    expect(await code(readStatusOp(reads.ctx, { runId: reads.runId }))).toBe('done')
    const { ctx } = await run(w.avery, w.project)
    expect(await code(writeStatusOp(ctx, { runId: reads.runId, files: page('x') }))).toBe('forbidden')
    expect(await code(writeStatusOp(ctx, { files: page('x') }))).toBe('invalid')
    const viewer = await run(w.viewer, w.project)
    expect(await code(readStatusOp(viewer.ctx, { runId: viewer.runId }))).toBe('not_found')
  })

  it('takes a copy of what its conversation shows only when it came from there', async () => {
    const w = await world()
    const conversation = await createConversation({ openedById: w.avery })
    const { ctx, runId } = await run(w.avery, w.project, { conversationId: conversation.id })
    const mine = await shown(conversation.id, [`project:${w.project}`])
    const made = await publishArtefactOp(ctx, { runId, shownArtefactId: mine })
    expect(made).toMatchObject({ title: 'Launch board', entry: 'index.html' })
    expect(await readArtefactOp(ctx, { runId, id: made.id })).toMatchObject({ text: 'shown' })
    for (const from of [[`project:${w.other}`], [`project:${w.project}`, `project:${w.other}`]]) {
      const id = await shown(conversation.id, from)
      expect(await code(publishArtefactOp(ctx, { runId, shownArtefactId: id }))).toBe('not_found')
    }
    expect(await code(publishArtefactOp(ctx, { runId, title: 'Both', files: page('x'), shownArtefactId: mine }))).toBe('invalid')
  })
})

describe("a run in a person's own space @SC-2667", () => {
  it('has their own status update, and no artefacts', async () => {
    const w = await world()
    const { ctx, runId } = await run(w.avery, null)
    await writeStatusOp(ctx, { runId, files: page('mine') })
    expect(await prisma.placeArtefact.findFirstOrThrow({ where: { personId: w.avery } })).toMatchObject({ projectId: null })
    expect(await code(listArtefactsOp(ctx, { runId }))).toBe('invalid')
    expect(await code(publishArtefactOp(ctx, { runId, title: 'x', files: page('x') }))).toBe('invalid')
  })

  it('is told nothing of it where another person reads the conversation', async () => {
    const w = await world()
    const conversation = await createConversation({ openedById: w.avery })
    const { ctx, runId } = await run(w.avery, null, { conversationId: conversation.id })
    expect(await code(readStatusOp(ctx, { runId }))).toBe('done')
    await prisma.conversationMember.create({ data: { conversationId: conversation.id, personId: w.viewer, role: 'MEMBER', addedById: w.avery } })
    expect(await code(readStatusOp(ctx, { runId }))).toBe('forbidden')
  })
})
