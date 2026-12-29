import type { spawn } from 'node:child_process'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { setKernelIpv6ForTests } from '../../ipv6Off'
import { dockerOnce } from '../dockerOnce'
import { onceArgs, onceNetworkArgs } from '../dockerOnceArgs'
import type { OnceAsk, OnceKind } from '../openOnce'
import { fakeProcess } from './fakeProcess'

const ask = (over: Partial<OnceAsk> = {}): OnceAsk => ({ kind: 'executor', name: 'c1', image: 'img', command: ['run', 'it'], limits: {}, network: { kind: 'none' }, ...over })
const PROXY: OnceAsk['network'] = { kind: 'proxy', network: 'in', address: '10.0.0.2', wayOut: 'out' }
const tick = () => new Promise(r => setImmediate(r))

beforeAll(() => setKernelIpv6ForTests(true))
afterAll(() => setKernelIpv6ForTests(null))

describe('a container that runs one command, on Docker', () => {
  const HARDENED = ['--cap-drop ALL', '--security-opt no-new-privileges', '--read-only', '--sysctl net.ipv6.conf.all.disable_ipv6=1', '--log-driver none', '--init']
  const has = (kind: OnceKind) => HARDENED.filter(h => onceArgs(ask({ kind })).args.join(' ').includes(h))

  it('is hardened without being asked, but for the one known to have less', () => {
    for (const kind of ['executor', 'egress-proxy', 'commit-helper', 'claude-login'] as const) expect(has(kind), kind).toEqual(HARDENED)
    expect(has('landlock-check')).toEqual([])
  })

  it('names a hidden value on the command line and never writes it there', () => {
    const given = vi.fn(() => fakeProcess().child)
    dockerOnce({ spawn: given as unknown as typeof spawn })(ask({ env: { PLAIN: 'seen' }, hiddenEnv: { KEY: 'hidden' } }))
    const [, args, options] = given.mock.calls[0] as unknown as [string, string[], { env: Record<string, string> }]
    expect(args.join(' ')).toContain('-e PLAIN=seen -e KEY ')
    expect(args.join(' ')).not.toContain('hidden')
    expect(options.env.KEY).toBe('hidden')
  })

  it('has a network of its own, named for it, when it may go outside', () => {
    expect(onceNetworkArgs({ kind: 'outside' }, 'c1')).toEqual(['--network', 'c1-net'])
  })
})

describe('the proxy, on Docker', () => {
  const opened = (call: (args: string[]) => Promise<{ stdout: string; stderr: string }>) => {
    const said: string[] = []
    const { child, control } = fakeProcess()
    const once = dockerOnce({
      call: async args => { said.push(args.slice(0, 2).join(' ')); return call(args) },
      spawn: ((_: string, args: string[]) => { said.push(args.join(' ')); return child }) as unknown as typeof spawn,
    })
    return { said, control, proxy: once(ask({ kind: 'egress-proxy', network: PROXY })) }
  }
  const fine = async () => ({ stdout: '', stderr: '' })

  it('joins its way out before it starts, and passes on its streams and its end', async () => {
    const { said, control, proxy } = opened(fine)
    const events: string[] = []
    for (const e of ['spawn', 'exit', 'close']) proxy.on(e, () => events.push(e))
    let out = ''
    proxy.stdout!.on('data', d => { out += d })
    proxy.stdin!.end('program')
    await tick()
    expect(said).toEqual(['create -i', 'network connect', 'start -a -i c1'])
    control.emit('spawn')
    expect(String(control.stdin.read())).toBe('program')
    control.stdout.end('ready\n')
    control.stderr.end()
    control.emit('exit', 0, null)
    await vi.waitFor(() => expect(events).toEqual(['spawn', 'exit', 'close']))
    expect(out).toBe('ready\n')
  })

  it('says why it could not be made, and starts nothing', async () => {
    const { said, proxy } = opened(async args => { if (args[0] === 'network') throw new Error('no such network'); return fine() })
    const failed = new Promise<Error>(resolve => proxy.on('error', resolve))
    expect((await failed).message).toBe('no such network')
    expect(said).not.toContain('start -a -i c1')
  })

  it('never starts once it was ended', async () => {
    const { said, proxy } = opened(fine)
    const ended = new Promise(resolve => proxy.on('exit', (_code, signal) => resolve(signal)))
    proxy.kill()
    expect(await ended).toBe('SIGTERM')
    await tick()
    expect(said).not.toContain('start -a -i c1')
  })
})

describe('in the demo', () => {
  const saved = process.env.DEMO_MODE
  afterEach(() => { if (saved === undefined) delete process.env.DEMO_MODE; else process.env.DEMO_MODE = saved })
  it('starts none', () => {
    process.env.DEMO_MODE = 'true'
    const start = vi.fn()
    expect(() => dockerOnce({ spawn: start as unknown as typeof spawn })(ask())).toThrow(/no containers/)
    expect(start).not.toHaveBeenCalled()
  })
})
