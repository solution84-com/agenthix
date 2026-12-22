// @vitest-environment jsdom
/**
 * A read the view makes again on a workspace event, that fails with its old answer still on screen: the content stays
 * and a meta line says it (a silent site at once), in place of saying nothing. Without an answer held, the failure
 * stays the nudge in place of the content.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { BranchLineView, WorkspaceBranchesView } from '../../branches/views'
import { featuresAnswer } from '../../test/featuresAnswer'

type State = { data?: unknown; error?: Error | null; dataUpdatedAt?: number }
const states = vi.hoisted(() => ({ value: {} as Record<string, State> }))
vi.mock('../components/PhonePersonRows', () => ({ PhonePersonRows: () => null }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (name: string, args: unknown, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, dataUpdatedAt: 0, refetch: vi.fn() }
    const path = (args as { path?: string } | undefined)?.path
    const s = (path ? states.value[`${name}:${path}`] : undefined) ?? states.value[name] ?? {}
    return { data: s.data, error: s.error ?? null, dataUpdatedAt: s.dataUpdatedAt ?? Date.now(), refetch: vi.fn() }
  },
  useAction: () => vi.fn(),
  getBranchChanges: 'getBranchChanges', getMainVersionAt: 'getMainVersionAt', getMainVersionChanges: 'getMainVersionChanges', getBranchCommits: 'getBranchCommits', getMainVersions: 'getMainVersions',
  getGitTree: 'getGitTree', getGitFile: 'getGitFile', getTaskConversation: 'getTaskConversation', getAgents: 'getAgents',
  mergeBranch: 'mergeBranch', bringBranchUpToDate: 'bringBranchUpToDate', getWorkspaceRefusal: 'getWorkspaceRefusal', restoreVersion: 'restoreVersion', turnGitOn: 'turnGitOn',
  markConversationRead: vi.fn(), listLocationFiles: 'listLocationFiles',
  getPlaceWorkflows: 'getPlaceWorkflows', startWorkflowRun: 'startWorkflowRun', startTaskConversation: 'startTaskConversation',
  getLivePreviewPlaces: 'getLivePreviewPlaces', getLivePreview: 'getLivePreview', markLivePreviewInUse: 'markLivePreviewInUse',
  startLivePreview: 'startLivePreview', stopLivePreview: 'stopLivePreview', resumeLivePreview: 'resumeLivePreview',
  reloadLivePreview: 'reloadLivePreview', setLivePreviewAuto: 'setLivePreviewAuto', openLiveApp: 'openLiveApp',
  answerLivePreviewQuestion: 'answerLivePreviewQuestion', runLivePreviewWorkflow: 'runLivePreviewWorkflow', getFeatures: 'getFeatures',
}))
vi.mock('../components/LivePreviewStrip', () => ({ LivePreviewStrip: () => null }))
vi.mock('../../conversations/components/ConversationThread', () => ({ ConversationThread: () => <div>thread</div> }))
vi.mock('../../storage/pages/OpenedFile', () => ({ OpenedFile: () => <div>opened</div> }))
vi.mock('../../storage/pages/FolderTree', () => ({ FolderTree: () => <div>workspace folder</div> }))

import { FilesPanel } from '../components/FilesPanel'
import { DeployList } from '../components/DeployList'
import { LivePreviewMiddle } from '../components/LivePreviewMiddle'
import { useLivePreview } from '../hooks/useLivePreview'
import { DiffMiddle } from '../components/DiffMiddle'
import { VersionList, useMainVersions } from '../components/VersionMenu'
import { WorkspaceViewBody } from '../components/WorkspaceViewBody'

const silent = Object.assign(new Error('Execution Site "Laptop" is unreachable'), { statusCode: 503 })
const ref = { kind: 'branch' as const, branchId: 'b1' }
const tree = { exists: true, overflow: false, entries: [{ name: 'README.md', path: 'README.md', kind: 'file', bytes: 10 }] }
const file = { exists: true, binary: false, tooLarge: false, bytes: 6, text: 'one\ntwo\n' }
const change = { path: 'README.md', status: 'modified' as const, from: null, additions: 1, deletions: 0 }

beforeEach(() => { states.value = { getFeatures: { data: featuresAnswer() } } })
afterEach(cleanup)

describe('the file tree on a failed re-read @SC-1930', () => {
  const panel = () => render(<FilesPanel workspaceId="w1" gitRef={ref} changes={[]} onlyChanged={false} selected={null} onOpenFile={vi.fn()} />)

  it('says a silent site in a meta line over the tree it still shows', () => {
    states.value.getGitTree = { data: tree, error: silent }
    panel()
    expect(screen.getByText('README.md')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Laptop')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('says nothing while the re-read has not failed', () => {
    states.value.getGitTree = { data: tree }
    panel()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('still says it in place of the tree when none is held', () => {
    states.value.getGitTree = { error: silent }
    panel()
    expect(screen.queryByText('README.md')).toBeNull()
    expect(screen.getByText('The files could not be read')).toBeTruthy()
  })

  it('a folder in it that cannot be read says so under its own name, and the rest of the tree stays @SC-1929', () => {
    states.value.getGitTree = { data: { ...tree, entries: [...tree.entries, { name: 'src', path: 'src', kind: 'dir' }] } }
    states.value['getGitTree:src'] = { error: new TypeError('Failed to fetch') }
    panel()
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'src' }))
    expect(screen.getByRole('status').textContent).toBe('src could not be read. Try again')
    expect(screen.getByText('README.md')).toBeTruthy()
  })
})

describe('the opened change on a failed re-read', () => {
  it('keeps its lines and says a silent site over them', () => {
    states.value.getGitFile = { data: file, error: silent }
    render(<DiffMiddle workspaceId="w1" gitRef={ref} change={change} where="on this branch" layout="wide" onBack={vi.fn()} />)
    expect(screen.getByTestId('diff-read-nudge').textContent).toContain('Laptop')
    expect(screen.getByText('two')).toBeTruthy()
  })
})

describe('the versions on a failed re-read', () => {
  function Versions() {
    const list = useMainVersions('w1', 'h1')
    return <VersionList list={list} chosen={null} count={1} onChoose={vi.fn()} />
  }
  const held = { hasMore: false, versions: [{ number: 1, commit: 'c1', subject: 'First', author: { name: 'Rae' }, at: new Date().toISOString() }] }

  it('keeps the versions and says a silent site above them', () => {
    states.value.getMainVersions = { data: held, error: silent }
    render(<Versions />)
    expect(screen.getByText('First')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Laptop')
  })
})

describe('the branch changes on a failed re-read', () => {
  const login: BranchLineView = {
    id: 'b1', name: 'login-page', ahead: 3, behind: 0, lastCommitAt: null, livePreview: null, agentName: 'Kernel',
    whose: { kind: 'conversation', conversationId: 'c1', title: 'Login page', personId: 'u1', personName: 'Rae' }, working: null,
  }
  const view: WorkspaceBranchesView = { git: true, canAct: true, main: { name: 'main', head: 'h1', versionCount: 1 }, branches: [login] }

  it('says a silent site over the middle, which stays as it was', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    states.value.getBranchChanges = { data: { base: 'h0', head: 'h2', overflow: false, baseVersion: 0, files: [change] }, error: silent }
    states.value.getGitTree = { data: tree }
    states.value.getGitFile = { data: file }
    states.value.getMainVersions = { data: { hasMore: false, versions: [] } }
    render(
      <MemoryRouter initialEntries={['/workspaces/w1/view?branch=login-page&file=README.md']}>
        <WorkspaceViewBody workspace={{ id: 'w1', name: 'site', ownerType: 'project', ownerId: 'p1' }} view={view} userId="u1"
          back={{ href: '/projects/WEB', label: 'Web' }} workspaces={[{ id: 'w1', name: 'site' }]} place={{ kind: 'project', key: 'SHOP' }} refetchBranches={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('changes-read-nudge').textContent).toContain('Laptop')
  })
})

describe('Deploy… and the live preview on a failed re-read @SC-1930', () => {
  const away = new TypeError('Failed to fetch')
  const old = () => Date.now() - 300_000

  it.each([
    ['with none to run', [], 'deploy-none'],
    ['with one to run', [{ id: 'w1', name: 'deploy', enabled: true, approved: { definition: { parameters: [] } } }], 'deploy-list'],
  ])('Deploy… keeps its list and says how old it is, %s', (_, workflows, box) => {
    states.value.getPlaceWorkflows = { data: { workflows, mayRun: true }, error: away, dataUpdatedAt: old() }
    render(<DeployList place={{ type: 'project', id: 'p1' } as never} workspaceId="w1" />)
    expect(screen.getByTestId(box).textContent).toContain('Not up to date')
  })

  function Preview() {
    const model = useLivePreview('w1', 'b1', { enabled: true, shown: false })
    return <LivePreviewMiddle workspaceId="w1" branchId="b1" branchName="main" model={model} canAct layout="wide" />
  }
  const places = { current: null, mayStart: true, blocked: null, needsGit: false, picked: null, others: [], full: null, lastStopped: null }

  it('the live preview keeps where one may start and says how old it is', () => {
    states.value.getLivePreviewPlaces = { data: places, error: away, dataUpdatedAt: old() }
    render(<MemoryRouter><Preview /></MemoryRouter>)
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
  })

  it('a live preview whose own read fails says how old what it shows is', () => {
    const running = { livePreviewId: 'lp1', branchId: 'b1', state: 'starting', site: { executionSiteId: 's1', label: 'Laptop' }, startedBy: { id: 'u1', name: 'Dana' }, apps: [], startable: [], workflows: { start: false, reload: false }, secrets: null, services: [], questions: [], autoReload: false }
    states.value.getLivePreviewPlaces = { data: { ...places, current: running } }
    states.value.getLivePreview = { data: running, error: away, dataUpdatedAt: old() }
    render(<MemoryRouter><Preview /></MemoryRouter>)
    expect(screen.getByTestId('live-preview').textContent).toContain('Not up to date')
  })
})
