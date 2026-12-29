import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('#db', () => ({ prisma: { toolCallLog: { create: h.create } } }))

import { COMPUTER_WORK_TOOL_NAMES } from '@agenthix/core'
import { refusePlatformCall } from '../mcpCallGate'
import { RUN_STOPPED_TEXT } from '../../../agents/runtime/toolGate'
import { resetGateRunsForTests, stopGateRun } from '../../../agents/runtime/toolGateRuns'
import { resetPassesForTests } from '../../../agents/runtime/gatePasses'
import { mergeWithAlwaysInjected } from '../../../agents/runtime/toolPermissions'
import type { RunContext } from '../../../agents/runtime/types'

/** An agent with Bash on Ask, that may run git, must ask for npm and may never run "terraform destroy". */
const turn = (over: Partial<RunContext> = {}) => ({
  runId: 'run-1', sessionId: 's1', taskId: null, cwd: '/w', bypassed: false, riskRules: null,
  allowedTools: mergeWithAlwaysInjected([{ name: 'bash', state: 'ask' }]),
  allowedBashPatterns: [{ pattern: 'git', state: 'always' }, { pattern: 'npm', state: 'ask' }, { pattern: 'terraform destroy', state: 'never' }],
  approvedManifest: { tools: [], bashPatterns: [], approvedAt: 't' },
  deferredManifest: { tools: [], bashPatterns: [] },
  ...over,
}) as RunContext
const run = (ctx: RunContext | null, command: string) => refusePlatformCall(ctx, 'run-1', 'computer_run', { command })
const rows = () => h.create.mock.calls.map(c => c[0].data)

/** Every harness's calls of these tools come this way: the Site serves them, and nothing reaches the Computer before this. */
describe("the gate on a Computer's tools @SC-2642", () => {
  beforeEach(() => { h.create.mockReset(); h.create.mockResolvedValue({}); resetGateRunsForTests(); resetPassesForTests() })

  it('serves each, and keeps a row of it', async () => {
    for (const name of COMPUTER_WORK_TOOL_NAMES) expect(await refusePlatformCall(turn(), 'run-1', name, { command: 'make', path: 'a' })).toBeNull()
    expect(rows().map(r => [r.toolName, r.blocked])).toEqual(COMPUTER_WORK_TOOL_NAMES.map(name => [name, false]))
  })

  it('runs a command that would be asked about beside the files, since joining the Computer was the permission', async () => {
    const ctx = turn()
    expect([await run(ctx, 'npm ci'), await run(ctx, 'sudo apt-get install -y jq')]).toEqual([null, null])
    expect(ctx.deferredManifest!.bashPatterns).toEqual([])
  })

  it('refuses a command the agent may never run, on its own or within a longer one', async () => {
    for (const command of ['terraform destroy', 'cd infra && terraform destroy -auto-approve']) {
      h.create.mockClear()
      expect(await run(turn(), command)).toMatch(/not permitted for this agent, on a Computer either/)
      expect(rows()).toEqual([expect.objectContaining({ toolName: 'computer_run', blocked: true, blockReason: 'bash-pattern-never' })])
    }
  })

  it('refuses every call once the run is stopped', async () => {
    stopGateRun('run-1')
    for (const name of COMPUTER_WORK_TOOL_NAMES) expect(await refusePlatformCall(null, 'run-1', name, {})).toBe(RUN_STOPPED_TEXT)
  })

  it('refuses one a workspace holds back', async () => {
    const ctx = turn({ allowedTools: [{ name: 'computer_run', state: 'never' }] })
    expect(await run(ctx, 'make')).toBe('computer_run is not available for this agent.')
  })
})
