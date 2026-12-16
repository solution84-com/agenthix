/**
 * An organisation admin has no way of their own into a project's work (access.md A5; adr-0232). One who is only a Viewer
 * of a project calls every operation beside another who has no part in it: what differs is what a Viewer sees, or the
 * people of the project, which an organisation admin manages in one they see (adr-0062). AS1's own people are the
 * organisation's Members, so what asks for its admin first is only proven here.
 */
import { expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../../storage/workspaceStore')
  const { workspaceRow } = await import('./world')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => workspaceRow(id)) }
})
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../features/switches', async () => {
  const actual = await vi.importActual<object>('../../../features/switches')
  return { ...actual, isOrgFeatureOn: async () => true }
})

import { prisma } from '../../../test/db'
import { getProjectBilling } from '../../../billing/operations'
import { getSiteDetail } from '../../../sites/siteQueries'
import { OPEN_TO } from './calls'
import { callAs, isOpened } from './compare'
import type { Answer, Answers } from './differential'
import { everyOperation } from './everyOperation'
import { freshWorld, SECRET, WORK_VALUES, type ProjectWorld } from './world'

const PEOPLE = "Its people, which an organisation admin manages in a project they see, never raising their own role"
const SEES: Record<string, string> = {
  listPeopleForProject: PEOPLE, addProjectMember: PEOPLE, setProjectMemberRole: PEOPLE, removeProjectMember: PEOPLE,
  addTeamToProject: PEOPLE, setProjectTeamRole: PEOPLE, removeTeamFromProject: PEOPLE,
  getOrgPeople: 'How many projects each person is in: the two admins themselves are in one and in none',
  getOrgPerson: "A person's projects the reader sees, by name, with their role and how many tasks are for them",
  getAgentAssignments: "An agent's projects the reader sees, by name; its settings there only for who reads the work",
  getOrgAdminProjectFacts: 'A project they have no part in, so that they may take it over: its name, its admins and how many people',
  getProjectFacts: 'The same, of one project',
  getSiteDetail: "The site's projects the reader sees, by name; what runs there is the test below",
  getProjectBilling: 'Which billing profile pays for it, which they may set',
  createInvite: 'An invitation may name a project the one inviting sees',
  getProductUse: 'What uses a product, which they may delete: the projects they see that name it and the tasks they see; of the rest, only that something does',
}
/** Made with a name of its own each time, so no two answers are alike, and nothing of a project is in it. */
const MADE_ANEW: ReadonlySet<string> = new Set(['createAgent'])

/** The world as the two organisation admins meet it. */
const asAdmins = (w: ProjectWorld): ProjectWorld => ({ ...w, people: { ...w.people, viewer: w.orgViewer, outsider: w.orgOutsider } as never })

it("who is only its Viewer gets of its work what one with no part in it does @AS1 @SC-2385 @SC-2518", async () => {
  const problems: string[] = []
  const different = new Set<string>()
  let w = await freshWorld()
  for (const op of everyOperation()) {
    const answers = {} as Answers
    for (const who of ['outsider', 'viewer'] as const) {
      answers[who] = await callAs(op, asAdmins(w), who)
      if (op.kind === 'action' && 'answered' in answers[who]) w = await freshWorld()
    }
    const said = (a: Answer) => ('answered' in a ? a.answered : a.refused)
    for (const value of [SECRET, ...WORK_VALUES]) if (said(answers.viewer).replaceAll('"kind":"RUN_FAILED"', '"kind":""').includes(value)) problems.push(`${op.name} says ${value}`)
    if (isOpened(answers, 'viewer') && !(op.name in OPEN_TO) && !MADE_ANEW.has(op.name)) {
      different.add(op.name)
      if (!(op.name in SEES)) problems.push(`${op.name}: ${said(answers.viewer).slice(0, 200)}\n    and with no part in it ${said(answers.outsider).slice(0, 200)}`)
    }
  }
  for (const name of Object.keys(SEES)) if (!different.has(name)) problems.push(`${name}: it answers both alike; take it off the list`)
  expect(problems, `\n${problems.join('\n')}`).toEqual([])
}, 900_000)

it("a site's page names the project to who sees it, and what runs and is kept there only to who reads its work", async () => {
  const w = await freshWorld()
  const detail = (user: { id: string }) => getSiteDetail({ executionSiteId: w.site.id }, { user, entities: { UserSettings: prisma.userSettings } } as never)
  expect(await detail(w.orgViewer)).toMatchObject({ projects: [{ key: 'WORLD' }], runningTasks: [] })
  await prisma.projectMember.update({ where: { projectId_userId: { projectId: w.project.id, userId: w.orgViewer.id } }, data: { role: 'MEMBER' } })
  expect((await detail(w.orgViewer)).runningTasks).toEqual([{ key: 'WORLD-2', title: 'Another', agentName: 'Kernel' }])
})

it('and reads the billing profile of a project they see, as they may set it; another Viewer does not', async () => {
  const w = await freshWorld()
  expect(await getProjectBilling({ projectId: w.project.id }, { user: w.orgViewer } as never)).toMatchObject({ mayChange: true })
  for (const user of [w.orgOutsider, w.people.viewer]) await expect(getProjectBilling({ projectId: w.project.id }, { user } as never)).rejects.toMatchObject({ statusCode: 404 })
})
