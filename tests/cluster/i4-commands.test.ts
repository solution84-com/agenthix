/**
 * I4: an agent's command is contained by Landlock inside its pod (ADR-0241), by the published agent image's own
 * launcher; and a machine whose kernel can't do that is refused before it joins. The second part starts a small
 * virtual machine of an older system.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { COMMAND_LAUNCHER_PATH, LANDLOCK_ABI_COMMAND, LANDLOCK_REQUIRED_ABI, parseLandlockAbi } from '@agenthix/core'
import { kernelRefusal } from '../../host/src/cluster/joinCheck'
import { deleteWhenThisEnds } from '../../scripts/cluster/leaveNothing.mjs'
import { OLD_MACHINE, remove, start } from '../../scripts/cluster/machines.mjs'
import { apply, first, kubectl, machines, must, pod, removeNamespaces, run } from './harness'
import { refuses, without } from './harness/guards'
import { AGENT_IMAGE } from './harness/images'
import { namespaceOf } from './harness/site'

const NAMESPACE = 'i4-runs'
const FOLDERS = ['/home/appuser', '/home/agent', '/run/staging', '/workspace']

const inPod = (...command: string[]) => kubectl(['-n', NAMESPACE, 'exec', 'agent', '--', ...command])
/** As the harness starts an agent's command, or without the launcher when that guard is left out. */
const contained = (script: string) => inPod(...(without('landlock') ? [] : [COMMAND_LAUNCHER_PATH]), '/bin/bash', '-c', script)

beforeAll(() => {
  apply([namespaceOf(NAMESPACE)])
  const agent = pod({ namespace: NAMESPACE, name: 'agent', on: first, image: AGENT_IMAGE })
  FOLDERS.forEach((mountPath, i) => {
    agent.spec.volumes.push({ name: `folder-${i}`, emptyDir: {} })
    agent.spec.containers[0]!.volumeMounts.push({ name: `folder-${i}`, mountPath })
  })
  apply([agent])
  must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/agent', '--timeout=600s']), 'The agent image did not start')
  must(inPod('/bin/bash', '-c', 'echo secret > /home/appuser/sign-in && echo staged > /run/staging/skill'), 'The harness home is not writable')
})
afterAll(() => removeNamespaces(NAMESPACE))

describe('a command in a pod', () => {
  test('finds the Landlock version it needs on every machine', () => {
    const abi = parseLandlockAbi(must(inPod(...LANDLOCK_ABI_COMMAND), 'No answer'))
    expect(abi).toBeGreaterThanOrEqual(LANDLOCK_REQUIRED_ABI)
    for (const m of machines) expect(kernelRefusal(must(run(m, 'uname -r'), 'No kernel')), m.name).toBeNull()
  })
  test('works where it may: its workspace and its own home', () => {
    must(contained('echo done > /workspace/file && echo done > /home/agent/file && cat /workspace/file'), 'Refused')
  })
  refuses('landlock', "does not write to the harness's home", () => {
    const answer = contained('echo planted > /home/appuser/planted')
    expect(answer.ok).toBe(false)
    expect(answer.out).toContain('Permission denied')
  })
  refuses('landlock', "does not read the harness's sign-in", () => expect(contained('cat /home/appuser/sign-in').out).toContain('Permission denied'))
  refuses('landlock', "does not write to what the Site staged", () => expect(contained('echo changed > /run/staging/skill').out).toContain('Permission denied'))
  refuses('landlock', 'does not signal a process outside its own sandbox', () => expect(contained('kill -0 1').out).toContain('Operation not permitted'))
})

describe('a machine with an older kernel', () => {
  beforeAll(async () => {
    await deleteWhenThisEnds([OLD_MACHINE.name])
    start(OLD_MACHINE)
  })
  afterAll(() => remove(OLD_MACHINE.name))
  refuses('kernel-check', 'is refused, with what it needs', () => {
    const release = must(run({ name: OLD_MACHINE.name, address: '' }, 'uname -r'), 'No kernel')
    expect(release).toMatch(/^6\.8\./)
    const refusal = without('kernel-check') ? null : kernelRefusal(release)
    expect(refusal).toMatch(/runs Linux 6\.8\. A Site's machine needs Linux 6\.12 or later/)
  })
})
