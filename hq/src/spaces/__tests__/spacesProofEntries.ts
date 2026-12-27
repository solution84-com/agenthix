/**
 * Every query the spaces proof drives (spaces spec SR2, SR4): the lists, cards, counts and searches that name or count
 * projects, each asked as a person, with what it needs from the proof's world. An answer and a refusal are both kept,
 * so a refusal that changes when a hidden project appears is caught as well.
 *
 * `facts: true` marks the queries an org admin reads S9b's facts from; only those may change for an org admin when a
 * private project they are not in appears, and only by S9b's fields.
 *
 * `only: 'SR4'` marks a call that also carries what an org admin is shown of a private project they are not in beyond
 * S9b (spend, by project): that is decided apart, so the call is checked for a person's own projects alone, and only
 * in the part that names them (the spend itself stays in the totals).
 */
import { prisma } from '../../test/db'
import type { ProofWorld } from './spacesProofWorld'

import { getProjects, getAllTasks, getAllBoards, getActiveTaskCount } from '../../projects/queries'
import { getProjectCards } from '../../projects/projectCardQueries'
import { getOrgAdminProjectFacts } from '../../projects/orgAdminFacts'
import { getMyTasks } from '../../projects/myTasksQueries'
import { getMyTaskList } from '../../projects/taskList/taskListQuery'
import { getBoardViewsAcrossProjects } from '../../projects/boardViewOperations'
import { getWorkrooms } from '../../projects/workroom/workroomOperations'
import { getSpace, getSpaces, getProjectSpaces } from '../spaceViewQueries'
import { getSpacePeople } from '../spacePeople'
import { getMyRuns, getMyRunsGoingCount } from '../../runs/queries'
import { getRoutinesAcrossProjects } from '../../automation/routinesAcross'
import { getOrgAgents, getAgentProfile } from '../../agents/agentPlaceQueries'
import { getProducts, getPrograms, getProduct } from '../../products/queries'
import { getExecutionSites } from '../../sites/queries'
import { getPins } from '../../pins/queries'
import { getYourArtefacts } from '../../artefacts/yourArtefacts'
import { getNotifications } from '../../notifications/queries'
import { getPersonCard } from '../../settings/personCard'
import { getAgentDetail } from '../../agents/queries'
import { getAgentUsage } from '../../agents/agentUsageQueries'
import { getLibraryAssets } from '../../library/assetList/operations'
import { getNeedsAttention } from '../../notifications/needsAttention'
import { getDiagnosticsSummary, getRecentErrors } from '../../diagnostics/operations'
import { getHomeSignals } from '../../home/homeSignals'
import { getMyWork } from '../../home/myWork'
import { getConversationInbox } from '../../conversations/inbox/getConversationInbox'
import { getSkillProposalQueues } from '../../assets/pages/review/operations'
import { getOnboardingData } from '../../onboarding/queries'
import { getRunsPage, getRunHistory } from '../../runs/queries'
import { getMemoryChoices } from '../../memory/screen/queries'
import { getGitHubAccounts } from '../../github/accountOps'
import { getScheduledChangeNotices } from '../../sites/scheduled/memberNoticeQueries'
import { getTeams, getTeam } from '../../org/teams/teamQueries'
import { getAgentSkillSet } from '../../assets/pages/agent/operations'
import { listPeopleForProject } from '../../projects/memberQueries'
import { getAssetHolders } from '../../assets/lifecycle/operations'
import { getAssetPage } from '../../assets/pages/asset/pageOperations'
import { getBillingProfiles, getUsageReport } from '../../billing/operations'
import { getAgentAssignments } from '../../agents/agentAssignments'
import { PERSONAL_PROJECTS_KEY } from '../../billing/report'
import { monthOf } from '../../billing/months'

type User = { id: string }
export type Entry = {
  name: string
  /** An org admin may see S9b's facts of a project they are not in here. */
  facts?: true
  only?: 'SR4'
  call: (user: User, w: ProofWorld) => unknown
}

// Wasp hands an operation its context: the user, and each entity's Prisma delegate by name.
const entities = new Proxy({}, { get: (_t, name: string) => (prisma as unknown as Record<string, unknown>)[name.charAt(0).toLowerCase() + name.slice(1)] })
export const as = (user: User) => ({ user, entities }) as never

const thisMonth = async () => monthOf(new Date(), (await prisma.org.findFirst({ select: { timeZone: true } }))?.timeZone ?? 'UTC')

export const ENTRIES: Entry[] = [
  { name: 'getProjects (the project list, Find a project)', call: u => getProjects(undefined as never, as(u)) },
  { name: 'getProjectCards', call: u => getProjectCards(undefined as never, as(u)) },
  { name: 'getOrgAdminProjectFacts', facts: true, call: u => getOrgAdminProjectFacts(undefined as never, as(u)) },
  { name: 'getSpaces (All spaces)', call: u => getSpaces(undefined as never, as(u)) },
  { name: 'getSpace finance (Overview, Projects, landing page)', facts: true, call: u => getSpace({ key: 'finance' }, as(u)) },
  { name: 'getSpace own (Your space)', call: u => getSpace({ key: null }, as(u)) },
  { name: 'getProjectSpaces (breadcrumb, Find a project)', call: u => getProjectSpaces(undefined as never, as(u)) },
  { name: 'getSpacePeople finance', call: u => getSpacePeople({ key: 'finance' }, as(u)) },
  { name: 'getMyTasks (Your tasks)', call: u => getMyTasks(undefined as never, as(u)) },
  { name: 'getMyTaskList', call: u => getMyTaskList(undefined as never, as(u)) },
  { name: 'getAllTasks', call: u => getAllTasks({ includeArchived: true }, as(u)) },
  { name: 'getAllBoards', call: u => getAllBoards(undefined as never, as(u)) },
  { name: 'getActiveTaskCount', call: u => getActiveTaskCount(undefined as never, as(u)) },
  { name: 'getBoardViewsAcrossProjects', call: u => getBoardViewsAcrossProjects(undefined as never, as(u)) },
  { name: 'getWorkrooms', call: u => getWorkrooms(undefined, as(u)) },
  { name: 'getMyRuns', call: u => getMyRuns(undefined as never, as(u)) },
  { name: 'getMyRunsGoingCount', call: u => getMyRunsGoingCount(undefined as never, as(u)) },
  { name: 'getRoutinesAcrossProjects', call: u => getRoutinesAcrossProjects(undefined as never, as(u)) },
  { name: 'getOrgAgents', call: u => getOrgAgents({ filter: 'all' }, as(u)) },
  { name: 'getAgentProfile (shared agent)', call: (u, w) => getAgentProfile({ agentId: w.agent.id }, as(u)) },
  { name: 'getProducts', call: u => getProducts(undefined as never, as(u)) },
  { name: 'getProduct (shared product)', call: (u, w) => getProduct({ productId: w.product.id }, as(u)) },
  { name: 'getPrograms', call: u => getPrograms(undefined as never, as(u)) },
  { name: 'getExecutionSites', call: u => getExecutionSites(undefined as never, as(u)) },
  { name: 'getPins', call: u => getPins(undefined as never, as(u)) },
  { name: 'getYourArtefacts', call: u => getYourArtefacts(undefined, as(u)) },
  { name: 'getNotifications', call: u => getNotifications(undefined as never, as(u)) },
  { name: 'getPersonCard (the auditor)', call: (u, w) => getPersonCard({ userId: w.people.auditor.id }, as(u)) },
  { name: 'getAgentDetail (shared agent)', call: (u, w) => getAgentDetail({ id: w.agent.id }, as(u)) },
  { name: 'getAgentUsage (shared agent)', call: (u, w) => getAgentUsage({ agentId: w.agent.id }, as(u)) },
  { name: 'getLibraryAssets', call: u => getLibraryAssets(undefined, as(u)) },
  { name: 'getNeedsAttention', call: u => getNeedsAttention(undefined, as(u)) },
  { name: 'getDiagnosticsSummary', call: u => getDiagnosticsSummary(undefined as never, as(u)) },
  { name: 'getRecentErrors', call: u => getRecentErrors(undefined as never, as(u)) },
  { name: 'getHomeSignals', call: u => getHomeSignals({ until: new Date(Date.now() + 86_400_000).toISOString() }, as(u)) },
  { name: 'getMyWork', call: u => getMyWork(undefined, as(u)) },
  { name: 'getConversationInbox', call: u => getConversationInbox(undefined, as(u)) },
  { name: 'getSkillProposalQueues', call: u => getSkillProposalQueues(undefined, as(u)) },
  { name: 'getOnboardingData', call: u => getOnboardingData(undefined, as(u)) },
  { name: 'getRunsPage', call: u => getRunsPage(undefined, as(u)) },
  { name: 'getRunHistory', call: u => getRunHistory(undefined, as(u)) },
  { name: 'getMemoryChoices', call: u => getMemoryChoices(undefined as never, as(u)) },
  { name: 'getGitHubAccounts', call: u => getGitHubAccounts(undefined, as(u)) },
  { name: 'getScheduledChangeNotices', call: u => getScheduledChangeNotices(undefined as never, as(u)) },
  { name: 'getTeams', call: u => getTeams(undefined, as(u)) },
  { name: 'getTeam (shared team)', call: (u, w) => getTeam({ id: w.team.id }, as(u)) },
  { name: 'getAgentSkillSet (shared agent)', call: (u, w) => getAgentSkillSet({ agentId: w.agent.id }, as(u)) },
  { name: 'listPeopleForProject (Expense handbook)', call: (u, w) => listPeopleForProject({ projectId: w.projects.handbook.id }, as(u)) },
  { name: 'getAssetHolders (shared template)', call: (u, w) => getAssetHolders({ assetId: w.template.assetId }, as(u)) },
  { name: 'getAssetPage (shared template)', call: (u, w) => getAssetPage({ assetId: w.template.assetId }, as(u)) },
  // How many private projects an org admin is told the agent is in is decided apart (S9b): asked for SR4 alone.
  { name: 'getAgentAssignments (shared agent)', only: 'SR4', call: (u, w) => getAgentAssignments({ agentId: w.agent.id }, as(u)) },
  {
    name: 'getBillingProfiles (projects named and counted)', only: 'SR4',
    call: async u => (await getBillingProfiles(undefined as never, as(u))).profiles.map(p => ({ name: p.name, projectCount: p.projectCount, projects: p.projects })),
  },
  {
    name: 'getUsageReport by project (rows named)', only: 'SR4',
    call: async u => (await getUsageReport({ month: await thisMonth(), groupBy: 'project' }, as(u))).rows
      .filter(r => r.key !== PERSONAL_PROJECTS_KEY).map(r => ({ key: r.key, name: r.name })),
  },
]
