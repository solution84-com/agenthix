// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentReportState } from '@agenthix/core'
import { ConnectedAgentAvatar, agentReportWords } from '../connectedAgent'

const NOW = new Date(2027, 3, 5, 14, 5)
const said = (state: AgentReportState, minutesAgo: number, where: string | null = null) => ({ state, at: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(), where, link: null })
const agent = { userId: 'avery', name: 'Avery', via: 'Claude Code' }

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('what a connected agent last said @SC-2663', () => {
  it('is in the words of a run while it is true, and in when it was last heard from once it may not be', () => {
    expect(agentReportWords(said('RUNNING', 9, 'A laptop'), NOW)).toEqual({ state: 'RUNNING', words: 'A laptop' })
    expect(agentReportWords(said('RUNNING', 10), NOW)).toEqual({ state: null, words: 'Last heard from at 13:55' })
    expect(agentReportWords(said('NEEDS_YOU', 600), NOW)).toEqual({ state: 'NEEDS_YOU', words: '' })
    expect(agentReportWords(said('STOPPED', 5), NOW)).toEqual({ state: null, words: 'Stopped at 14:00' })
    expect(agentReportWords(said('STOPPED', 60 * 24), NOW).words).toBe('Stopped on 4 Apr, 14:05')
  })

  it('rings its avatar, and lets go of the ring by itself after ten minutes of silence', () => {
    render(<ConnectedAgentAvatar agent={{ ...agent, report: said('RUNNING', 4) }} />)
    expect(screen.getByRole('img', { name: 'Claude Code, for Avery · Running' })).toBeTruthy()
    expect(screen.getByTestId('run-ring')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(6 * 60_000) })
    expect(screen.getByRole('img', { name: 'Claude Code, for Avery · Last heard from at 14:01' })).toBeTruthy()
    expect(screen.queryByTestId('run-ring')).toBeNull()
  })

  it('has no ring when it said nothing', () => {
    render(<ConnectedAgentAvatar agent={agent} />)
    expect(screen.getByRole('img', { name: 'Claude Code, for Avery' })).toBeTruthy()
    expect(screen.queryByTestId('run-ring')).toBeNull()
  })
})
