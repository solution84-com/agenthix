/**
 * An answering run changes nothing and reaches nothing outside the platform (the unit's agent conversations spec,
 * security rules 1 and 5), held by the site from the verified capability. Each kind of write is tried at the gate,
 * the container is checked for its read-only bind, its network and its resolver, and a claim the site cannot honour
 * refuses the run. The network itself is proved by the container tests (answeringNetwork.container.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('#db', () => ({ prisma: { toolCallLog: { create: h.create } } }))
vi.mock('../../../server/utils/logger', () => ({
  Logger: vi.fn().mockImplementation(function () { return ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }),
}))
vi.mock('../../../server/hq/hqConnection', () => ({ hqConnectionManager: { sendEvent: vi.fn() } }))

import { decideToolCall } from '../toolGate'
import { resetGateRunsForTests } from '../toolGateRuns'
import { AnsweringRunError, AnsweringWithheld, requireAnsweringFit, requireNoPersonalLogin } from '../answeringRun'
import { resolveContainerKey } from '../containerPrep'
import { containerNameFor } from '../containerLabels'
import { buildContainerRunCommand, OFFLINE_RESOLVER } from '../containerRunArgs'
import { setKernelIpv6ForTests } from '../ipv6Off'
import type { RunContext } from '../types'
import type { AgentMounts, ContainerContext } from '../containerTypes'

const ANSWERING = { conversationId: 'c1', projectId: 'pay' }
const PROJECT = { kind: 'project' as const, projectId: 'pay' }

const context = (over: Partial<RunContext> = {}) => ({
  runId: 'run-1', sessionId: 's-1', cwd: '/projects/pay', riskRules: null, answering: ANSWERING,
  // A bypassed agent: every tool would run, were it not for the answering rule.
  bypassed: true,
  ...over,
}) as RunContext

const rows = () => h.create.mock.calls.map(c => c[0].data)

beforeEach(() => { h.create.mockReset(); h.create.mockResolvedValue({}); resetGateRunsForTests() })

describe('the gate, for an answering run of a bypassed agent @SC-2294', () => {
  it.each([
    ['a file written', 'write_file'],
    ['a file edited', 'edit_file'],
    ['a Git commit', 'commit'],
    ['a merge into main', 'merge_into_main'],
    ['a workflow, such as push', 'run_workflow'],
    ['a task created', 'create_task'],
    ['a task changed', 'update_task'],
    ['a comment on a task', 'add_comment'],
    ['memory saved', 'remember'],
    ['memory read', 'recall'],
    ['an artefact made', 'artefact_new'],
    ['an artefact copied', 'artefact_copy'],
    ['a reply to a comment', 'comments_reply'],
    ['knowledge written', 'write_knowledge'],
    ['an attachment copied into a place', 'attachment_copy'],
    ['a result stated', 'set_result'],
    ['another agent asked', 'ask_agent'],
    ['a page fetched', 'web_fetch'],
    ['a web search', 'web_search'],
    ['a sub-agent of the harness', 'Task'],
    ['a tool added later', 'some_future_tool'],
  ])('refuses %s (%s) and records why', async (_what, toolName) => {
    const d = await decideToolCall(context(), { toolName, input: {} }, {})
    expect(d.allow).toBe(false)
    expect(rows()).toEqual([expect.objectContaining({ toolName, blocked: true, blockReason: 'answering-read-only' })])
  })

  it('refuses a write named through use_tool as the tool it names', async () => {
    const d = await decideToolCall(context(), { toolName: 'use_tool', input: { name: 'create_task', input: {} } }, {})
    expect(d.allow).toBe(false)
  })

  it('refuses even a tool the harness marks permission-free when it is not a read', async () => {
    const d = await decideToolCall(context(), { toolName: 'NotebookEdit', input: {}, permissionFree: true }, {})
    expect(d.allow).toBe(false)
  })

  it('lets reads through, and a shell, whose writes the read-only bind refuses', async () => {
    for (const toolName of ['get_task_details', 'search_knowledge', 'read_knowledge', 'bash']) {
      expect((await decideToolCall(context(), { toolName, input: { command: 'ls' } }, {})).allow).toBe(true)
    }
  })

  it('with the permissions hq signs for it (nothing bypassed, the reads at Always), lets the reads run and asks for nothing', async () => {
    const signed = context({
      bypassed: false,
      allowedTools: ['read_file', 'grep_files', 'get_task_details', 'search_knowledge'].map(name => ({ name, state: 'always' as const })),
      neverTools: ['write_file', 'edit_file', 'web_fetch', 'web_search', 'bash'],
    })
    for (const toolName of ['read_file', 'get_task_details', 'search_knowledge']) {
      expect((await decideToolCall(signed, { toolName, input: {} }, {})).allow).toBe(true)
    }
    expect((await decideToolCall(signed, { toolName: 'bash', input: { command: 'ls' } }, {})).allow).toBe(false)
    expect((await decideToolCall(signed, { toolName: 'write_file', input: {} }, {})).allow).toBe(false)
  })

  it('refuses a personal sign-in for it', () => {
    expect(() => requireNoPersonalLogin(ANSWERING, { kind: 'subscription' })).toThrow(AnsweringRunError)
    expect(() => requireNoPersonalLogin(ANSWERING, { kind: 'api-key' })).not.toThrow()
    expect(() => requireNoPersonalLogin(null, { kind: 'subscription' })).not.toThrow()
  })

  it('leaves an ordinary run alone', async () => {
    expect((await decideToolCall(context({ answering: undefined }), { toolName: 'write_file', input: {} }, {})).allow).toBe(true)
  })
})

describe('the platform tools an answering run is shown', () => {
  it('are only the reads, whatever else its run withholds', () => {
    const shown = new AnsweringWithheld(['list_tasks'])
    expect(shown.has('create_task')).toBe(true)
    expect(shown.has('remember')).toBe(true)
    expect(shown.has('list_tasks')).toBe(true)
    expect(shown.has('get_task_details')).toBe(false)
  })
})

describe('a capability that claims to answer', () => {
  it('runs only as its project, in a container, with a claim the site can read', () => {
    expect(requireAnsweringFit({}, PROJECT, 'task', true)).toBeNull()
    expect(requireAnsweringFit({ answering: ANSWERING }, PROJECT, 'answer', true)).toEqual(ANSWERING)
    expect(() => requireAnsweringFit({ answering: { conversationId: 'c1' } }, PROJECT, 'answer', true)).toThrow(AnsweringRunError)
    expect(() => requireAnsweringFit({ answering: ANSWERING }, { kind: 'person', userId: 'mia' }, 'answer', true)).toThrow(AnsweringRunError)
    expect(() => requireAnsweringFit({ answering: ANSWERING }, { kind: 'project', projectId: 'other' }, 'answer', true)).toThrow(AnsweringRunError)
    expect(() => requireAnsweringFit({ answering: ANSWERING }, PROJECT, 'answer', false)).toThrow(/container isolation/)
  })

  it('goes with its session type: the claim on another session, or the type without the claim, is refused', () => {
    expect(() => requireAnsweringFit({ answering: ANSWERING }, PROJECT, 'task', true)).toThrow(AnsweringRunError)
    expect(() => requireAnsweringFit({ answering: ANSWERING }, PROJECT, 'chat', true)).toThrow(AnsweringRunError)
    expect(() => requireAnsweringFit({}, PROJECT, 'answer', true)).toThrow(AnsweringRunError)
  })
})

describe('an answering run’s container', () => {
  const loc = { ownerType: 'project' as const, ownerId: 'pay', workspaceId: null, taskId: null }
  const writer = { bypassed: true, allowedTools: undefined, neverTools: [] }
  const CTX: ContainerContext = { handle: 'architect', runtime: 'claude-sdk', sessionId: 's-1', credential: null }

  beforeEach(() => { process.env.SITE_ROOT = '/site'; process.env.HOST_NAMESPACE = 'agenthix'; setKernelIpv6ForTests(true) })

  it('is read-only and offline even for an agent that may write, and is never the project’s ordinary container', () => {
    const answering = resolveContainerKey(loc, writer, PROJECT, true)
    expect(answering).toMatchObject({ mode: 'ro', offline: true, runner: PROJECT })
    const ordinaryRo = resolveContainerKey(loc, { bypassed: false, allowedTools: [], neverTools: [] }, PROJECT)
    expect(ordinaryRo.mode).toBe('ro')
    expect(containerNameFor(answering)).not.toBe(containerNameFor(ordinaryRo))
    expect(containerNameFor(answering)).toMatch(/-ro-offline$/)
  })

  it('binds the place’s container/ read-only, has no scratch folders and resolves no outside name', () => {
    const key = resolveContainerKey(loc, writer, PROJECT, true)
    const mounts: AgentMounts = { boundary: { hostDir: '/site/projects/pay/container', containerDir: '/projects/pay' }, folders: [], locationMode: key.mode }
    const { args } = buildContainerRunCommand(key, CTX, containerNameFor(key), mounts, 'net-1')
    expect(args).toContain('/site/projects/pay/container:/projects/pay:ro')
    expect(args.some(a => a.includes('/run/scratch'))).toBe(false)
    expect(args[args.indexOf('--dns') + 1]).toBe(OFFLINE_RESOLVER)
  })

  it('an ordinary run’s container keeps its resolver', () => {
    const key = resolveContainerKey(loc, writer, PROJECT)
    const mounts: AgentMounts = { boundary: { hostDir: '/x', containerDir: '/projects/pay' }, folders: [], locationMode: key.mode }
    expect(buildContainerRunCommand(key, CTX, 'c', mounts, 'net-1').args).not.toContain('--dns')
  })
})
