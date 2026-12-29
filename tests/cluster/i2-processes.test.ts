/**
 * I2: a boundary's pods are hardened, their number of processes included (ADR-0241). Each pod is stopped at a limit of
 * its own, so one run can't take the processes another needs, and some are kept for the machine itself.
 */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { POD_PROCESSES } from '../../host/src/cluster/k3s'
import { apply, first, kubectl, must, removeNamespaces, run, startPods } from './harness'
import { refuses, without } from './harness/guards'
import { k3sSettings } from './harness/k3sSettings'
import { namespaceOf } from './harness/site'

const NAMESPACE = 'i2-processes'
/** More than a pod may have, and few enough that the machine survives them when nothing stops the pod. */
const ASKED = POD_PROCESSES + 400
/** A shell that is refused a process ends, so one of its own asks, and what it started stays with the pod. */
const GREEDY = `( i=0; while [ $i -lt ${ASKED} ]; do sleep 600 & i=$((i+1)); done ); exec sleep 600`
const inside = (name: string, script: string) => kubectl(['-n', NAMESPACE, 'exec', name, '--', 'sh', '-c', script])

beforeAll(async () => {
  if (without('process-limit')) await k3sSettings('--kubelet-arg=', false)
  apply([namespaceOf(NAMESPACE)])
  startPods([
    { namespace: NAMESPACE, name: 'greedy', on: first, script: GREEDY },
    { namespace: NAMESPACE, name: 'other', on: first },
  ])
  // The greedy pod is given time to ask for all of them; one that is refused a process stops asking.
  await new Promise(r => setTimeout(r, 30_000))
})
afterAll(async () => {
  removeNamespaces(NAMESPACE)
  await k3sSettings('--kubelet-arg=', true)
})

/** The processes the greedy pod holds, as the machine counts them. */
const held = () => Number(must(run(first, 'pgrep -cfx "sleep 600"'), 'Not counted').trim())

refuses('process-limit', 'a pod that starts processes without end is stopped at its limit', () => {
  const n = held()
  expect(n).toBeGreaterThan(POD_PROCESSES / 2)
  expect(n).toBeLessThanOrEqual(POD_PROCESSES)
})
refuses('process-limit', 'the pods together leave processes for the machine', () => {
  const [all, most, threads] = must(run(first, 'cat /sys/fs/cgroup/kubepods*/pids.max /proc/sys/kernel/pid_max /proc/sys/kernel/threads-max'), 'Not read').trim().split('\n')
  expect(all).toMatch(/^\d+$/)
  expect(Number(all)).toBeLessThan(Math.min(Number(most), Number(threads)))
})
test('another pod on the same machine still starts its own', () => {
  const answer = inside('other', 'i=0; while [ $i -lt 200 ]; do sleep 5 & i=$((i+1)); done; jobs | wc -l')
  expect(answer.ok, answer.out).toBe(true)
  expect(answer.out.trim()).toBe('200')
})
