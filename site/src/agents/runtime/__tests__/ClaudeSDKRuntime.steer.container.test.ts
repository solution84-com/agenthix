/**
 * A steer (core's `run.steer`, claude/claudeSteer.ts) into a real `claude` process in the agent image, with a
 * stand-in for the Anthropic API — never a real model. Set up as ClaudeSDKRuntime.container.test.ts is.
 *
 * Run with `npm run test:container` from site/ (vitest.container.config.ts).
 * It needs Docker and the agent image (AGENT_TEST_IMAGE,
 * `imgtest/agent:dev` by default), and is skipped when either is missing.
 *
 * One container (AGENT_CLAUDE_TEST_CONTAINER), capped at 2 GB and 2 CPUs, on
 * an agent network of its own, named as the site names it, removed at the end
 * with its network. The site's real key-ticket route and model relay are
 * served here, on this machine, which the container reaches through
 * host.docker.internal; the relay's source check is the real one. The
 * network's addresses are outside the agents' range (10.213.0.0/16): a host
 * service installed on this machine shuts the machine to that range, as its
 * agent protections do, where a deployed site shares its agents' network. The
 * stand-in Anthropic API runs here too, reached only through the relay, which
 * adds the key: the process only ever holds a relay token. Everything else the
 * container would send outside goes to a proxy that does not exist.
 */
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import express from 'express'

vi.mock('#db', () => ({ prisma: { toolCallLog: { create: vi.fn().mockResolvedValue({}) } } }))
// Anthropic's upstream is the stand-in's address on this machine; every other rule is the relay's own.
const upstream = vi.hoisted(() => ({ anthropic: '' }))
vi.mock('../../../server/modelRelay/relayProviders', async importOriginal => {
  const real = await importOriginal<typeof import('../../../server/modelRelay/relayProviders')>()
  return { ...real, upstreamBase: (c: Parameters<typeof real.upstreamBase>[0]) => (c.provider === 'anthropic' ? upstream.anthropic : real.upstreamBase(c)) }
})

import { ClaudeSDKRuntime } from '../ClaudeSDKRuntime'
import { claudeProcessFor } from '../claude/claudeProcesses'
import { CLAUDE_KEY_PATH } from '../../../server/runtime/claudeKeyTickets'
import { claudeKeyHandler } from '../../../server/runtime/claudeKeyApi'
import { modelRelayHandler } from '../../../server/modelRelay/modelRelayApi'
import { agentNetworkName } from '../containerNetwork'
import { PLATFORM_AUTHORIZATION, PLATFORM_TOKEN_ENV } from '../agentImage'
import type { RunContext, RunEvent } from '../types'
import { claudeTestContext } from './claudeTestContext'

const run = promisify(execFile)
const IMAGE = process.env.AGENT_TEST_IMAGE ?? 'imgtest/agent:dev'
const enabled = spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }).status === 0
const CONTAINER = process.env.AGENT_CLAUDE_TEST_CONTAINER ?? 'lane7s-steer-claude-test'
const NETWORK = agentNetworkName(CONTAINER)
const CWD = '/projects/p1/files'
const KEY = 'sk-standin-lane7s'
// The platform token as a run gives it: in the harness's environment, named by its connection, which nothing serves here.
const PLATFORM_TOKEN = 'platform-token-standin-lane7s'

let dir: string
let siteServer: http.Server
let standin: ChildProcess | undefined
const runtime = new ClaudeSDKRuntime()
const sessionId = randomUUID()

const docker = async (...args: string[]) => (await run('docker', args, { timeout: 60_000 })).stdout
const inContainer = (script: string) => docker('exec', '-u', 'appuser', CONTAINER, 'sh', '-c', script)

function context(overrides: Partial<RunContext> = {}): RunContext {
  return claudeTestContext({
    runId: randomUUID(),
    sessionId,
    cwd: CWD,
    model: 'claude-sonnet-4-5',
    bypassed: true,
    isNewSession: false,
    containerName: CONTAINER,
    credential: { kind: 'apiKey', provider: 'anthropic', apiKey: KEY },
    claudeHome: { serverDir: path.join(dir, 'home', '.claude'), visibleDir: '/home/appuser/.claude' },
    runStaging: { serverDir: path.join(dir, 'run-staging'), visibleDir: '/run/staging' },
    // Not what a real run's git helper carries: the way this test gives the
    // process the stand-in's address and keeps anything else from leaving.
    gitCredEnv: {
      HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost,host.docker.internal',
      DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      [PLATFORM_TOKEN_ENV]: PLATFORM_TOKEN,
    },
    mcpServers: { platform: { type: 'http', url: 'http://127.0.0.1:9/mcp', headers: { Authorization: PLATFORM_AUTHORIZATION } } },
    ...overrides,
  })
}

async function turn(prompt: string, overrides: Partial<RunContext> = {}): Promise<RunEvent[]> {
  const events: RunEvent[] = []
  for await (const e of runtime.run(context({ prompt, ...overrides }))) events.push(e)
  return events
}

const status = (events: RunEvent[]) => events.find(e => e.type === 'status')
const claudeCount = async () => Number((await inContainer(`pgrep -x claude | wc -l`)).trim())
const standinLog = async () => (await fs.readFile(path.join(dir, 'anthropic.jsonl'), 'utf8').catch(() => ''))
  .trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as { model: string; xApiKey: string | null; plan: string })

describe.skipIf(!enabled)('a real claude process per conversation, in the agent image', () => {
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lane7s-steer-'))
    await fs.mkdir(path.join(dir, 'home', '.claude'), { recursive: true })
    await fs.writeFile(path.join(dir, 'home', '.claude.json'), '{}')
    await fs.mkdir(path.join(dir, 'project', 'files'), { recursive: true })
    // The stand-in Anthropic API, on this machine, outside everything the container sees: its log holds the key it was sent.
    standin = spawn('node', [fileURLToPath(new URL('./fixtures/standinAnthropic.mjs', import.meta.url))], {
      env: { ...process.env, PORT: '0', LOG: path.join(dir, 'anthropic.jsonl'), BODY_LOG: path.join(dir, 'bodies.jsonl') }, stdio: ['ignore', 'pipe', 'ignore'],
    })
    upstream.anthropic = `http://127.0.0.1:${await new Promise<string>((resolve, reject) => {
      standin!.stdout!.once('data', (d: Buffer) => resolve(d.toString().trim()))
      standin!.once('exit', () => reject(new Error('the stand-in Anthropic API exited')))
    })}`

    // The site's key-ticket route and model relay, mounted as main.ts mounts them.
    const app = express()
    app.post(CLAUDE_KEY_PATH, (req, res) => { claudeKeyHandler(req as never, res as never) })
    app.all('/api/v1/model-relay/:provider{/*rest}', (req, res) => { void modelRelayHandler(req as never, res as never) })
    siteServer = http.createServer(app)
    await new Promise<void>(resolve => siteServer.listen(0, '0.0.0.0', resolve))
    process.env.SITE_AGENT_URL = `http://host.docker.internal:${(siteServer.address() as { port: number }).port}`

    await docker('rm', '-f', CONTAINER).catch(() => '')
    await docker('network', 'rm', NETWORK).catch(() => '')
    await docker('network', 'create', '--driver', 'bridge', '--subnet', '10.214.251.0/29', NETWORK)
    await fs.mkdir(path.join(dir, 'run-staging', 'skills'), { recursive: true })
    await fs.mkdir(path.join(dir, 'run-staging', 'pinned-memory'), { recursive: true })
    await docker('run', '-d', '--init', '--memory', '2g', '--cpus', '2', '--pids-limit', '4096', '--name', CONTAINER,
      '--network', NETWORK, '--add-host', 'host.docker.internal:host-gateway',
      '-v', `${path.join(dir, 'home')}:/home/appuser`, '-v', `${path.join(dir, 'project')}:/projects/p1`,
      '-v', `${path.join(dir, 'run-staging')}:/run/staging:ro`,
      IMAGE, 'tail', '-f', '/dev/null')
  }, 120_000)

  afterAll(async () => {
    await runtime.endConversation({ sessionId, containerName: CONTAINER }).catch(() => {})
    await docker('rm', '-f', CONTAINER).catch(() => '')
    await docker('network', 'rm', NETWORK).catch(() => '')
    siteServer?.closeAllConnections()
    await new Promise<void>(resolve => siteServer ? siteServer.close(() => resolve()) : resolve())
    standin?.kill()
    await fs.rm(dir, { recursive: true, force: true })
  }, 60_000)

  const bodies = async () => (await fs.readFile(path.join(dir, 'bodies.jsonl'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean)
    .map(l => JSON.parse(l) as { id: number; body: { messages: Array<{ role: string; content: unknown }> } })
  const textOf = (events: RunEvent[]) => events.flatMap(e => e.type === 'text_delta' ? [e.textDelta] : []).join('')

  /** Starts a run's turn, waits until the stand-in has been asked for `plan`, then steers it. */
  async function steered(prompt: string, plan: string, steer: string): Promise<{ events: RunEvent[]; pushed: boolean }> {
    const before = (await standinLog()).filter(r => r.plan === plan).length
    const ctx = context({ prompt })
    const events: RunEvent[] = []
    const going = (async () => { for await (const e of runtime.run(ctx)) events.push(e) })()
    const deadline = Date.now() + 30_000
    while ((await standinLog()).filter(r => r.plan === plan).length === before) {
      if (Date.now() > deadline) throw new Error(`the turn never asked for ${plan}`)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
    const pushed = claudeProcessFor(sessionId)?.steer(ctx.runId, steer, randomUUID()) ?? false
    await going
    return { events, pushed }
  }

  it('reads a steer sent while a tool call runs at the next tool boundary, in the same run', async () => {
    await turn('TURN 0 hello', { isNewSession: true })
    const { events, pushed } = await steered('TURN S1 DO:BASH sleep 6; echo slept', 'Bash', 'Please also mention PERSIMMON.')

    expect(pushed).toBe(true)
    expect(events.filter(e => e.type === 'status')).toEqual([expect.objectContaining({ status: 'completed' })])
    // The model request after the tool call carries the steer, inside the call's result, as Claude Code adds it.
    const after = (await bodies()).find(b => JSON.stringify(b.body.messages.at(-1)).includes('PERSIMMON'))
    expect(after).toBeDefined()
    const last = after!.body.messages.at(-1)!
    expect(last.role).toBe('user')
    expect(JSON.stringify(last.content)).toMatch(/"type":"tool_result".*slept.*PERSIMMON/)
  }, 120_000)

  it('answers a steer sent after the last tool call within the same run, and the next run reads only its own reply', async () => {
    const { events, pushed } = await steered('TURN S2 DO:SLOW', 'slow', 'Second steer: mention TANGERINE.')

    expect(pushed).toBe(true)
    expect(events.filter(e => e.type === 'status')).toEqual([expect.objectContaining({ status: 'completed' })])
    // The process answered the steer as a turn of its own, read here as more of this run.
    const asked = (await bodies()).find(b => JSON.stringify(b.body.messages.at(-1)).includes('TANGERINE'))
    expect(asked).toBeDefined()
    expect(textOf(events)).toContain('stand-in reply 1')

    const next = await turn('TURN S3 hello')
    expect(status(next)).toMatchObject({ status: 'completed' })
    expect(textOf(next)).toBe('stand-in reply 0')
    expect(await claudeCount()).toBe(1)
  }, 120_000)
})
