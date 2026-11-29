/**
 * A steer in a `claude` process's turn (claude/claudeSteer.ts), with the SDK's input stream faked: one the turn reads
 * at a tool boundary ends the run with its one result; one the process answers as a turn of its own is read as more
 * of the same run, never as the next run's; a steer goes only into the run whose turn is going, and a stopped turn
 * with a steer in it does not keep its process.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: vi.fn() }))
vi.mock('#db', () => ({ prisma: { toolCallLog: { create: vi.fn().mockResolvedValue({}) } } }))
vi.mock('../skillStaging', () => ({ stageSkills: vi.fn(async () => ({ staged: [], refused: [] })) }))
vi.mock('../landlockCheck', () => ({ requireLandlock: vi.fn(async () => {}) }))
vi.mock('../DockerSpawner', () => ({
  spawnDockerClaude: vi.fn(() => ({ once: vi.fn((_event: string, onExit: () => void) => onExit()), stderr: null })),
}))
// The relay tokens processes are issued, as issued.
const issued = vi.hoisted(() => [] as string[])
vi.mock('../../../server/modelRelay/relayTokens', async importOriginal => {
  const real = await importOriginal<typeof import('../../../server/modelRelay/relayTokens')>()
  return { ...real, issueRelayToken: (...args: Parameters<typeof real.issueRelayToken>) => { const t = real.issueRelayToken(...args); issued.push(t); return t } }
})
vi.mock('../claude/claudeProcessProbe', () => ({
  claudeProcessMemoryMb: vi.fn().mockResolvedValue(300),
  killClaudeProcess: vi.fn().mockResolvedValue(0),
  harnessMemoryCeilingMb: vi.fn(() => 1024),
}))

import { query } from '@anthropic-ai/claude-agent-sdk'
import { ClaudeSDKRuntime } from '../ClaudeSDKRuntime'
import { claudeProcessMemoryMb } from '../claude/claudeProcessProbe'
import { claudeProcessFor } from '../claude/claudeProcesses'
import type { RunContext, RunEvent } from '../types'
import { fakeClaudeQueries, type FakeClaudeQuery } from './fakeClaudeQuery'
import { claudeTestContext } from './claudeTestContext'

let home: string
const runtime = new ClaudeSDKRuntime()

async function turn(overrides: Partial<RunContext> = {}): Promise<RunEvent[]> {
  const context = claudeTestContext({ claudeHome: { serverDir: home, visibleDir: home }, runStaging: { serverDir: path.join(home, 'run-staging'), visibleDir: path.join(home, 'run-staging') }, ...overrides })
  const events: RunEvent[] = []
  for await (const e of runtime.run(context)) events.push(e)
  return events
}

const statusOf = (events: RunEvent[]) => events.find(e => e.type === 'status')

function useFake(script?: Parameters<typeof fakeClaudeQueries>[0]) {
  const fake = fakeClaudeQueries(script)
  vi.mocked(query).mockImplementation(fake.start)
  return fake
}


const STEER = '11111111-2222-4333-8444-555555555555'
const steerInto = (runId: string, text = 'Skip the payment tests') => claudeProcessFor('session-1')!.steer(runId, text, STEER)
const textOf = (events: RunEvent[]) => events.flatMap(e => e.type === 'text_delta' ? [e.textDelta] : []).join('')
const usage = (n: number) => ({ input_tokens: n, output_tokens: n, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

describe('a steer in a claude process', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    process.env.SITE_AGENT_URL = 'http://site.test'
    vi.mocked(claudeProcessMemoryMb).mockResolvedValue(300)
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'claude-home-'))
  })
  afterEach(async () => {
    await runtime.endConversation({ sessionId: 'session-1', containerName: null })
    await fs.rm(home, { recursive: true, force: true })
  })

  it('answers a steer the process takes as a turn of its own within the same run, and the next run reads only its own result', async () => {
    const fake = useFake((n, text) => {
      if (n === 1) { expect(steerInto('run-1')).toBe(true); return [{ type: 'result', subtype: 'success', result: 'first', usage: usage(1) }] }
      if (text === 'Skip the payment tests') return [{ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'skipping them' } } }, { type: 'result', subtype: 'success', result: 'steered', usage: usage(2) }]
      return [{ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: `reply to ${text}` } } }, { type: 'result', subtype: 'success', usage: usage(4) }]
    })
    const first = await turn({ runId: 'run-1', prompt: 'Run the suite' })
    expect(statusOf(first)).toMatchObject({ status: 'completed', usage: { inputTokens: 3, outputTokens: 3, totalTokens: 6 } })
    expect(first.filter(e => e.type === 'status')).toHaveLength(1)
    expect(textOf(first)).toContain('skipping them')

    const next = await turn({ runId: 'run-2', prompt: 'Next' })
    expect(textOf(next)).toBe('reply to Next')
    expect(statusOf(next)).toMatchObject({ status: 'completed', usage: { inputTokens: 4 } })
    // Followed here: the process was kept.
    expect(fake.started).toHaveLength(1)
    expect(fake.started[0].turns).toEqual(['Run the suite', 'Skip the payment tests', 'Next'])
  })

  it('ends with the turn when it read the steer itself, and gives the next run a new process', async () => {
    let steered = false
    const fake = useFake((_n, _text, q) => {
      q.readsSteersInTurn = true
      if (!steered) { steered = true; expect(steerInto('run-1')).toBe(true) }
      return []
    })
    const first = await turn({ runId: 'run-1', prompt: 'Run the suite' })
    expect(statusOf(first)).toMatchObject({ status: 'completed' })
    expect(fake.started[0].steersRead).toEqual(['Skip the payment tests'])

    await turn({ runId: 'run-2', prompt: 'Next' })
    // A process that might still answer the steer late is never the next run's.
    expect(fake.started).toHaveLength(2)
  }, 10_000)

  it("goes only into the turn of the run it names, while that turn is going", async () => {
    useFake(n => {
      if (n === 1) expect(steerInto('run-other')).toBe(false)
      return []
    })
    await turn({ runId: 'run-1', prompt: 'Run the suite' })
    // Between turns no run is going in the process.
    expect(steerInto('run-1')).toBe(false)
    expect(claudeProcessFor('session-1')!.answeredRun('run-1')).toBe(true)
  })

  it('closes the process when a turn with a steer in it is stopped', async () => {
    const controller = new AbortController()
    const fake = useFake(n => {
      if (n === 1) { expect(steerInto('run-1')).toBe(true); setTimeout(() => controller.abort(), 10); return 'hang' }
      return []
    })
    await turn({ runId: 'run-1', prompt: 'Run the suite', abortSignal: controller.signal })
    expect(fake.started[0].ended).toBe(true)
    expect(claudeProcessFor('session-1')?.alive ?? false).toBe(false)
  })
})
