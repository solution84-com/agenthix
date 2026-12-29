/** A container that lost touch with its runs: ended once, and nothing starts beside it (ADR-0242). */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('node:child_process', () => ({ execFile: vi.fn() }))
vi.mock('../credentialFile', () => import('./fakeCredentialFile'))
vi.mock('../homeFolder', () => import('./fakeHomeFolder'))
vi.mock('node:fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    lstat: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
    access: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    rename: vi.fn().mockResolvedValue(undefined),
    unlink: vi.fn().mockResolvedValue(undefined),
    rm: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
  },
}))
vi.mock('../../../server/hq/hqConnection', () => ({ hqConnectionManager: { sendEvent: vi.fn() } }))
const h = vi.hoisted(() => ({ remove: null as null | ((pod: string) => Promise<'removed'>) }))
vi.mock('../containers', async (importOriginal) => {
  const real = await importOriginal<typeof import('../containers')>()
  // One of a cluster's is asked for by its pod; the containers themselves are the stand-in's.
  return { ...real, containers: () => ({ ...real.containers(), remove: (name: string, ms: number, pod?: string) => (pod ? h.remove!(pod) : real.containers().remove(name, ms)) }) }
})

import { AgentContainerManager } from '../AgentContainerManager'
import { ALPHA_RW, ALPHA_RW_NAME, callbackOf, ctx, EMPTY_MOUNTS, mockDockerWithRunningToggle, mockExecFile, resetContainerMocks } from './agentContainerManagerHarness'

let asked: string[]
let there: string | null
let n = 0
beforeEach(() => {
  resetContainerMocks()
  mockDockerWithRunningToggle()
  asked = []
  there = `pod ${++n}`
  h.remove = async (pod) => {
    asked.push(pod)
    if (there === pod) throw new Error('was not removed within 5 seconds')
    return 'removed'
  }
})
const giveUp = (manager: AgentContainerManager, pod: string) => manager.giveUp(ALPHA_RW_NAME, pod)
const started = () => mockExecFile.mock.calls.filter(c => (c[1] as string[])[0] === 'run').length

describe('a container that was given up @SC-2635', () => {
  it('is ended once however many runs lost it, and every run waits until it has ended, however often that fails', async () => {
    const manager = new AgentContainerManager()
    const first = there!
    giveUp(manager, there!)
    giveUp(manager, there!)
    const both = Promise.all([manager.ensureRunning(ALPHA_RW, ctx(), EMPTY_MOUNTS), manager.ensureRunning(ALPHA_RW, ctx({ sessionId: 'another' }), EMPTY_MOUNTS)])
    await new Promise(r => setTimeout(r, 1300))
    expect(started()).toBe(0)
    expect(asked).toEqual([first, first])
    expect(manager.whenEnded(ALPHA_RW_NAME)).toBeDefined()
    there = null
    await both
    expect(started()).toBe(1)
    expect(asked).toHaveLength(3)
    expect(manager.whenEnded(ALPHA_RW_NAME)).toBeUndefined()
    // One that hears of it only now leaves the new container alone.
    giveUp(manager, first)
    expect(asked).toHaveLength(3)
  })

  it('is waited for only by a run that is still wanted, and isn\'t taken for removed meanwhile', async () => {
    const manager = new AgentContainerManager()
    giveUp(manager, there!)
    await expect(manager.ensureRunning(ALPHA_RW, ctx({ stillWanted: async () => false }), EMPTY_MOUNTS)).rejects.toThrow('was stopped while it waited')
    mockExecFile.mockImplementation(((_: any, args: string[], a3: any, a4?: any) => { callbackOf(a3, a4)(null, args[0] === 'ps' ? `${ALPHA_RW_NAME}\tproject:proj-alpha\tproject:proj-alpha\n` : '', '') }) as any)
    await expect(manager.removeContainersFor({ ownerType: 'project', ownerId: 'proj-alpha' })).rejects.toThrow('Could not remove 1 container')
    expect(started()).toBe(0)
    there = null
  })
})

it('starts nothing beside a container whose removal is not known to have landed @SC-2635', async () => {
  mockExecFile.mockImplementation(((_: any, args: string[], a3: any, a4?: any) => {
    const failed = args[0] === 'inspect' || args[0] === 'rm'
    callbackOf(a3, a4)(failed ? new Error(args[0] === 'rm' ? 'the daemon did not answer' : 'No such object') : null, '', '')
  }) as any)
  await expect(new AgentContainerManager().ensureRunning(ALPHA_RW, ctx(), EMPTY_MOUNTS)).rejects.toThrow('is not known to have ended')
  expect(started()).toBe(0)
})
