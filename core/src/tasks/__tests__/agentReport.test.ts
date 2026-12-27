import { describe, expect, it } from 'vitest'
import { isReportQuiet, REPORT_QUIET_MS } from '../agentReport.js'

const at = '2027-04-05T09:00:00.000Z'
const after = (ms: number) => new Date(Date.parse(at) + ms)

describe('what a connected agent last said @SC-2663', () => {
  it('is quiet once a running one has said nothing for ten minutes, and never when it waits for its person or stopped', () => {
    expect([REPORT_QUIET_MS - 1, REPORT_QUIET_MS].map(ms => isReportQuiet({ state: 'RUNNING', at }, after(ms)))).toEqual([false, true])
    for (const state of ['NEEDS_YOU', 'STOPPED'] as const) expect(isReportQuiet({ state, at }, after(REPORT_QUIET_MS * 100))).toBe(false)
  })
})
