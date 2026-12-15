// @vitest-environment jsdom
/** The task page's tabs (tasks.md T2): Comments, Runs as a timeline by stored number, Activity. */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })

import { TaskTabs, TaskRunsTimeline, TaskActivityList, activityLines } from '@agenthix/ui/tasks'

afterEach(cleanup)

const at = (m: number) => new Date(2026, 10, 6, 9, m).toISOString()

describe('the tabs @SC-515', () => {
  it('are Comments, Activity and Runs with their counts, Comments open first', () => {
    render(<TaskTabs session={null} comments={<p>the comments</p>} runs={<p>the runs</p>} activity={<p>the log</p>} commentCount={3} runCount={2} />)
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Comments3', 'Activity', 'Runs2'])
    expect(screen.getByText('the comments')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Runs/ }))
    expect(screen.getByText('the runs')).toBeTruthy()
  })

  it('have Files last, with its count, when the task has a folder @SC-2119', () => {
    render(<TaskTabs session={null} comments={<p>c</p>} runs={<p>r</p>} activity={<p>a</p>} files={<p>the files</p>} fileCount={1} />)
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Comments', 'Activity', 'Runs', 'Files1'])
    fireEvent.click(screen.getByRole('tab', { name: /Files/ }))
    expect(screen.getByText('the files')).toBeTruthy()
  })

  it("have no Runs for someone who doesn't see the work", () => {
    render(<TaskTabs session={null} comments={<p>c</p>} activity={<p>a</p>} noRuns />)
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Comments', 'Activity'])
  })

  it('open the tab the caller keeps, and tell it of a change', () => {
    const onTabChange = vi.fn()
    render(<TaskTabs session={null} comments={<p>c</p>} runs={<p>the runs</p>} activity={<p>a</p>} tab="runs" onTabChange={onTabChange} />)
    expect(screen.getByText('the runs')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Activity' }))
    expect(onTabChange).toHaveBeenCalledWith('activity')
  })
})

describe('the runs, one timeline @SC-516', () => {
  const run = (id: string, number: number | null, status: string, m: number, end: number | null, extra = {}) =>
    ({ id, number, status, createdAt: at(m), endedAt: end === null ? null : at(end), startedBy: 'started by you', ...extra })
  const runs = [
    run('r1', 4, 'COMPLETED', 1, 2, { result: 'Two footer links are broken.' }),
    run('r2', 5, 'FAILED', 3, 4, { error: 'the model provider was overloaded' }),
    run('r3', 6, 'RUNNING', 10, null),
  ]
  function draw(over: Partial<React.ComponentProps<typeof TaskRunsTimeline>> = {}) {
    const props = {
      agentName: 'Writer', sessionId: 's1', socket: null, entries: [], runs, refetch: vi.fn().mockResolvedValue({ entries: [] }),
      runningRunId: 'r3', now: new Date(2026, 10, 6, 9, 12), onStop: vi.fn(), ...over,
    }
    render(<TaskRunsTimeline {...props} />)
    return props
  }

  it('shows each run on one line by its stored number, newest first', () => {
    draw()
    const lines = screen.getAllByTestId('run-line').map(l => l.textContent ?? '')
    expect(lines.map(l => l.match(/Run \d+/)?.[0])).toEqual(['Run 6', 'Run 5', 'Run 4'])
    expect(lines[1]).toContain('Failed · the model provider was overloaded')
    expect(lines[2]).toContain('Two footer links are broken.')
  })

  it('has the live run open, with Stop, and nothing to type into it', () => {
    const props = draw()
    const live = screen.getAllByTestId('run-line')[0]
    expect(within(live).getByRole('button', { expanded: true })).toBeTruthy()
    expect(within(live).getByText(/Works on its own until it finishes/)).toBeTruthy()
    fireEvent.click(within(live).getByRole('button', { name: /Stop/ }))
    expect(props.onStop).toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('opens the run the address names', () => {
    draw({ openRunId: 'r1' })
    expect(within(screen.getAllByTestId('run-line')[2]).getByRole('button', { expanded: true })).toBeTruthy()
  })
})

describe('Share as a comment (T18) @SC-2457', () => {
  it('is on an opened run that stated a result, for who may comment, and hands over its words', () => {
    const onShareResult = vi.fn()
    const runs = [{ id: 'r1', number: 4, status: 'COMPLETED', createdAt: at(1), endedAt: at(2), result: 'Two footer links are broken.' }, { id: 'r2', number: 5, status: 'FAILED', createdAt: at(3), endedAt: at(4), error: 'overloaded' }]
    const props = { agentName: 'Writer', sessionId: 's1', socket: null, entries: [], runs, refetch: vi.fn().mockResolvedValue({ entries: [] }) }
    render(<TaskRunsTimeline {...props} onShareResult={onShareResult} />)
    expect(screen.queryByRole('button', { name: 'Share as a comment' })).toBeNull()
    for (const line of screen.getAllByTestId('run-line')) fireEvent.click(within(line).getByRole('button', { expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Share as a comment' }))
    expect(onShareResult).toHaveBeenCalledWith('Two footer links are broken.')
    cleanup()
    render(<TaskRunsTimeline {...props} openRunId="r1" />)
    expect(screen.queryByRole('button', { name: 'Share as a comment' })).toBeNull()
  })
})

describe('the activity @SC-515', () => {
  it('opens a run line in Runs and a comment line in Comments', () => {
    const onOpen = vi.fn()
    const rows = [
      { id: '1', kind: 'COMMENTED', by: 'person' as const, name: 'You', runId: null, detail: { commentId: 'c1', parentId: null }, createdAt: at(5) },
      { id: '2', kind: 'RUN_STARTED', by: 'person' as const, name: 'You', runId: 'r2', detail: { number: 2 }, createdAt: at(4) },
    ]
    render(<TaskActivityList lines={activityLines(rows)} onOpen={onOpen} now={new Date(2026, 10, 6, 10)} />)
    expect(screen.getAllByTestId('activity-line').map(l => l.textContent)).toEqual(['You commented · See in Comments09:05', 'Run 2 started by you · See in Runs09:04'])
    fireEvent.click(screen.getByRole('button', { name: 'See in Runs' }))
    expect(onOpen).toHaveBeenCalledWith({ tab: 'runs', runId: 'r2' })
  })
})
