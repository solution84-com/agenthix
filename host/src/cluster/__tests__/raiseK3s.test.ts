import { describe, expect, it, vi } from 'vitest'
import type { Machine } from '../machine'
import { K3S } from '../pins'
import { raiseK3s, settleK3s } from '../raiseK3s'

function machine(version: string, fails: string[] = [], kept = false) {
  const did: string[] = []
  const script = (text: string) => {
    if (text.includes('--version')) return Promise.resolve(`k3s version ${version} (abc)\ngo version go1.26\n`)
    if (text.includes('echo kept')) return Promise.resolve(kept ? 'kept\n' : '')
    const what = text.includes('$kept.new') ? 'kept' : text.includes('daemon-reload') ? 'put back' : 'cleared'
    did.push(what)
    return fails.includes(what) ? Promise.reject(new Error(`${what} failed`)) : Promise.resolve('')
  }
  return { did, machine: { script } as unknown as Machine }
}

describe('K3s moved to the version of this release @SC-2627', () => {
  it('keeps what the older one holds until the new one runs', async () => {
    const { did, machine: m } = machine('v1.36.0+k3s1')
    await raiseK3s(m, 'k3s', () => { did.push('installed'); return Promise.resolve() })
    expect(did).toEqual(['kept', 'installed', 'cleared'])
  })

  it('stops nothing when it has that version', async () => {
    const { did, machine: m } = machine(K3S.version)
    const install = vi.fn(() => Promise.resolve())
    await raiseK3s(m, 'k3s', install)
    expect([did, install.mock.calls.length]).toEqual([[], 1])
  })

  it('puts the older one back when the new one does not start, and says why', async () => {
    const { did, machine: m } = machine('v1.36.0+k3s1')
    await expect(raiseK3s(m, 'k3s-agent', () => Promise.reject(new Error('no port')))).rejects.toThrow(`K3s ${K3S.version} did not start, so v1.36.0+k3s1 runs again: no port`)
    expect(did).toEqual(['kept', 'put back'])
  })

  it('puts back first what a cut left, before it goes on from there', async () => {
    const { did, machine: m } = machine('v1.36.0+k3s1', [], true)
    await raiseK3s(m, 'k3s', () => { did.push('installed'); return Promise.resolve() })
    expect(did).toEqual(['put back', 'kept', 'installed', 'cleared'])
  })

  it('is settled by the same steps after a cut', async () => {
    const { did, machine: m } = machine('v1.36.0+k3s1')
    await settleK3s(m, 'k3s')
    expect(did).toEqual(['put back'])
  })

  it('says so when neither runs', async () => {
    const { machine: m } = machine('v1.36.0+k3s1', ['put back'])
    await expect(raiseK3s(m, 'k3s', () => Promise.reject(new Error('no port')))).rejects.toThrow(/could not be put back: put back failed/)
  })
})
