// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { OperationActivityView } from '../../../shared/conversations/protocol'
import { contextLine, WorkBar } from '../WorkBar'

afterEach(cleanup)

const use = { tokens: 144_000, summarisesAt: null, window: 200_000, at: '2026-10-17T10:00:00.000Z' }
const row = (over: Partial<OperationActivityView> = {}): OperationActivityView => ({
  operationId: 'o1', kind: 'WORKER', title: 'Profile the image pipeline', state: 'RUNNING', word: 'working',
  boundaryName: 'Shop', lines: [], endedHelpers: 0, canStop: true, createdAt: '2026-10-17T10:00:00.000Z', ...over,
})
const actions = { canAct: true, busy: false, onStop: () => {} }
const open = (rows: OperationActivityView[], canAct = true) => {
  render(<MemoryRouter><WorkBar rows={rows} liveLines={{}} actions={{ ...actions, canAct }} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: /working/ }))
}

describe('a row of the work bar @SC-1009 @SC-2290', () => {
  it('shows how full the work\'s context is, and nothing when the figure is not known', () => {
    open([row({ contextUse: use })])
    expect(screen.getByTestId('work-bar-detail').textContent).toBe('Context 72% full')
    cleanup()
    open([row()])
    expect(screen.queryByTestId('work-bar-detail')).toBeNull()
    expect(contextLine(null)).toBeNull()
  })

  it('holds no request for the okay: with only one waiting, there is no bar', () => {
    render(<MemoryRouter><WorkBar rows={[row({ state: 'WAITING_FOR_APPROVAL', request: { what: 'Run "wc"', reason: 'To count words', askedBy: 'Kernel' } })]} liveLines={{}} actions={actions} /></MemoryRouter>)
    expect(screen.queryByTestId('work-bar')).toBeNull()
  })
})

describe('Stop and whom the work is for, since 1.9', () => {
  const named = (rows: OperationActivityView[]) => {
    render(<MemoryRouter><WorkBar rows={rows} liveLines={{}} actions={actions} myId="sam" nameOf={(id) => (id === 'mia' ? 'Mia' : 'A teammate')} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /working/ }))
  }

  it('offers Stop only on work the viewer may stop', () => {
    named([row({ operationId: 'mine', mayStop: true }), row({ operationId: 'hers', title: 'Her work', mayStop: false })])
    const rows = screen.getAllByTestId('work-bar-row')
    expect(rows.map(r => r.querySelector('button')?.textContent ?? null)).toEqual(['Stop', null])
  })

  it('falls back to whether they may speak when hq does not say', () => {
    named([row({ canStop: true })])
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('says whom someone else’s work is for, and nothing on the viewer’s own', () => {
    named([row({ operationId: 'a', forPersonId: 'mia' }), row({ operationId: 'b', title: 'Mine', forPersonId: 'sam' })])
    expect(screen.getAllByTestId('work-bar-for').map(e => e.textContent)).toEqual([' · for Mia'])
  })
})
