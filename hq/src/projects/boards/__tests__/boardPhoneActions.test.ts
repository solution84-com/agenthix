// @vitest-environment jsdom
/** A board's actions in the phone top bar's ⋯ (the Board design, D): New task first, then Start all agents…, then Talk. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/operations', () => ({ useAction: (a: unknown) => a, duplicateBoardView: 'd', deleteBoardView: 'x', updateBoardView: 'u' }))

import { boardPhoneActions, type useBoardActions } from '../useBoardActions'

const actions = { newTask: vi.fn(), openSave: vi.fn(), saveChanges: vi.fn(), saveChangesWhy: null, moreItems: [], whyNotPlan: undefined } as unknown as ReturnType<typeof useBoardActions>
const screen = { changed: false, view: null, choices: undefined, base: null } as never

describe('a board’s ⋯ on a phone', () => {
  it('has New task, then Start all agents…, then Talk about this board', () => {
    const rows = boardPhoneActions({ board: 'state', s: screen, actions, talk: () => {}, startAll: () => {}, reset: () => {} })
    expect(rows.map(r => r.label)).toEqual(['New task', 'Start all agents…', 'Talk about this board'])
  })

  it('leaves Start all agents… out for someone who may not work in the project, whose New task stays where they plan', () => {
    const rows = boardPhoneActions({ board: 'state', s: screen, actions, talk: null, startAll: null, reset: () => {} })
    expect(rows.map(r => [r.label, r.disabledWhy])).toEqual([['New task', undefined]])
    const viewer = boardPhoneActions({ board: 'state', s: screen, actions: { ...actions, whyNotPlan: 'Planners and members change it' }, talk: null, startAll: null, reset: () => {} })
    expect(viewer[0].disabledWhy).toBe('Planners and members change it')
  })

  it('ends with the board’s Pin row, given one, after its other actions (P20: a phone pins from the page’s ⋯)', () => {
    const pin = { label: 'Pin Task state', icon: 'pin' as const, onSelect: () => {} }
    const rows = boardPhoneActions({ board: 'state', s: screen, actions, talk: () => {}, startAll: () => {}, reset: () => {}, pin })
    expect(rows.map(r => r.label)).toEqual(['New task', 'Start all agents…', 'Talk about this board', 'Pin Task state'])
    expect(rows[rows.length - 1]).toBe(pin)
  })
})
