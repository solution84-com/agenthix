/**
 * I7: a pod can't ask the cloud's metadata address (ADR-0241). Something beside the machine stands in for the
 * cloud: it answers on the address, and the machine has a route to it, as a cloud's machine does. The policy and the firewall
 * each refuse it with the other absent.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { boundaryManifests } from '../../site/src/agents/cluster/boundary'
import { apply, first, machineReaches, machines, outsider, reaches, removeNamespaces, startPods } from './harness'
import { firewall, policies, refuses } from './harness/guards'
import { namespaceOf, siteEndpoints } from './harness/site'

const METADATA = '169.254.169.254'
const target = { host: METADATA, port: 80 }
const [RUNS, OPEN] = ['i7-runs', 'i7-open']

let gone = () => {}

beforeAll(() => {
  gone = outsider([METADATA], target.port)
  apply([namespaceOf(OPEN), ...policies(boundaryManifests({ name: RUNS, site: siteEndpoints('i7-site'), machines: machines.map(m => m.address) }))])
  startPods([{ namespace: RUNS, name: 'probe', on: first }, { namespace: OPEN, name: 'probe', on: first }])
})
afterAll(() => {
  removeNamespaces(RUNS, OPEN)
  gone()
})

test('the machine itself reaches it', () => expect(machineReaches(first, target)).toBe(true))

describe('a pod is refused it', () => {
  refuses('network-policy', "by its boundary's policy, with no firewall", () => {
    firewall(false)
    expect(reaches({ namespace: RUNS, name: 'probe' }, target)).toBe(false)
  })
  refuses('firewall', "by the machine's firewall, with no policy", () => {
    firewall(true)
    expect(reaches({ namespace: OPEN, name: 'probe' }, target)).toBe(false)
  })
})
