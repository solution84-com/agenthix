import { describe, expect, it } from 'vitest'
import { ADDRESS_BLOCKS, NOT_PUBLIC } from '@agenthix/core'
import { boundaryManifests, computerManifests } from '../boundary'

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- Kubernetes objects, read by path
const site = { namespace: 'site', labels: { app: 'site' }, ports: [8080] }
const policyOf = (items: object[]) => (items as Any[]).find(m => m.kind === 'NetworkPolicy')!.spec
const closedTo = (items: object[]) => policyOf(items).egress.flatMap((r: Any) => r.to).find((t: Any) => t.ipBlock)?.ipBlock.except

describe("a boundary's network @SC-2636", () => {
  const runs = boundaryManifests({ name: 'runs', site, machines: ['203.0.113.7'] })

  it('covers every pod of its namespace, and lets nothing in', () => {
    expect(policyOf(runs)).toMatchObject({ podSelector: {}, policyTypes: ['Ingress', 'Egress'], ingress: [] })
  })
  it("closes the cluster, the metadata addresses and the Site's machines", () => {
    expect(closedTo(runs)).toEqual(expect.arrayContaining([ADDRESS_BLOCKS.clusterPods, ADDRESS_BLOCKS.clusterServices, '169.254.0.0/16', '203.0.113.7/32']))
  })
  it("gives an answering run the Site's endpoints and nothing else, a name server included", () => {
    const { egress } = policyOf(boundaryManifests({ name: 'answering', site, machines: [], offline: true }))
    expect(egress).toEqual([{ to: [expect.objectContaining({ podSelector: { matchLabels: site.labels } })], ports: [{ protocol: 'TCP', port: 8080 }] }])
  })
})

describe("a Computer's network @SC-2636", () => {
  it('closes every private address, and the addresses of ours the internet sees', () => {
    const closed = closedTo(computerManifests({ name: 'computer', relay: site, closed: ['203.0.113.7', '192.168.1.4'] }))
    expect(closed).toEqual([...NOT_PUBLIC, '203.0.113.7/32'])
  })
})
