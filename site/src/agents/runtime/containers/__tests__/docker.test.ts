import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ spawn: vi.fn(() => ({})) }))
vi.mock('node:child_process', async importOriginal => ({ ...(await importOriginal<object>()), spawn: h.spawn }))

import { containerRelaySpawn } from '../../opencode/openCodeRelay'
import { dockerContainers } from '../docker'

const answering = (stdout: string) => vi.fn(async (_args: string[], _timeoutMs?: number) => ({ stdout, stderr: '' }))
const failing = (message: string) => vi.fn(async () => { throw new Error(message) })
const spawned = () => h.spawn.mock.calls.at(-1) as unknown as [string, string[], { env: Record<string, string> }]

beforeEach(() => { h.spawn.mockClear() })

describe('containers on Docker', () => {
  it('finds them by label, and gives back the labels asked for', async () => {
    const docker = answering('one\tproject:p1\t\ntwo\tuser:u1\tperson:u1\n')
    expect(await dockerContainers(docker).list({ labels: { owner: null, site: 's1' }, show: ['owner', 'runner'], stopped: true, timeoutMs: 5 })).toEqual([
      { name: 'one', labels: { owner: 'project:p1', runner: '' } },
      { name: 'two', labels: { owner: 'user:u1', runner: 'person:u1' } },
    ])
    expect(docker).toHaveBeenCalledWith(['ps', '-a', '--filter', 'label=owner', '--filter', 'label=site=s1', '--format', '{{.Names}}\t{{.Label "owner"}}\t{{.Label "runner"}}'], 5)
  })
  it('finds none in an empty answer', async () => expect(await dockerContainers(answering('\n')).list({ labels: {}, timeoutMs: 5 })).toEqual([]))
  it('tells a container that was not there from a removal that failed', async () => {
    expect(await dockerContainers(answering('')).remove('c1', 5)).toBe('removed')
    expect(await dockerContainers(failing('Error: No such container: c1')).remove('c1', 5)).toBe('absent')
    await expect(dockerContainers(failing('daemon down')).remove('c1', 5)).rejects.toThrow('daemon down')
  })
  it("starts a process with its values named on the command line and never written there, and none of the site's own", () => {
    dockerContainers().open('c1', ['claude', '-p'], { folder: '/projects/p1', env: { KEY: 'hidden' } })
    const [, args, { env }] = spawned()
    expect(args).toEqual(['exec', '-i', '-w', '/projects/p1', '-e', 'KEY', 'c1', 'claude', '-p'])
    expect(env).toEqual({ PATH: process.env.PATH, KEY: 'hidden' })
  })
  it('runs the OpenCode relay as the image user', () => {
    containerRelaySpawn('c1')()
    expect(spawned()[1].slice(0, 5)).toEqual(['exec', '-i', '-u', 'appuser', 'c1'])
  })
})
