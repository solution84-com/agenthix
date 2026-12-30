import { createPrivateKey, X509Certificate } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ADMISSION_HOST } from '../../admission/manifests'
import type { ClusterMachine } from '../../state/installation'
import { installSigningCheck, machineRefusal, type MachineFacts } from '../installCluster'
import type { Kubectl } from '../kubectl'

const good: MachineFacts = { kernel: '6.12.1', processor: 'x86_64', address: '192.0.2.1', systemd: true, k3s: 'none', agent: false, portHeld: false, kvm: false, virtualMachine: false }

describe('what a machine needs to hold a Site @SC-2619', () => {
  it('takes a machine that has it, and one this installation already set up', () => {
    expect(machineRefusal(good)).toBeNull()
    expect(machineRefusal({ ...good, k3s: 'ours', portHeld: true })).toBeNull()
  })
  it.each([
    [{ kernel: '6.8.0' }, /Linux/], [{ processor: 'riscv64' }, /processor/], [{ systemd: false }, /systemd/],
    [{ k3s: 'other' as const }, /not by this installation/], [{ portHeld: true }, /6443/], [{ address: '' }, /IPv4/],
  ])('refuses one with %o', (over, why) => {
    expect(machineRefusal({ ...good, ...over })).toMatch(why)
  })
})

type Applied = { kind: string; data: Record<string, string>; webhooks: { clientConfig: { caBundle: string } }[] }

/** With the machine's own openssl, as in the host service's image: only a published version's install reaches this. */
describe('the signing check an install sets up @SC-2621', () => {
  it('answers with a certificate of its own, which Kubernetes is told to trust', async () => {
    const applied: Applied[] = []
    const kubectl = {
      machine: { script: async () => '' },
      apply: async (objects: Applied[]) => void applied.push(...objects),
      call: async () => '',
    } as unknown as Kubectl
    await installSigningCheck(kubectl, 'host:0.3.0', { machine: 'agenthix-1', address: '192.0.2.1' } as ClusterMachine, 'agenthix', 'agenthix-site')
    const of = (kind: string) => applied.find(o => o.kind === kind)!
    const pem = (text: string) => Buffer.from(text, 'base64').toString()
    const { data } = of('Secret')
    const certificate = new X509Certificate(pem(data['tls.crt']))
    const authority = new X509Certificate(pem(of('ValidatingWebhookConfiguration').webhooks[0].clientConfig.caBundle))
    expect(certificate.checkHost(ADMISSION_HOST)).toBe(ADMISSION_HOST)
    expect(certificate.checkPrivateKey(createPrivateKey(pem(data['tls.key'])))).toBe(true)
    expect(certificate.verify(authority.publicKey)).toBe(true)
    expect(authority.ca).toBe(true)
  })
})
