import { afterEach, expect, it, vi } from 'vitest'
import type { ClusterApi } from '../api'
import { setHereForTests } from '../here'
import { dropPlace, sweepCluster } from '../sweep'

afterEach(() => { setHereForTests(undefined); vi.unstubAllEnvs() })

const owned = (owner: string, more = {}) => ({ 'agenthix.io/labels': JSON.stringify({ 'agenthix-dev.owner': owner, ...more }) })
const items = [
  { metadata: { name: 'step', labels: { 'agenthix.io/once': 'true' } } },
  { metadata: { name: 'going', labels: { 'agenthix.io/once': 'true' }, deletionTimestamp: 'now' } },
  { metadata: { name: 'here', annotations: owned('project:p1') } },
  { metadata: { name: 'gone', annotations: owned('project:p2') } },
  { metadata: { name: 'unknown' } },
]
const volumes = [['step', 'v1'], ['here', 'v2'], ['gone', 'v3']].map(([namespace, name]) => ({ metadata: { name }, spec: { claimRef: { namespace } } }))

it("removes one-command namespaces and those of places that are gone, with their volumes, and no other", async () => {
  const removed: string[] = []
  const api = { call: (method: string, path: string) => {
    if (method === 'DELETE') removed.push(path.split('/').at(-1)!)
    return Promise.resolve({ items: path.includes('persistentvolumes') ? volumes : items })
  } } as unknown as ClusterApi
  expect(await sweepCluster(api, new Set(['project:p1']), 'agenthix-1')).toBe(3)
  expect(removed.sort()).toEqual(['gone', 'step', 'unknown', 'v1', 'v3'])
})

it("removes what ran for a place that leaves a machine, its volumes with it, and asks nothing of a machine that is lost", async () => {
  const removed: string[] = []
  let there = items
  let kept = volumes
  const api = { call: (method: string, path: string) => {
    if (method === 'DELETE') {
      removed.push(path.replace('/api/v1/', ''))
      there = there.filter(n => !path.endsWith(`/${n.metadata.name}`))
      kept = kept.filter(v => !path.endsWith(`/${v.metadata.name}`))
    }
    return Promise.resolve({ items: path.includes('persistentvolumes') ? kept : there })
  } } as unknown as ClusterApi
  await dropPlace(api, 'project:p1', 'agenthix-2')
  expect(removed).toEqual(['namespaces/here', 'persistentvolumes/v2'])
  await dropPlace(api, 'project:p2', 'agenthix-2', { lost: true })
  expect(removed.slice(2)).toEqual(['namespaces/gone/pods/run', 'namespaces/gone', 'persistentvolumes/v3'])
})
