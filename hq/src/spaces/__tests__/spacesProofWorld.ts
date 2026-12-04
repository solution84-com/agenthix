/**
 * The organisation the spaces proof tests (`spacesProof*.integration.test.ts`) ask their questions in, and the two
 * things they add to it: a private project nobody asking is in (SR2), and a person's own projects (SR4).
 *
 * Finance holds Finance operations (private, Mo its admin), Launch costing (open to the space), Expense handbook
 * (open to the organisation) and Supplier review (private; the auditor its admin, Dana a member). Sam is Finance's
 * space admin, Mo a space member, Dana a guest (in Supplier review only, Shop's space admin), Ari in nothing, Robin
 * an org admin outside Finance, and Olive another org admin, in none of them. The agent Ledger, the team, the product, the programme, the site and the billing
 * profile are shared with the visible projects, so a count over any of them would move when the hidden one is added.
 *
 * A task template, Closing, was taken by Expense handbook; what is added takes it too, so a count of the projects
 * made from it would move.
 *
 * Every name, key and title of what is added carries the sentinel `Zephyrquill` (or the key `ZQHD`/`ZQDP`/`ZQDT`),
 * so an answer that names it is found by text, not by an accident of a short key.
 */
import { prisma } from '../../test/db'
import {
  createAgent, createGeneralSpace, createProduct, createProgram, createProject, createTeamSpace, createTestTask,
  createUserWithRole, ensureExecutionSite, joinProjectAs, joinSpaceAs, taskTypeOf,
} from '../../test/factories'
import { storeContent } from '../../assets/content'
import { taskTemplateFiles } from '../../library/taskTemplates/templateContent'

export const SENTINEL = 'Zephyrquill'

export async function proofWorld() {
  const site = await ensureExecutionSite()
  const [sam, mo, dana, ari, robin, auditor, olive] = await Promise.all([
    createUserWithRole('MEMBER', { displayName: 'Sam' }), createUserWithRole('MEMBER', { displayName: 'Mo' }),
    createUserWithRole('MEMBER', { displayName: 'Dana' }), createUserWithRole('MEMBER', { displayName: 'Ari' }),
    createUserWithRole('ADMIN', { displayName: 'Robin' }), createUserWithRole('MEMBER', { displayName: 'Auditor' }),
    createUserWithRole('ADMIN', { displayName: 'Olive' }),
  ])
  await prisma.org.create({ data: { name: 'Fernhill', vision: '', mission: '' } })
  const general = await createGeneralSpace()
  const finance = await createTeamSpace({ name: 'Finance', key: 'finance', description: 'Payments and budgets' })
  const shop = await createTeamSpace({ name: 'Shop', key: 'shop' })
  await joinSpaceAs(finance.id, sam.id, 'ADMIN')
  await joinSpaceAs(finance.id, mo.id, 'MEMBER')
  await joinSpaceAs(shop.id, dana.id, 'ADMIN')
  const agent = await createAgent({ name: 'Ledger', handle: 'ledger' })
  const product = await createProduct({ name: 'Atlas', slug: 'atlas' })
  const program = await createProgram({ name: 'Year end', slug: 'year-end' })
  const billing = await prisma.billingProfile.create({ data: { name: 'Finance budget' } })
  const template = await closingTemplate()
  const team = await prisma.team.create({ data: { name: 'Closers', purpose: 'Closing the books' } })
  // One at a time: a team lists its people by when they joined, so two joining in one statement would tie.
  for (const person of [auditor, mo]) await prisma.teamPerson.create({ data: { teamId: team.id, userId: person.id } })

  const shared = { executionSiteId: site.id, productId: product.id, programId: program.id, billingProfileId: billing.id }
  const inFinance = (data: Record<string, unknown>) => createProject({ spaceId: finance.id, ...shared, ...data })
  const ops = await inFinance({ name: 'Finance operations', key: 'FOPS', accessLevel: 'PRIVATE' })
  const launch = await inFinance({ name: 'Launch costing', key: 'LAUN', accessLevel: 'SPACE' })
  const handbook = await inFinance({ name: 'Expense handbook', key: 'EXPH', accessLevel: 'OPEN' })
  const supplier = await inFinance({ name: 'Supplier review', key: 'SUPR', accessLevel: 'PRIVATE' })
  await joinProjectAs(ops.id, mo.id, 'ADMIN')
  for (const p of [launch, handbook, supplier]) await joinProjectAs(p.id, auditor.id, 'ADMIN')
  await joinProjectAs(supplier.id, dana.id, 'MEMBER')
  for (const p of [handbook, supplier]) await prisma.projectAgent.create({ data: { projectId: p.id, agentId: agent.id } })
  await prisma.projectTeam.create({ data: { projectId: handbook.id, teamId: team.id, role: 'MEMBER' } })
  await takeTemplate(handbook.id, template.versionId, 'Expense claim')
  for (const [i, p] of [ops, launch, handbook, supplier].entries()) {
    await createTestTask({ data: { title: `Visible task ${i}`, projectId: p.id, number: 1, typeId: await taskTypeOf(p.id), onBehalfOfUserId: auditor.id, assignedAgentId: agent.id } })
  }
  return {
    site, people: { sam, mo, dana, ari, robin, auditor, olive }, spaces: { general, finance, shop },
    agent, product, program, billing, team, template, projects: { ops, launch, handbook, supplier },
  }
}
export type ProofWorld = Awaited<ReturnType<typeof proofWorld>>

async function closingTemplate() {
  const column = (name: string, state: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'DONE') => ({ name, state, colour: 'neutral' as const, defaultForState: true })
  const columns = [column('Later', 'BACKLOG'), column('To do', 'TODO'), column('Doing', 'IN_PROGRESS'), column('Done', 'DONE')]
  const content = { types: [{ name: 'Close step', icon: 'task', columns }], fields: [] }
  const files = taskTemplateFiles({ publisher: 'fernhill', name: 'closing', version: '1.0.0', description: 'Closing the books.', content })
  const asset = await prisma.asset.create({ data: { kind: 'TASK_TEMPLATE', publisher: 'fernhill', name: 'closing' } })
  const version = await prisma.assetVersion.create({ data: { assetId: asset.id, version: '1.0.0', digest: await storeContent(files, prisma), source: 'MADE_HERE' } })
  await prisma.asset.update({ where: { id: asset.id }, data: { currentVersionId: version.id } })
  return { assetId: asset.id, versionId: version.id }
}

const takeTemplate = (projectId: string, versionId: string, name: string) =>
  prisma.taskType.create({ data: { projectId, name, kind: 'CUSTOM', madeFromVersionId: versionId } })

/**
 * A project's work, everything that hangs off it and that a list or count elsewhere reads: tasks (one open and
 * assigned to the shared agent, one done), a task run's session, a routine, a conversation homed in it, a
 * notification, a usage entry billed to the shared profile, a memory item saved there, a task type made from the
 * shared template, and the shared agent, team and site.
 */
async function workIn(w: ProofWorld, projectId: string, personId: string, label: string) {
  const typeId = await taskTypeOf(projectId)
  const open = await createTestTask({ data: { title: `${SENTINEL} ${label} open task`, projectId, number: 1, typeId, onBehalfOfUserId: personId, assignedAgentId: w.agent.id, runState: 'RUN_ACTIVE', lastWorkedAt: new Date() } })
  await createTestTask({ data: { title: `${SENTINEL} ${label} done task`, projectId, number: 2, typeId, onBehalfOfUserId: personId, state: 'DONE', doneAt: new Date() } })
  await prisma.agentSession.create({ data: { userId: personId, agentId: w.agent.id, sessionType: 'task', taskId: open.id, title: `${SENTINEL} ${label} run`, status: 'ACTIVE', primaryOwnerType: 'project', primaryOwnerId: projectId, totalInputTokens: 900, totalOutputTokens: 900 } })
  await prisma.routine.create({ data: { projectId, title: `${SENTINEL} ${label} routine`, agentId: w.agent.id, instructions: `${SENTINEL} instructions`, cron: '0 9 * * 1', timezone: 'UTC', onBehalfOfUserId: personId, enabled: true } })
  await prisma.conversation.create({ data: { home: 'PROJECT', projectId, openedById: personId, agentId: w.agent.id, title: `${SENTINEL} ${label} conversation`, members: { create: { personId, role: 'ADMIN', addedById: personId } } } })
  await prisma.usageEntry.create({ data: { at: new Date(), kind: 'CALL', callId: `${SENTINEL}-${label}`, purpose: 'worker', providerId: 'p', providerName: 'P', model: 'm', inputTokens: 5, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, audioMs: 0, characters: 0, amountMicros: 7000n, currency: 'USD', basis: 'ACTUAL', billingProfileId: w.billing.id, projectId, agentId: w.agent.id, userId: personId } })
  await prisma.projectAgent.create({ data: { projectId, agentId: w.agent.id } })
  await takeTemplate(projectId, w.template.versionId, `${SENTINEL} ${label} step`)
  await prisma.pin.create({ data: { userId: personId, kind: 'PROJECT', itemId: projectId, position: 0 } })
  await prisma.notification.create({ data: { userId: personId, type: 'project_moved', title: `${SENTINEL} ${label} notice`, body: `${SENTINEL} body`, status: 'unread', actionUrl: `/projects/${projectId}` } })
  await prisma.memoryItem.create({ data: { scopeKey: `person:${personId}/agent:*/place:project:${projectId}`, userId: personId, placeType: 'project', placeId: projectId, key: `zq-${label}`, title: `${SENTINEL} ${label} memory`, body: `${SENTINEL} remembered`, kind: 'FACT', savedInPlaceType: 'project', savedInPlaceId: projectId } })
}

/**
 * 2027 audit's stand-in: private, in Finance, on every shared thing, with work. Only the auditor and Olive, an org
 * admin, are in it: they are who must see it appear, the second for what only org admins read.
 */
export async function addHiddenProject(w: ProofWorld) {
  const hidden = await createProject({
    name: `${SENTINEL} audit`, key: 'ZQHD', description: `${SENTINEL} description`, accessLevel: 'PRIVATE', spaceId: w.spaces.finance.id,
    executionSiteId: w.site.id, productId: w.product.id, programId: w.program.id, billingProfileId: w.billing.id,
  })
  await joinProjectAs(hidden.id, w.people.auditor.id, 'ADMIN')
  await joinProjectAs(hidden.id, w.people.olive.id, 'MEMBER')
  await workIn(w, hidden.id, w.people.auditor.id, 'hidden')
  await prisma.projectTeam.create({ data: { projectId: hidden.id, teamId: w.team.id, role: 'MEMBER' } })
  return hidden
}

/** Dana's own projects (SR4): her Personal and a personal project stored as open, each with work. */
export async function addDanasProjects(w: ProofWorld) {
  const dana = w.people.dana.id
  const personal = await createProject({ name: `${SENTINEL} personal`, key: 'ZQDP', personalOwnerId: dana, personalSpace: true, executionSiteId: w.site.id, billingProfileId: w.billing.id })
  const talk = await createProject({ name: `${SENTINEL} talk`, key: 'ZQDT', personalOwnerId: dana, accessLevel: 'OPEN', executionSiteId: w.site.id, productId: w.product.id, programId: w.program.id, billingProfileId: w.billing.id })
  for (const p of [personal, talk]) {
    await joinProjectAs(p.id, dana, 'ADMIN')
    await workIn(w, p.id, dana, p.key)
  }
  return [personal, talk]
}
