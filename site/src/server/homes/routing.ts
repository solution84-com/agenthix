/**
 * Which process of the Site answers what hq asks (homes.ts): for every method, how its params say whose files or run it
 * is about. The tables name every method core declares, so a new one fails the typecheck until someone has said where it
 * belongs. What only reads or writes the database is answered by the Site's own process.
 *
 * Params are read here only to choose the process: whoever answers checks them. Those that don't read are answered
 * here, which refuses them; a database that can't be read is an error, never a guess.
 */
import { decodeJwt } from 'jose'
import { prisma } from '#db'
import {
  APP_SERVE_METHOD, ARTEFACT_SITE_METHODS, BRANCH_BRING_BACK_BUNDLE_METHOD, BRANCH_PACKAGE_USE_METHOD, BRANCH_READ_METHODS,
  BRANCH_WORK_METHODS, BUNDLE_METHODS, CLAUDE_LOGIN_METHODS, COMPUTER_METHODS, FILE_ABOUT_METHOD, FILE_CUT_PICTURE_METHOD, FILE_QUOTE_PART_METHOD,
  FILES_SERVE_METHOD, GIT_STATUS_METHOD, LIVE_PREVIEW_APP_METHODS, LIVE_PREVIEW_METHODS, LOCATION_FILE_METHODS, MAIN_WORK_METHODS,
  MEMBERSHIP_METHODS, PACKAGE_METHODS, RELAY_ASSIGN_METHOD, REPO_WORK_METHODS, RUN_STEER_METHOD, RUNTIME_METHODS, SITE_DATA_METHODS,
  SITE_DIAGNOSTICS_METHODS, SITE_HQ_ADDRESS_METHOD, SITE_LIVE_PREVIEWS_METHOD, SITE_RESTORE_METHODS, WORKFLOW_RUN_METHODS,
  type SiteContentMethodName, type SiteMethodName,
} from '@agenthix/core'
import type { Owner } from './homes'

type Params = Record<string, unknown>
/** `makes`: it may be the first to put anything of a project here, whose home is chosen then (placing.ts). */
export type Route =
  | 'here'
  /** The Site's own process, and that of every machine: it is about a person or an agent, wherever they worked. */
  | 'everywhere'
  /** Conversations, each ended where its project is. */
  | 'conversations'
  | { owner: (params: Params) => Owner | null | Promise<Owner | null>; makes?: true }

const record = (v: unknown): Params | null => (v !== null && typeof v === 'object' ? v as Params : null)
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const ownerIn = (v: unknown, type = 'ownerType', id = 'ownerId'): Owner | null => {
  const p = record(v)
  const [ownerType, ownerId] = [text(p?.[type]), text(p?.[id])]
  return ownerType && ownerId ? { ownerType, ownerId } : null
}
const under = (key: string) => (p: Params) => ownerIn(p[key])
const ofSession = (row: { primaryOwnerType: string | null; primaryOwnerId: string | null } | null | undefined) => ownerIn(row, 'primaryOwnerType', 'primaryOwnerId')
const OWNER = { primaryOwnerType: true, primaryOwnerId: true } as const

async function sessionOwner(id: unknown): Promise<Owner | null> {
  const key = text(id)
  return key ? ofSession(await prisma.agentSession.findUnique({ where: { id: key }, select: OWNER })) : null
}
async function runOwner(id: unknown): Promise<Owner | null> {
  const key = text(id)
  return key ? ofSession((await prisma.agentRun.findUnique({ where: { id: key }, select: { session: { select: OWNER } } }))?.session) : null
}
async function workspaceOwner(id: unknown): Promise<Owner | null> {
  const key = text(id)
  return key ? prisma.workspace.findUnique({ where: { id: key }, select: { ownerType: true, ownerId: true } }) : null
}
async function workflowOwner(id: unknown): Promise<Owner | null> {
  const key = text(id)
  return key ? prisma.executorRun.findUnique({ where: { id: key }, select: { ownerType: true, ownerId: true } }) : null
}

/** A file in one of the Site's spaces: a place's by its location, and any other by its owner. */
const fileOwner = (v: unknown): Owner | null => ownerIn(record(v)?.loc) ?? ownerIn(record(v)?.owner)
/** From the ticket as it reads: the process that serves the file checks it, as this one would. */
function ticketOwner(ticket: unknown): Owner | null {
  try {
    return fileOwner(decodeJwt(text(ticket) ?? ''))
  } catch {
    return null
  }
}

const loc = { owner: under('loc') }
const makesLoc = { ...loc, makes: true } as const
const knowledge = { owner: (p: Params) => ownerIn(p) }
const makesKnowledge = { ...knowledge, makes: true } as const
const workspace = { owner: under('workspace') }
const makesWorkspace = { ...workspace, makes: true } as const
const run = { owner: (p: Params) => runOwner(p.runId) }
const workflow = { owner: (p: Params) => workflowOwner(p.runId) }
const project = { owner: (p: Params) => ownerIn({ ownerType: 'project', ownerId: p.projectId }) }

export const ROUTES: Readonly<Record<SiteMethodName, Route>> = {
  'site.describe': 'here',
  [SITE_HQ_ADDRESS_METHOD]: 'here',
  [RELAY_ASSIGN_METHOD]: 'here',
  [FILE_ABOUT_METHOD]: { owner: fileOwner },
  [FILE_QUOTE_PART_METHOD]: { owner: p => fileOwner(p.file) },
  [FILE_CUT_PICTURE_METHOD]: { owner: p => fileOwner(p.file) },

  [SITE_DATA_METHODS.workspaceGet]: 'here',
  [SITE_DATA_METHODS.workspaceList]: 'here',
  [SITE_DATA_METHODS.workspaceListByOwner]: 'here',
  [SITE_DATA_METHODS.workspaceListByIds]: 'here',
  [SITE_DATA_METHODS.workspaceCreate]: 'here',
  [SITE_DATA_METHODS.workspaceSetAllowedTools]: 'here',
  // Its folder goes with it, which only the process of its machine can remove.
  [SITE_DATA_METHODS.workspaceDelete]: { owner: p => workspaceOwner(p.id) },
  [SITE_DATA_METHODS.repoGetForTarget]: 'here',
  [SITE_DATA_METHODS.repoFindByUrl]: 'here',
  [SITE_DATA_METHODS.repoList]: 'here',
  [SITE_DATA_METHODS.repoCreate]: 'here',
  [SITE_DATA_METHODS.repoDelete]: 'here',

  [RUNTIME_METHODS.sessionCreate]: 'here',
  [RUNTIME_METHODS.sessionGet]: 'here',
  [RUNTIME_METHODS.sessionRename]: 'here',
  [RUNTIME_METHODS.sessionArchive]: 'here',
  [RUNTIME_METHODS.sessionDelete]: { owner: p => sessionOwner(p.id) },
  [RUNTIME_METHODS.sessionDeleteMany]: 'conversations',
  [RUNTIME_METHODS.sessionClearRuns]: 'here',
  [RUNTIME_METHODS.runGet]: 'here',
  [RUNTIME_METHODS.runList]: 'here',
  [RUNTIME_METHODS.runListPage]: 'here',
  [RUNTIME_METHODS.runCount]: 'here',
  [RUNTIME_METHODS.runStats]: 'here',
  [RUNTIME_METHODS.runListActive]: 'here',
  [RUNTIME_METHODS.runUsage]: 'here',
  [RUNTIME_METHODS.transcriptList]: 'here',
  [RUNTIME_METHODS.toolCallList]: 'here',
  [RUNTIME_METHODS.runDispatch]: { owner: p => ofSession(record(p.session) as Parameters<typeof ofSession>[0]), makes: true },
  [RUNTIME_METHODS.runCancel]: run,
  [RUNTIME_METHODS.runApprove]: run,
  [RUNTIME_METHODS.runReject]: run,
  [RUN_STEER_METHOD]: run,
  [RUNTIME_METHODS.agentStop]: 'everywhere',
  // Only the first machine has such a folder, from before a run's files were its place's.
  [RUNTIME_METHODS.agentRemoveDirectory]: 'here',
  [RUNTIME_METHODS.agentPromptPreview]: 'here',

  [MEMBERSHIP_METHODS.memberLeftProject]: project,
  [MEMBERSHIP_METHODS.personLeftOrganisation]: 'everywhere',
  // Its files may be gone already, and with them where it was kept.
  [MEMBERSHIP_METHODS.projectDeleted]: 'everywhere',

  // Every process reads the one folder of packages, which the Site's own writes.
  [PACKAGE_METHODS.missing]: 'here',

  [LOCATION_FILE_METHODS.listFiles]: loc,
  [LOCATION_FILE_METHODS.findFiles]: loc,
  [LOCATION_FILE_METHODS.scanSkills]: loc,
  [LOCATION_FILE_METHODS.removeSkill]: loc,
  [LOCATION_FILE_METHODS.statFile]: loc,
  [LOCATION_FILE_METHODS.seedFiles]: makesLoc,
  [LOCATION_FILE_METHODS.ensureDir]: makesLoc,
  [LOCATION_FILE_METHODS.removeLocation]: loc,
  [LOCATION_FILE_METHODS.listArtefacts]: 'here',
  [LOCATION_FILE_METHODS.listKnowledge]: knowledge,
  [LOCATION_FILE_METHODS.searchKnowledge]: knowledge,
  [LOCATION_FILE_METHODS.writeKnowledge]: makesKnowledge,
  [LOCATION_FILE_METHODS.editKnowledge]: knowledge,
  [LOCATION_FILE_METHODS.deleteKnowledge]: knowledge,
  [LOCATION_FILE_METHODS.restoreKnowledge]: knowledge,
  [LOCATION_FILE_METHODS.knowledgeVersions]: knowledge,

  [REPO_WORK_METHODS.connect]: makesLoc,
  [REPO_WORK_METHODS.state]: loc,
  [GIT_STATUS_METHOD]: loc,

  [BRANCH_WORK_METHODS.create]: workspace,
  [BRANCH_WORK_METHODS.copy]: workspace,
  [BRANCH_WORK_METHODS.commit]: workspace,
  [BRANCH_WORK_METHODS.bringBack]: workspace,
  [BRANCH_WORK_METHODS.updateFromMain]: workspace,
  [BRANCH_WORK_METHODS.rename]: workspace,
  [BRANCH_WORK_METHODS.delete]: workspace,
  [BRANCH_WORK_METHODS.removeCopy]: workspace,
  [BRANCH_READ_METHODS.list]: workspace,
  [BRANCH_READ_METHODS.changes]: workspace,
  [BRANCH_READ_METHODS.commits]: workspace,
  [BRANCH_READ_METHODS.readFile]: workspace,
  [BRANCH_READ_METHODS.versions]: workspace,
  [BRANCH_READ_METHODS.listTree]: workspace,
  [BRANCH_READ_METHODS.versionChanges]: workspace,
  [MAIN_WORK_METHODS.init]: makesWorkspace,
  [MAIN_WORK_METHODS.merge]: workspace,
  [MAIN_WORK_METHODS.restore]: workspace,
  [MAIN_WORK_METHODS.pushMain]: workspace,
  [MAIN_WORK_METHODS.pullMain]: workspace,

  // Live previews run on Docker alone, where a Site is one machine.
  [LIVE_PREVIEW_METHODS.open]: 'here',
  [LIVE_PREVIEW_METHODS.resume]: 'here',
  [LIVE_PREVIEW_METHODS.stop]: 'here',
  [LIVE_PREVIEW_METHODS.list]: 'here',
  [LIVE_PREVIEW_METHODS.act]: 'here',
  [LIVE_PREVIEW_METHODS.refresh]: 'here',
  [LIVE_PREVIEW_METHODS.commit]: 'here',
  [LIVE_PREVIEW_APP_METHODS.start]: 'here',
  [LIVE_PREVIEW_APP_METHODS.stop]: 'here',
  [LIVE_PREVIEW_APP_METHODS.list]: 'here',
  [SITE_LIVE_PREVIEWS_METHOD]: 'here',
  [BUNDLE_METHODS.make]: 'here',
  [BUNDLE_METHODS.drop]: 'here',
  [BRANCH_BRING_BACK_BUNDLE_METHOD]: 'here',
  [BRANCH_PACKAGE_USE_METHOD]: workspace,

  [SITE_DIAGNOSTICS_METHODS.readLogs]: 'here',
  [SITE_DIAGNOSTICS_METHODS.healthNow]: 'here',
  [SITE_RESTORE_METHODS.report]: 'here',
  // One process places them all, or two would give one place twice.
  [COMPUTER_METHODS.start]: 'here',
  [COMPUTER_METHODS.list]: 'here',
  [COMPUTER_METHODS.room]: 'here',
  [COMPUTER_METHODS.save]: 'here',
  [COMPUTER_METHODS.end]: 'here',
  [COMPUTER_METHODS.openApp]: 'here',
  [CLAUDE_LOGIN_METHODS.start]: 'here',
  [CLAUDE_LOGIN_METHODS.finish]: 'here',
  [CLAUDE_LOGIN_METHODS.cancel]: 'here',

  [WORKFLOW_RUN_METHODS.run]: makesWorkspace,
  [WORKFLOW_RUN_METHODS.stop]: workflow,
  [WORKFLOW_RUN_METHODS.get]: workflow,
  [WORKFLOW_RUN_METHODS.readFiles]: workspace,
}

export const STREAM_ROUTES: Readonly<Record<SiteContentMethodName, Exclude<Route, 'everywhere' | 'conversations'>>> = {
  [PACKAGE_METHODS.put]: 'here',
  [LOCATION_FILE_METHODS.readFile]: loc,
  [LOCATION_FILE_METHODS.writeSkill]: makesLoc,
  [LOCATION_FILE_METHODS.shareFile]: makesLoc,
  [LOCATION_FILE_METHODS.uploadFile]: makesLoc,
  [LOCATION_FILE_METHODS.readKnowledge]: knowledge,
  [FILES_SERVE_METHOD]: { owner: p => ticketOwner(p.ticket) },
  [APP_SERVE_METHOD]: 'here',
  [BUNDLE_METHODS.read]: 'here',
  [BUNDLE_METHODS.write]: 'here',
  [ARTEFACT_SITE_METHODS.collect]: run,
  [ARTEFACT_SITE_METHODS.place]: {
    makes: true,
    owner: p => (record(p.into)?.kind === 'working' ? runOwner(record(p.into)?.runId) : ownerIn(p.into)),
  },
}
