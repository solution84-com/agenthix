// @vitest-environment jsdom
/** A task's page (T0, T9, T10): Now by state, the delete dialog, a task that is gone, the ⋯ menu. */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/tasks')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return {
    ...(await importOriginal<object>()), MoreHorizontal: icon, Check: icon, ChevronDown: icon,
    ClipboardList: icon, Diamond: icon, Bug: icon, Lightbulb: icon, LifeBuoy: icon,
  }
})

import { TaskNow, type TaskNowProps } from '../TaskNow'
import { TaskDeleteDialog, TaskGone } from '../TaskDeleteDialog'
import { taskPageMenu, ALREADY_FIRST } from '../taskPageMenu'
import { taskPageWords, nowKind, latestRun, type PageRun, type PageTask } from '../taskPageState'

afterEach(() => cleanup())

const NOW = new Date(2026, 10, 6, 9, 15)
const run = (over: Partial<PageRun> = {}): PageRun => ({
  id: 'r2', number: 2, status: 'COMPLETED', agent: { name: 'Writer' },
  startedAt: new Date(2026, 10, 6, 9, 11).toISOString(), endedAt: new Date(2026, 10, 6, 9, 14).toISOString(),
  createdAt: new Date(2026, 10, 6, 9, 11).toISOString(), ...over,
})

function now(task: Partial<PageTask>, o: { runs?: PageRun[]; result?: string | null; over?: Partial<TaskNowProps> } = {}) {
  const t: PageTask = { runState: 'RUN_NONE', runStateReason: null, state: 'TODO', ...task }
  const words = taskPageWords(t, { hasPendingApproval: false, readOnly: false, runs: o.runs, now: NOW })
  const props: TaskNowProps = {
    kind: nowKind(words, t, latestRun(o.runs)), words, latest: latestRun(o.runs), result: o.result ?? null, agentName: 'Writer', now: NOW,
    approval: <div>the request card</div>, onDismiss: vi.fn(), onSeeRun: vi.fn(), renderMarkdown: s => <p>{s}</p>,
    ...o.over,
  }
  render(<TaskNow {...props} />)
  return props
}

describe('Now, one block by state', () => {
  it('holds the request card while an okay waits', () => {
    now({ runState: 'RUN_BLOCKED', runStateReason: 'Awaiting tool approval' })
    expect(screen.getByText('the request card')).toBeTruthy()
  })

  it('shows the live run and points down to it', () => {
    const p = now({ runState: 'RUN_ACTIVE' }, { runs: [run({ status: 'RUNNING', endedAt: null })] })
    expect(screen.getByText('Run 2 · running · 4 min')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'See Run 2 in Runs' }))
    expect(p.onSeeRun).toHaveBeenCalled()
  })

  it('shows a failure with Dismiss beside it, and leaves Run again to the header', () => {
    const p = now({ runState: 'RUN_FAILED', runStateReason: 'The model provider was still overloaded after 3 tries' }, { runs: [run({ number: 3, status: 'FAILED' })] })
    expect(screen.getByText('Run 3 failed · The model provider was still overloaded after 3 tries')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Run again' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(p.onDismiss).toHaveBeenCalled()
  })

  it('says a denied request in plain words, never the record\'s', () => {
    now({ runState: 'RUN_BLOCKED', runStateReason: 'manifest rejected — awaiting human review' }, { runs: [run({ status: 'FAILED' })] })
    expect(screen.getByText('Run 2 failed · Request denied — run again to retry')).toBeTruthy()
    expect(screen.queryByText(/manifest/)).toBeNull()
  })

  it('shows the latest result, labelled with who, which run and when', () => {
    now({}, { runs: [run()], result: 'All footer links on the blog pages work.' })
    expect(screen.getByText('All footer links on the blog pages work.')).toBeTruthy()
    expect(screen.getByText('Writer · Run 2 · finished 09:14')).toBeTruthy()
  })

  it('says so when the latest run stated no result, never an older one', () => {
    now({}, { runs: [run()], result: null })
    expect(screen.getByText('It finished without saying what came of it.')).toBeTruthy()
  })

  it('has no block on a task never run that waits for nothing', () => {
    now({})
    expect(screen.queryByRole('region', { name: 'Now' })).toBeNull()
    expect(screen.queryByText(/not started/i)).toBeNull()
  })

  it('says when a task never run is set to start by itself', () => {
    now({}, { over: { scheduledAt: new Date(2026, 10, 7, 8, 30) } })
    expect(screen.getByText('Writer runs it at 7 Nov, 08:30.')).toBeTruthy()
  })

  it('says that a start time does nothing while a connected agent has the task, or none', () => {
    const at = { scheduledAt: new Date(2026, 10, 7, 8, 30), agentName: null }
    now({}, { over: { ...at, connectedName: 'Claude Code, for Priya' } })
    expect(screen.getByText('It is set to start at 7 Nov, 08:30, but Claude Code, for Priya, has it, so nothing here will run it. Choose one of the project’s agents, or clear the start time.')).toBeTruthy()
    cleanup()
    now({}, { over: at })
    expect(screen.getByText('It is set to start at 7 Nov, 08:30, but it has no agent, so nothing will run. Choose one first.')).toBeTruthy()
  })

  it('says why a waiting task has not started', () => {
    now({ runState: 'RUN_QUEUED' }, { over: { waitText: '2nd in line for Writer' } })
    expect(screen.getByText('Waiting')).toBeTruthy()
    expect(screen.getByText('2nd in line for Writer')).toBeTruthy()
  })
})

describe('Delete… and a task that is gone', () => {
  it('names the task and what goes with it, offers archiving instead, then deletes', () => {
    const on = { onCancel: vi.fn(), onArchive: vi.fn(), onDelete: vi.fn() }
    render(<TaskDeleteDialog open taskKey="WEB-7" title="Find out why two pages load slowly" comments={1} runs={1} conversation {...on} />)
    const dialog = within(screen.getByRole('dialog', { name: 'Delete WEB-7?' }))
    expect(dialog.getByText('“Find out why two pages load slowly” goes, with:')).toBeTruthy()
    expect(dialog.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'its 1 comment and its files', 'its 1 run and what the run recorded', 'its conversation',
    ])
    expect(dialog.getByText(/This can’t be undone\. To keep it out of the way instead,/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'archive it' }))
    expect(on.onArchive).toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Delete task' }))
    expect(on.onDelete).toHaveBeenCalled()
  })

  it('says a deleted or missing task does not exist any more, with the way back', () => {
    const onBack = vi.fn()
    render(<TaskGone onBack={onBack} />)
    expect(screen.getByRole('heading', { name: 'This task doesn’t exist any more' })).toBeTruthy()
    expect(screen.getByText('It was deleted, or the address is wrong.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Tasks' }))
    expect(onBack).toHaveBeenCalled()
  })
})

describe('⋯ on a task page', () => {
  const on = { moveToTop: vi.fn(), moveToBottom: vi.fn(), copyLink: vi.fn(), archive: vi.fn(), unarchive: vi.fn(), runAgain: vi.fn(), askDelete: vi.fn() }
  const base = { canChange: true, archived: false, runAgain: false, first: false, last: false }

  it('holds Move to top and Move to bottom, Copy link and Archive, then Delete…, last and set apart; no type change', () => {
    const items = taskPageMenu(base, on)
    expect(items.map(i => i.label)).toEqual(['Move to top', 'Move to bottom', 'Copy link', 'Archive', 'Delete…'])
    expect(items[2]).toMatchObject({ separatorBefore: true })
    expect(items[4]).toMatchObject({ danger: true, separatorBefore: true })
    expect(items.some(i => /epic/i.test(i.label))).toBe(false)
  })

  it('greys Move to top on the first task, with why', () => {
    expect(taskPageMenu({ ...base, first: true }, on)[0].disabledReason).toBe(ALREADY_FIRST)
  })

  it('offers Unarchive on an archived task, and Run again on a done one', () => {
    expect(taskPageMenu({ ...base, archived: true, runAgain: true }, on).map(i => i.label))
      .toEqual(['Run again', 'Move to top', 'Move to bottom', 'Copy link', 'Unarchive', 'Delete…'])
  })

  it('gives someone who may only read Copy link alone', () => {
    expect(taskPageMenu({ ...base, canChange: false }, on).map(i => i.label)).toEqual(['Copy link'])
  })
})
