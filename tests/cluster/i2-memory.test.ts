/**
 * I2: a pod is held to its memory, and one process that takes too much is the only one to end (ADR-0241): an agent's
 * container holds several runs, which must not end with it.
 */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { apply, first, kubectl, must, pod, removeNamespaces } from './harness'
import { refuses, without } from './harness/guards'
import { kubeletFile } from './harness/k3sSettings'
import { namespaceOf } from './harness/site'

const NAMESPACE = 'i2-memory'
const inside = (script: string) => kubectl(['-n', NAMESPACE, 'exec', 'one', '--', 'sh', '-c', script])
let greedy = { ok: true, out: '' }

beforeAll(async () => {
  if (without('one-process-killed')) await kubeletFile(false)
  apply([namespaceOf(NAMESPACE)])
  const p = pod({ namespace: NAMESPACE, name: 'one', on: first })
  apply([{ ...p, spec: { ...p.spec, restartPolicy: 'Never', containers: p.spec.containers.map(c => ({ ...c, resources: { limits: { memory: '64Mi' } } })) } }])
  must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/one', '--timeout=90s']), 'It did not start')
  must(inside('sleep 600 >/dev/null 2>&1 & echo $! > /tmp/other'), 'No other process')
  // `tail` holds the whole of an input that has no line in it.
  greedy = inside('head -c 200000000 /dev/zero | tail > /dev/null')
})
afterAll(async () => {
  removeNamespaces(NAMESPACE)
  await kubeletFile(true)
})

test('a process that takes more than the pod has is ended', () => expect(greedy.ok, greedy.out).toBe(false))
refuses('one-process-killed', "the pod's other processes go on", () => {
  const still = inside('kill -0 "$(cat /tmp/other)" && echo alive; grep oom_kill /sys/fs/cgroup/memory.events')
  expect(still.out).toMatch(/^alive\noom_kill [1-9]/)
})
