// @vitest-environment jsdom
/** The People views (every screen reviewed spec §3): the list, one person, Add, Remove, the preview, the profile card. */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react'

// ui resolves its own copy of lucide-react; its icons are mocked by that path.
const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/people')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, Loader2: icon, Plus: icon, Check: icon }
})
import {
  ProjectPersonView, RemovePersonView, ProjectOverviewView, PersonProfileCardView,
  type ProjectPersonRowData, type ProjectPersonDetailData, type PersonData, type ProjectPreviewData, type PersonCardData,
} from '@agenthix/ui/people'

afterEach(cleanup)

const NOW = new Date('2026-10-08T12:00:00Z')
const noop = () => {}
const avatar = (p: { name: string }) => <span>{p.name.slice(0, 2)}</span>
const person = (id: string, name: string, handle: string): PersonData => ({ userId: id, name, handle, avatarUrl: null, state: 'active' })
const AVERY = person('u0', 'Avery Chen', 'avery')
const DANA = person('u1', 'Dana Weber', 'dana')
const MIRA = person('u2', 'Mira Costa', 'mira')
const idle = { state: 'idle' as const, lead: null, needsYouCount: 0, runningCount: 0 }
const counts = { todo: 2, inProgress: 1, done: 9, needsYou: 1, running: 0, total: 12 }
const waiting = {
  kind: 'needsYou' as const, taskId: 't1', key: 'WEB-27', title: 'Fix the checkout redirect', projectId: 'p1',
  projectName: 'Web', reason: 'wants to run a command', since: null,
}

function row(p: PersonData, over: Partial<ProjectPersonRowData> = {}): ProjectPersonRowData {
  return { person: p, role: 'MEMBER', joinedAt: '2026-09-03T08:00:00Z', now: idle, items: [], tasks: counts, lastActiveAt: null, ...over }
}

describe('ProjectPersonView @SC-598', () => {
  const detail = (over: Partial<ProjectPersonDetailData> = {}): ProjectPersonDetailData => ({
    ...row(DANA, { now: { state: 'needsYou', lead: waiting, needsYouCount: 1, runningCount: 0 }, items: [waiting] }),
    canManage: true, isMe: false, timezone: 'Europe/Berlin', orgRole: 'MEMBER', orgJoinedAt: '2026-09-03T08:00:00Z', viewerIsOrgAdmin: true, ...over,
  })
  const view = (d: ProjectPersonDetailData, over: Partial<React.ComponentProps<typeof ProjectPersonView>> = {}) => render(
    <ProjectPersonView
      detail={d} now={NOW} lastAdmin={false} renderAvatar={avatar} onBack={noop} onOpenTasks={noop} onOpenWaiting={noop}
      onSetRole={noop} onManageInOrganisation={noop} onRemove={noop} onLeave={noop} {...over}
    />,
  )

  it('changes no role and removes no one who is here only through a team, and says where to change it @SC-674', () => {
    view(detail(), { teams: { names: ['Marketing'], direct: false, ownRole: null } })
    expect(screen.queryByRole('button', { name: /role in this project/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove from this project' })).toBeNull()
    expect(screen.getByText('Marketing — change it in the team')).toBeTruthy()
  })

  it('keeps the role select and Remove for someone also added in person, showing the role they hold themselves', () => {
    view(detail(), { teams: { names: ['Marketing'], direct: true, ownRole: 'VIEWER' } })
    expect(screen.getByRole('button', { name: "Dana Weber's role in this project: Viewer" })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove from this project' })).toBeTruthy()
    expect(screen.getByText('Marketing — the higher role applies')).toBeTruthy()
  })

  it('goes back to the view it was opened from', () => {
    view(detail(), { backLabel: 'Members' })
    expect(screen.getByRole('button', { name: /Members/ })).toBeTruthy()
  })

  it('shows what waits on the person, their tasks and their role, for a manager', () => {
    view(detail())
    expect(screen.getByText('Waiting on Dana Weber')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'WEB-27' })).toBeTruthy()
    expect(screen.getByText("Tasks on Dana Weber's behalf")).toBeTruthy()
    expect(screen.getByText('To do 2 · In progress 1 · Done 9')).toBeTruthy()
    expect(screen.getByRole('button', { name: "Dana Weber's role in this project: Member" })).toBeTruthy()
    expect(screen.getByText(/Member · since/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Manage in Organisation ›' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove from this project' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Leave this project' })).toBeNull()
  })

  it('offers Leave, not Remove, for yourself', () => {
    view(detail({ isMe: true }))
    expect(screen.getByRole('button', { name: 'Leave this project' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove from this project' })).toBeNull()
  })

  it('shows no controls to someone who may not manage, and no Manage link to those who are not org admins', () => {
    view(detail({ canManage: false, viewerIsOrgAdmin: false }))
    expect(screen.queryByRole('button', { name: /role in this project/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove from this project' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Manage in Organisation/ })).toBeNull()
  })

  it('withholds role, remove and leave from the only admin, and says why', () => {
    view(detail({ role: 'ADMIN', canManage: true }), { lastAdmin: true })
    expect(screen.queryByRole('button', { name: /role in this project/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove from this project' })).toBeNull()
    expect(screen.getByText(/only admin/)).toBeTruthy()
  })

  it('offers the four roles, each saying what it allows, and changes to the one chosen (adr-0231)', () => {
    const setRole = vi.fn()
    view(detail(), { onSetRole: setRole })
    const button = screen.getByRole('button', { name: "Dana Weber's role in this project: Member" })
    fireEvent.click(button)
    expect(screen.getAllByRole('menuitemradio').map(r => r.textContent)).toEqual([
      'ViewerSees tasks and comments on them', "PlannerAdds and changes tasks, but can't see the work", 'MemberPlans and does the work, with agents', 'AdminEverything, and manages people and settings',
    ])
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Planner/ }))
    expect(setRole).toHaveBeenCalledWith('PLANNER')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('greys every role above their own for yourself, and says how you would get one (adr-0232)', () => {
    const setRole = vi.fn()
    view(detail({ isMe: true, role: 'PLANNER' }), { onSetRole: setRole, ownRoleNote: 'Another of its admins gives you a higher role.' })
    fireEvent.click(screen.getByRole('button', { name: /role in this project: Planner/ }))
    expect(screen.getAllByRole('menuitemradio').map(r => (r as HTMLButtonElement).disabled)).toEqual([false, false, true, true])
    expect(screen.getByText('Another of its admins gives you a higher role.')).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^Admin/ }))
    expect(setRole).not.toHaveBeenCalled()
  })
})

describe('RemovePersonView @SC-598', () => {
  const view = (over: Partial<React.ComponentProps<typeof RemovePersonView>> = {}) => render(
    <RemovePersonView
      mode="remove" person={DANA} projectName="Web" openTaskCount={3} doneTaskCount={9} others={[AVERY, MIRA]}
      busy={false} onConfirm={noop} onCancel={noop} {...over}
    />,
  )

  it('keeps Remove disabled until the open tasks have a destination', () => {
    const confirm = vi.fn()
    view({ onConfirm: confirm })
    const remove = screen.getByRole('button', { name: 'Remove' }) as HTMLButtonElement
    expect(remove.disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Done on behalf of/ }))
    expect(remove.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Another person here'), { target: { value: 'u2' } })
    expect(remove.disabled).toBe(false)
    fireEvent.click(remove)
    expect(confirm).toHaveBeenCalledWith({ kind: 'person', userId: 'u2' })
  })

  it('lets the tasks wait', () => {
    const confirm = vi.fn()
    view({ onConfirm: confirm })
    fireEvent.click(screen.getByRole('radio', { name: /Leave them waiting/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(confirm).toHaveBeenCalledWith({ kind: 'wait' })
  })

  it('asks nothing when there are no open tasks, nor when leaving', () => {
    const { unmount } = view({ openTaskCount: 0 })
    expect((screen.getByRole('button', { name: 'Remove' }) as HTMLButtonElement).disabled).toBe(false)
    unmount()
    view({ mode: 'leave', person: AVERY })
    expect(screen.queryByRole('radio')).toBeNull()
    expect((screen.getByRole('button', { name: 'Leave' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('ProjectOverviewView @SC-592', () => {
  const preview = (over: Partial<ProjectPreviewData> = {}): ProjectPreviewData => ({
    project: {
      id: 'p1', key: 'WEB', name: 'Website Redesign', description: 'The new marketing site',
      lead: AVERY, defaultAgentId: null,
    },
    people: [AVERY, DANA],
    agents: [{ id: 'a1', name: 'Frontend dev', handle: 'fe', role: null, avatarUrl: null }],
    ...over,
  })
  const view = (p: ProjectPreviewData) => render(
    <ProjectOverviewView preview={p} renderPersonAvatar={avatar} renderAgentAvatar={avatar} body={null} />,
  )

  it('shows what the project is, who is in it and its agents', () => {
    view(preview())
    expect(screen.getByRole('heading', { name: 'Website Redesign' })).toBeTruthy()
    expect(screen.getByText('Avery Chen and Dana Weber')).toBeTruthy()
    expect(screen.getByText('Frontend dev')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /join/i })).toBeNull()
  })
})

describe('PersonProfileCardView @SC-600', () => {
  const card = (over: Partial<PersonCardData> = {}): PersonCardData => ({
    person: DANA, orgRole: 'MEMBER', timezone: 'Europe/Berlin', viewerTimezone: 'Europe/Berlin',
    sharedProjects: [{ id: 'p1', key: 'WEB', name: 'Website Redesign' }, { id: 'p2', key: 'PRD', name: 'Product' }],
    here: { projectId: 'p1', role: 'MEMBER', tasks: counts }, isMe: false, viewerIsOrgAdmin: true, ...over,
  })
  const view = (c: PersonCardData, over: Partial<React.ComponentProps<typeof PersonProfileCardView>> = {}) =>
    render(<PersonProfileCardView card={c} avatar={<span>DA</span>} at={NOW} onClose={noop} {...over} />)

  it('shows who they are, their time, the projects you share and their place here', () => {
    view(card(), { onShowTasks: noop, onManage: noop })
    const dialog = screen.getByRole('dialog', { name: 'Dana Weber, profile' })
    expect(within(dialog).getByText('@dana · Member of the organisation')).toBeTruthy()
    expect(within(dialog).getByText('14:00 · same time as you')).toBeTruthy()
    expect(within(dialog).getByText('Website Redesign · Product')).toBeTruthy()
    expect(within(dialog).getByText('Member · to do 2 · in progress 1 · done 9')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Show their tasks' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Manage ›' })).toBeTruthy()
  })

  it('shows Manage only when given it, and says a person who left has left', () => {
    view(card({ person: { ...DANA, state: 'left' }, here: null }))
    expect(screen.queryByRole('button', { name: 'Manage ›' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull()
    expect(screen.getByText('Left the organisation')).toBeTruthy()
  })

  it('closes on Escape and on the scrim', () => {
    const close = vi.fn()
    view(card(), { onClose: close })
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByTestId('profile-card-scrim'))
    expect(close).toHaveBeenCalledTimes(2)
  })
})
