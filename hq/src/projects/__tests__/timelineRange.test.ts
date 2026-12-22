/** How far back work is asked for, and runs as slices (adr-0098). */
import { describe, it, expect } from 'vitest'
import { parseRunPageCursor, type RunRow } from '@agenthix/core'
import { chartView, withinReach } from '@agenthix/ui/timeline'
import { pageCursorAt, runSlices, startRange, workRange } from '../timelineRange'

const day = (s: string) => new Date(`${s}T00:00:00.000Z`)
const R = { from: day('2026-10-01'), to: day('2026-11-01') }

describe('workRange @SC-565', () => {
  it('is the last 400 days, today in it whatever the reader’s clock', () => {
    expect(workRange(new Date('2026-10-20T23:30:00Z'))).toEqual({ from: day('2025-09-17'), to: day('2026-10-22') })
  })
})

describe('startRange @SC-2476', () => {
  it('has every day a chart draws, on each scale and up to the widest screen', () => {
    const today = day('2026-10-20').getTime()
    const { known } = withinReach({ from: 0, to: day('2100-01-01').getTime() }, today)
    const { from, to } = startRange(new Date('2026-10-20T23:30:00Z'))
    for (const scale of ['week', 'month', 'quarter'] as const) {
      for (const px of [540, 1920, 7680]) {
        const view = chartView(scale, known, today, px)
        expect(view.from).toBeGreaterThan(from.getTime())
        expect(view.to).toBeLessThan(to.getTime())
      }
    }
  })
})

function run(over: Partial<RunRow>): RunRow {
  return {
    id: 'r', agentId: 'a', sessionId: 's', taskId: 't1', status: 'COMPLETED',
    inputText: '', outputText: null, model: 'm', error: null, usage: null,
    manifestStatus: null, pendingManifest: null, approvedManifest: null, manifestDecidedById: null, manifestDecidedAt: null, contextUse: null,
    auditSummary: null,
    metadata: null, startedAt: '2026-10-05T10:00:00.000Z', endedAt: '2026-10-05T11:00:00.000Z', createdAt: '2026-10-05T09:59:00.000Z',
    agentPackageDigest: null, orgPackageDigest: null, platformPackageDigest: null,
    ...over,
  }
}

describe('runSlices @SC-565', () => {
  const now = new Date('2026-10-20T12:00:00Z')
  it('keeps the runs of the given tasks inside the range, as start and end', () => {
    const slices = runSlices([run({ id: 'r1' }), run({ id: 'r2', taskId: 'other' }), run({ id: 'r3', taskId: null })], new Set(['t1']), R, now)
    expect(slices).toEqual([{ runId: 'r1', taskId: 't1', status: 'COMPLETED', start: '2026-10-05T10:00:00.000Z', end: '2026-10-05T11:00:00.000Z' }])
  })
  it('keeps a run still going open-ended, and one that crosses the range start', () => {
    const slices = runSlices([
      run({ id: 'going', status: 'RUNNING', startedAt: '2026-10-20T11:00:00.000Z', endedAt: null }),
      run({ id: 'across', startedAt: '2026-09-30T23:00:00.000Z', endedAt: '2026-10-01T01:00:00.000Z' }),
      run({ id: 'before', startedAt: '2026-09-20T10:00:00.000Z', endedAt: '2026-09-20T11:00:00.000Z' }),
    ], new Set(['t1']), R, now)
    expect(slices.map(s => [s.runId, s.end])).toEqual([['going', null], ['across', '2026-10-01T01:00:00.000Z']])
  })
})

describe('pageCursorAt @SC-565', () => {
  it('is a cursor the site reads back as the range end', () => {
    expect(parseRunPageCursor(pageCursorAt(R.to))?.at).toBe('2026-11-01T00:00:00.000Z')
  })
})
