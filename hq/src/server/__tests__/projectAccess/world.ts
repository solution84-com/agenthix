/**
 * A private project with one of each thing a project holds, its admin and member, a Viewer and a Planner of it, and
 * someone outside it. All have the same standing in the organisation, so only their role in the project tells them
 * apart. `argsFor` names every one of those things under each name an operation may take it by.
 */
import { newAppId } from '@agenthix/core'
import { prisma } from '../../../test/db'
import {
  createAgent, createProduct, createProject, createSession, createTeamSpace, createUserWithRole, ensureExecutionSite, joinProjectAs, joinSpaceAs, taskTypeOf, withOpener,
} from '../../../test/factories'
import { WAITING_FOR_SLOT_REASON } from '../../../agents/taskExecutionReasons'
import { childrenFirst, emptyStatement, type ForeignKey } from '../../../test/emptyTables'
import { appendMessage } from '../../../conversations/store/messages'
import { newCommentId, sealPart, sealWords } from '../../../comments/records'
import * as site_ from '../../../test/fakes/siteRuntimeStore'

export const PEOPLE = ['outsider', 'viewer', 'planner', 'admin'] as const
export type Who = (typeof PEOPLE)[number]

/** The workspace as its site answers for it. */
let workspace: Record<string, unknown> | null = null
export const workspaceRow = (id: string) => (workspace?.id === id ? workspace : null)

/** In every value of the work (access.md A7, the second column): a Viewer and a Planner are sent it by nothing. */
export const SECRET = 'Only for who does the work'
/** In every value of the plan (the first column): what is open to them may say it, and nothing else may. */
export const PLAN = 'Only for who sees the tasks'
const work = (field: string) => `${SECRET}: ${field}`
/** Values of the work that are words hq fixes, or ids, so they can't carry `SECRET`: each the world's alone. */
export const WORK_VALUES = [
  'world-run', 'world-workspace', 'world-provider/world-model', 'world-artefact', 'RUN_FAILED', 'RUN_ACTIVE', 'world-queuer', 'world-scheduler',
] as const

let emptying: Promise<string> | undefined
async function statementThatEmpties(): Promise<string> {
  const tables = (await prisma.$queryRaw<{ t: string }[]>`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`).map(r => r.t)
  const keys = await prisma.$queryRaw<ForeignKey[]>`
    SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint
    JOIN pg_class child ON child.oid = conrelid JOIN pg_class parent ON parent.oid = confrelid
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace`
  // An asset and its current version point at each other: the assets' own deletion waits for nothing here.
  const order = childrenFirst(tables, keys.filter(k => !(k.child === 'Asset' && k.parent === 'AssetVersion')))
  return order ? emptyStatement(order, []) : `TRUNCATE TABLE ${tables.map(t => `"${t}"`).join(', ')} CASCADE`
}

/** An empty database with a new world in it, for a call that may have changed the last one. */
export async function freshWorld(): Promise<ProjectWorld> {
  emptying ??= statementThatEmpties()
  for (let tries = 0; ; tries++) {
    try {
      await prisma.$executeRawUnsafe(await emptying)
      site_.reset()
      return await projectWorld()
    } catch (err) {
      // A write the last call left running in the background can meet this one.
      if (tries === 5) throw err
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
}

export async function projectWorld() {
  // The site the dispatch stand-in sends every session to.
  await ensureExecutionSite({ siteId: 'site-1' })
  const [admin, member, viewer, planner, outsider] = await Promise.all(
    Array.from({ length: 5 }, () => createUserWithRole('MEMBER', { displayName: 'Avery Chen' })))
  const space = await createTeamSpace({ key: 'world-space' })
  for (const p of [admin, member, viewer, planner, outsider]) await joinSpaceAs(space.id, p!.id)
  const agent = await createAgent({ name: 'Kernel', handle: 'world-kernel' })
  const project = await createProject({
    accessLevel: 'PRIVATE', spaceId: space.id, key: 'WORLD', name: 'World', slug: 'world', defaultAgentId: agent.id, description: PLAN, runTimeLimitMinutes: 77, runTurnLimit: 78, archiveFinishedAfterDays: 79,
  })
  await joinProjectAs(project.id, admin!.id, 'ADMIN')
  await joinProjectAs(project.id, member!.id, 'MEMBER')
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: viewer!.id, role: 'VIEWER' }, { projectId: project.id, userId: planner!.id, role: 'PLANNER' },
  ] })
  await prisma.projectAgent.create({ data: { projectId: project.id, agentId: agent.id } })
  // Two of the organisation's admins: one who is only a Viewer of the project, and one who has no part in it or its space.
  const [orgViewer, orgOutsider] = await Promise.all([createUserWithRole('ADMIN', { displayName: 'Avery Chen' }), createUserWithRole('ADMIN', { displayName: 'Avery Chen' })])
  await prisma.projectMember.create({ data: { projectId: project.id, userId: orgViewer.id, role: 'VIEWER' } })

  const typeId = await taskTypeOf(project.id)
  const column = await prisma.typeColumn.findFirstOrThrow({ where: { typeId, state: 'TODO' } })
  const milestone = await prisma.milestone.create({ data: { projectId: project.id, number: 3, name: PLAN, date: new Date('2026-12-31') } })
  const sprint = await prisma.sprint.create({ data: { projectId: project.id, number: 1, startDate: new Date('2026-12-07'), finishDate: new Date('2026-12-20') } })
  const field = await prisma.customField.create({ data: { projectId: project.id, name: 'Severity', options: { create: { name: 'High', order: 0 } } }, include: { options: true } })
  const workspaceId = 'world-workspace'
  const site = await prisma.executionSite.findFirstOrThrow()
  // A team of nobody's is in it, so nobody's role comes from there.
  const team = await prisma.team.create({ data: { name: 'Orchard hands', createdBy: admin!.id, projects: { create: { projectId: project.id, role: 'MEMBER', addedById: admin!.id } } } })
  // It runs on that site, and is filed under a product and a program.
  const product = await createProduct({ name: 'Orchard', slug: 'orchard' })
  const program = await prisma.program.create({ data: { name: 'Harvest', slug: 'harvest' } })
  await prisma.project.update({ where: { id: project.id }, data: { executionSiteId: site.id, productId: product.id, programId: program.id } })
  // A project is under a product by naming it among those it works on; `productId` is only the first of them.
  await prisma.projectProduct.create({ data: { projectId: project.id, productId: product.id } })
  const task = await prisma.task.create({ data: {
    projectId: project.id, number: 1, title: PLAN, description: PLAN, typeId, columnId: column.id, state: 'TODO', rank: 'm', assignedAgentId: agent.id,
    onBehalfOfUserId: admin!.id, milestoneId: milestone.id, sprintId: sprint.id, workspaceId, runId: 'world-run', runState: 'RUN_FAILED', runStateReason: work('why it failed'),
    executionState: 'FAILED', modelChoice: 'world-provider/world-model', lastWorkedAt: new Date(), runCount: 1, runStartedBy: 'person', runOnBehalfOfUserId: admin!.id,
    queueDepth: 5, queuedByUserId: 'world-queuer', queuedByAgentId: agent.id, queuedBySessionId: 'world-queuer-session', labels: ['Tax'], priority: 'HIGH',
    scheduleAt: new Date('2027-03-03T03:03:00Z'), scheduleNextDueAt: new Date('2027-03-03T03:03:00Z'), scheduleSetByUserId: 'world-scheduler', scheduleSetByAgentId: agent.id,
    planStart: new Date('2026-12-10'), planFinish: new Date('2026-12-20'), fieldValues: { create: { fieldId: field.id, optionId: field.options[0]!.id } },
    products: { create: { productId: product.id } },
  } })
  const other = await prisma.task.create({ data: {
    projectId: project.id, number: 2, title: 'Another', typeId, columnId: column.id, state: 'TODO', rank: 'n', onBehalfOfUserId: admin!.id, parentId: task.id,
    assignedAgentId: agent.id, runState: 'RUN_ACTIVE', runStateReason: WAITING_FOR_SLOT_REASON, executionState: 'RUNNING', runId: 'world-run-2', runOnBehalfOfUserId: admin!.id,
  } })
  // With a plan and nothing else: it has never run, and nobody has talked about it.
  const idle = await prisma.task.create({ data: {
    projectId: project.id, number: 4, title: 'Idle', typeId, columnId: column.id, state: 'TODO', rank: 'o', onBehalfOfUserId: admin!.id, applicationData: { chosen: work('a team proposal') },
  } })
  const taskComment = await prisma.taskComment.create({ data: { taskId: task.id, authorType: 'AGENT', agentId: agent.id, content: work('an agent wrote it by itself') } })
  const openComment = await prisma.taskComment.create({ data: { taskId: task.id, authorType: 'USER', userId: member!.id, content: PLAN, open: true } })
  await prisma.taskComment.createMany({ data: [
    { taskId: task.id, authorType: 'AGENT', agentId: agent.id, userId: member!.id, content: `${PLAN}: a reply`, open: true, parentId: openComment.id },
    { taskId: task.id, authorType: 'USER', userId: member!.id, content: work('saved from a conversation'), savedFromConversation: true },
    { taskId: task.id, authorType: 'USER', userId: member!.id, content: work('a closed reply'), parentId: openComment.id },
    // Open, under a topic that is not.
    { taskId: task.id, authorType: 'USER', userId: member!.id, content: work('a reply to a closed topic'), open: true, parentId: taskComment.id },
  ] })
  await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'RUN_FAILED', agentId: agent.id, runId: 'world-run', detail: { number: 1, startedBy: 'person', reason: work('why, in Activity') } } })
  await prisma.taskActivity.createMany({ data: [
    { taskId: task.id, kind: 'CREATED', userId: admin!.id, detail: {} },
    { taskId: task.id, kind: 'EDITED', userId: admin!.id, detail: { fields: ['title', 'modelChoice'] } },
    { taskId: task.id, kind: 'EDITED', userId: admin!.id, detail: { fields: ['modelChoice'] } },
    { taskId: task.id, kind: 'MOVED', userId: admin!.id, detail: { fromColumnId: null, toColumnId: column.id } },
    { taskId: task.id, kind: 'ASSIGNED', userId: admin!.id, detail: { fromAgentId: null, toAgentId: agent.id } },
    { taskId: task.id, kind: 'RUN_STARTED', userId: admin!.id, runId: 'world-run', detail: { number: 1, startedBy: 'person' } },
    { taskId: task.id, kind: 'RUN_STEERED', userId: admin!.id, detail: { runId: 'world-run', messageId: 'm', agentId: agent.id } },
    { taskId: task.id, kind: 'APPROVED', userId: admin!.id, runId: 'world-run', detail: {} },
    { taskId: task.id, kind: 'DENIED', userId: admin!.id, runId: 'world-run', detail: {} },
    { taskId: task.id, kind: 'COMMENTED', userId: member!.id, detail: { commentId: openComment.id, parentId: null } },
    { taskId: task.id, kind: 'COMMENTED', agentId: agent.id, detail: { commentId: taskComment.id, parentId: null } },
  ] })
  const board = await prisma.board.create({ data: { projectId: project.id, name: PLAN, view: 'STATE' } })

  const conversation = await prisma.conversation.create({ data: withOpener({
    home: 'PROJECT', projectId: project.id, openedById: admin!.id, agentId: agent.id,
  } as never) })
  const taskConversation = await prisma.conversation.create({ data: { home: 'TASK', projectId: project.id, taskId: task.id, openedById: admin!.id, agentId: agent.id } as never })
  const session = await createSession({ userId: admin!.id, agentId: agent.id, primaryOwnerType: 'project', primaryOwnerId: project.id, taskId: task.id })
  const artefact = await prisma.conversationArtefact.create({ data: {
    id: 'world-artefact', conversationId: conversation.id, title: SECRET, kind: 'markdown', entry: 'index.md', madeInPlace: `project:${project.id}`,
  } })
  await prisma.workspacePlacement.create({ data: { workspaceId, siteId: site.id } })
  const branch = await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: project.id, name: 'work', userId: admin!.id, taskId: task.id } as never })
  const livePreview = await prisma.livePreview.create({ data: {
    executionSiteId: site.id, projectId: project.id, workspaceId, ownerType: 'project', ownerId: project.id, branch: 'work', copyKind: 'BRANCH', copyId: branch.id, userId: admin!.id,
  } as never })
  const routine = await prisma.routine.create({ data: {
    projectId: project.id, title: SECRET, cron: '0 9 * * *', timezone: 'UTC', onBehalfOfUserId: admin!.id, agentId: agent.id, instructions: SECRET,
    nextDueAt: new Date(Date.now() + 600_000),
  } })
  const content = await prisma.packageContent.create({ data: { digest: 'world-digest', formatVersion: 1 } })
  await prisma.conversationArtefact.update({ where: { id: artefact.id }, data: { contentId: 'world-content' } })
  const placeArtefact = await prisma.placeArtefact.create({ data: {
    id: 'world-place-artefact', projectId: project.id, title: SECRET, kind: 'page', entry: 'index.html', contentId: 'world-place-content',
    files: [{ path: 'index.html', size: 1, sha256: 'x' }], writtenById: admin!.id, publishedAt: new Date(),
  } })
  const question = await prisma.question.create({ data: {
    id: 'world-question', projectId: project.id, taskId: task.id, forUserId: admin!.id, askedByUserId: admin!.id, viaConnection: 'World', title: SECRET, why: SECRET,
  } })
  const event = await prisma.projectEvent.create({ data: {
    id: 'world-event', projectId: project.id, kind: 'DECISION', title: SECRET, reason: SECRET, userId: admin!.id,
  } })
  const placeSkill = await prisma.placeSkill.create({ data: {
    placeType: 'project', placeId: project.id, path: 'skills/one', name: 'one', group: 'PLACE', versions: { create: { number: 1, digest: content.digest } },
  } as never })
  const proposal = await prisma.proposal.create({ data: { aim: 'PROJECT', placeId: project.id, name: 'two', description: SECRET, digest: content.digest, forUserId: admin!.id } as never })
  const loc = { ownerType: 'project' as const, ownerId: project.id }
  const fileComment = await prisma.comment.create({ data: {
    id: newCommentId(), fileKey: JSON.stringify({ loc, path: 'notes.md' }), file: { loc, path: 'notes.md' }, sourcePlace: `project:${project.id}`,
    part: sealPart({ kind: 'path', path: 'a', value: 'b' }), says: sealWords(SECRET), byId: member!.id,
  } as never })
  const reply = await prisma.commentReply.create({ data: { id: newCommentId(), commentId: fileComment.id, byUserId: member!.id, says: sealWords(SECRET) } as never })
  const { message } = await appendMessage({ conversationId: conversation.id, role: 'PERSON', kind: 'TEXT', authorId: admin!.id, body: { text: SECRET } } as never)
  await prisma.org.create({ data: { name: 'Fernhill' } })
  const computer = await prisma.computer.create({ data: { projectId: project.id, executionSiteId: site.id, state: 'RUNNING', askedForUserId: admin!.id, startedAt: new Date(), lastUsedAt: new Date(), machine: 'world-machine' } })
  const computerApp = await prisma.computerApp.create({ data: { id: newAppId(), computerId: computer.id, port: 3000, folder: 'work', branch: 'computer/work', sessionId: session.id } })
  const workflow = await prisma.workflow.create({ data: { placeType: 'project', placeId: project.id, name: 'deploy' } })
  const version = await prisma.workflowVersion.create({ data: { workflowId: workflow.id, number: 1, hash: 'h', definition: {}, executorImageDigest: 'd' } })
  const workflowRun = await prisma.workflowRun.create({ data: {
    workflowId: workflow.id, versionId: version.id, hash: 'h', placeType: 'project', placeId: project.id, siteId: site.id, onBehalfOfUserId: admin!.id,
  } })
  const secret = await prisma.placeSecret.create({ data: {
    placeType: 'project', placeId: project.id, name: 'TOKEN', kind: 'TEXT', ciphertext: Buffer.from('x'), description: SECRET, createdById: admin!.id,
  } })
  const variable = await prisma.placeVariable.create({ data: { placeType: 'project', placeId: project.id, name: 'REGION', value: SECRET, createdById: admin!.id } })
  await prisma.runResult.create({ data: { runId: 'world-run', siteId: site.siteId, sessionId: session.id, stated: true, taskId: task.id, number: 1, result: SECRET } })

  workspace = { id: workspaceId, name: 'code', ownerType: 'project', ownerId: project.id, siteId: site.siteId, allowedTools: null }
  site_.addSession(site.siteId, { id: session.id, agentId: agent.id, userId: admin!.id, taskId: task.id, sessionType: 'task', primaryOwnerType: 'project', primaryOwnerId: project.id, title: SECRET })
  site_.addRun(site.siteId, { id: 'world-run', agentId: agent.id, sessionId: session.id, taskId: task.id, inputText: SECRET, outputText: SECRET })
  site_.addTranscript(site.siteId, session.id, [{ role: 'ASSISTANT', content: SECRET, runId: 'world-run' }])
  site_.addToolCalls(site.siteId, 'world-run', [{ id: 'world-call', toolUseId: 'world-call', toolName: 'Read', input: { path: SECRET }, output: SECRET } as never])

  return {
    people: { admin: admin!, viewer: viewer!, planner: planner!, outsider: outsider! }, member: member!, space, agent, project, typeId, column, milestone, sprint, field,
    task, other, idle, taskComment, openComment, board, conversation, taskConversation, session, artefact, workspaceId, branch, livePreview, routine, placeSkill, proposal, fileComment, reply, message, workflow, version, workflowRun,
    secret, variable, placeArtefact, question, event, site, team, product, program, orgViewer, orgOutsider, computer, computerApp,
  }
}

export type ProjectWorld = Awaited<ReturnType<typeof projectWorld>>

/** One object naming everything in the world: each operation picks out the arguments it takes. */
export function argsFor(w: ProjectWorld): Record<string, unknown> {
  const place = { kind: 'project', projectId: w.project.id, id: w.project.id, type: 'project', ownerType: 'project', ownerId: w.project.id }
  return {
    projectId: w.project.id, projectIds: [w.project.id], key: w.project.key, projectKey: w.project.key,
    taskId: w.task.id, taskIds: [w.task.id], taskKey: 'WORLD-1', milestoneId: w.milestone.id, milestoneKey: 'WORLD-3', sprintId: w.sprint.id,
    boardId: w.board.id, typeId: w.typeId, typeIds: [w.typeId], columnId: w.column.id, fieldId: w.field.id, optionId: w.field.options[0]!.id, optionIds: [w.field.options[0]!.id],
    conversationId: w.conversation.id, sessionId: w.session.id, runId: 'world-run', agentId: w.agent.id, agentIds: [w.agent.id], artefactId: w.artefact.id,
    workspaceId: w.workspaceId, branchId: w.branch.id, branch: 'work', livePreviewId: w.livePreview.id, routineId: w.routine.id,
    workflowId: w.workflow.id, versionId: w.version.id, workflowRunId: w.workflowRun.id, commentId: w.fileComment.id, replyId: w.reply.id, messageId: w.message.id,
    placeType: 'project', placeId: w.project.id, place, ownerType: 'project', ownerId: w.project.id, owner: place, boundaryType: 'project', boundaryId: w.project.id,
    space: { kind: 'project', projectId: w.project.id }, spaceId: w.space.id, home: 'PROJECT', scope: place, target: place,
    userId: w.member.id, personId: w.member.id, userIds: [w.member.id],
    placeSkillId: w.placeSkill.id, proposalId: w.proposal.id, number: 1, hash: 'h', enabled: true, perHour: 5, keep: true, on: true, answer: 'add', reason: 'No',
    file: { loc: { ownerType: 'project', ownerId: w.project.id }, path: 'notes.md' }, files: [{ loc: { ownerType: 'project', ownerId: w.project.id }, path: 'notes.md' }],
    fragment: 'notes', accessLevel: 'PRIVATE', pattern: 'a', page: 'index.md', toolUseId: 'world-call', references: ['task:WORLD-1'],
    name: 'Renamed', title: 'Renamed', description: 'Changed', content: 'Hello', text: 'Hello', message: 'Hello', path: 'notes.md', date: '2026-12-31',
    filter: {}, kind: 'STATE', state: 'TODO', role: 'MEMBER', limit: 10, clientMessageId: 'world-message',
  }
}
