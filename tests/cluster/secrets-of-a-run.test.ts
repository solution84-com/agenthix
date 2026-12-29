/**
 * What a run is trusted with stays out of what Kubernetes and its machine keep (ADR-0241): a workflow step's output is
 * in no log, and a value given to one process is in no pod's description and on no command line. Each search looks
 * while the pod is still there, since removing it removes its logs.
 */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { idleCommand, startCommand, startInput } from '../../site/src/agents/cluster/starting'
import { PARAMS_MOUNT, SECRETS_MOUNT, STEP_BOOTSTRAP, valuesArchive } from '../../site/src/executor/stepContainer'
import { apply, first, kubectl, must, pod, removeNamespaces, run } from './harness'
import { refuses, without } from './harness/guards'
import { namespaceOf } from './harness/site'
import { AGENT_IMAGE } from './harness/images'

const NAMESPACE = 'secrets-runs'
const STARTER = '/tmp/agenthix-start'
const word = (what: string) => `${what}-${process.pid}-${Date.now().toString(36)}`
/** What the step prints, the secret it reads, and the key an agent's process is given. */
const [OUTPUT, SECRET, KEY] = [word('step-output'), word('step-secret'), word('agent-key')]

/** The starter, built by the agent image's own recipe. The published image is older than it. */
function starter(): string {
  const image = 'cluster-test/launcher'
  execFileSync('docker', ['build', '-q', '--target', 'launcher', '-t', image, '-f', 'site/docker/agent.Dockerfile', '.'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'pipe' })
  return execFileSync('docker', ['run', '--rm', image, 'base64', '/src/agenthix-start'], { encoding: 'utf8' })
}

type Extra = { env?: { name: string; value: string }[]; stdin?: boolean; stdinOnce?: boolean; command?: string[] }
const runPod = (name: string, extra: Extra = {}) => {
  const p = pod({ namespace: NAMESPACE, name, on: first, image: AGENT_IMAGE, script: `until [ -x ${STARTER} ]; do sleep 0.2; done; exec ${idleCommand(STARTER).join(' ')}` })
  const folders = [['secrets', SECRETS_MOUNT], ['params', PARAMS_MOUNT]] as const
  return {
    ...p,
    spec: {
      ...p.spec,
      containers: p.spec.containers.map(c => ({ ...c, ...extra, volumeMounts: [...c.volumeMounts, ...folders.map(([n, mountPath]) => ({ name: n, mountPath }))] })),
      volumes: [...p.spec.volumes, ...folders.map(([n]) => ({ name: n, emptyDir: { medium: 'Memory', sizeLimit: '8Mi' } }))],
    },
  }
}
const start = (binary: string, name: string, extra?: Extra) => {
  apply([runPod(name, extra)])
  must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', `pod/${name}`, '--timeout=600s']), `${name} did not start`)
  must(kubectl(['-n', NAMESPACE, 'exec', '-i', name, '--', 'sh', '-c', `base64 -d > /tmp/s && chmod 755 /tmp/s && mv /tmp/s ${STARTER}`], binary), 'No starter')
}

const inPod = (name: string, input: string, command: string[]) => kubectl(['-n', NAMESPACE, 'exec', '-i', name, '--', ...command], input)

/**
 * What on the machine holds a word: its logs, Kubernetes' database and folders, and everything under /run. The word
 * goes in on the search's input, since the machine records every command it is given. Memory-only folders of a pod are
 * left out, and shown below to be memory. It reads every image the machine holds, so it takes a minute or so.
 */
const SEARCH_MS = 300_000
const heldIn = (text: string) => must(run(first, `word=$(cat); [ -n "$word" ] || exit 1; sync
  printf '%s' "$word" | grep -rlaF --devices=skip --exclude-dir='kubernetes.io~empty-dir' -f - /var/log /var/lib/kubelet /var/lib/rancher /run /tmp /etc 2>/dev/null
  journalctl --no-pager -q | grep -cF -e "$word" | grep -vx 0 | sed 's/$/ lines of the journal/'; exit 0`, text), 'Not searched').split('\n').filter(Boolean)

const STEP = `printf '%s\\n' '${OUTPUT.slice(0, 11)}'"$TAIL" "$(cat ${SECRETS_MOUNT}/TOKEN)"; printf '%s\\n' '${OUTPUT.slice(0, 11)}'"$TAIL" >&2; pwd`
const stepArchive = valuesArchive({ TOKEN: Buffer.from(SECRET) }, {}).toString('latin1')
let step = { ok: false, out: '' }
let agent = { ok: false, out: '' }
let commandLines = ''

beforeAll(async () => {
  apply([namespaceOf(NAMESPACE)])
  const binary = starter()
  const stepCommand = ['bash', '-c', STEP_BOOTSTRAP, 'step', STEP]
  if (without('step-by-exec')) {
    // As `docker run -i` does it: the step is the pod's own process, and its values come in by attaching.
    apply([runPod('step', { command: ['env', `TAIL=${OUTPUT.slice(11)}`, 'HOME=/tmp/h', 'XDG_CONFIG_HOME=/tmp/h/c', 'GH_CONFIG_DIR=/tmp/h/g', 'sh', '-c', `cd /tmp; bash -c "$0" step "$1"; sleep infinity`, STEP_BOOTSTRAP, STEP], stdin: true, stdinOnce: true })])
    must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/step', '--timeout=600s']), 'The step did not start')
    run(first, `timeout 10 k3s kubectl -n ${NAMESPACE} attach -i step`, stepArchive)
    step = kubectl(['-n', NAMESPACE, 'logs', 'step'])
  } else {
    start(binary, 'step')
    const env = { TAIL: OUTPUT.slice(11), HOME: '/tmp/h', XDG_CONFIG_HOME: '/tmp/h/c', GH_CONFIG_DIR: '/tmp/h/g' }
    step = inPod('step', startInput(env).toString() + stepArchive, startCommand(stepCommand, '/tmp', STARTER))
  }

  const work = 'cat; printf "key %s\\n" "$MODEL_KEY"; sleep 8'
  const wrong = without('values-on-input')
  start(binary, 'agent', wrong ? { env: [{ name: 'MODEL_KEY', value: KEY }] } : {})
  const command = wrong ? ['sh', '-c', `MODEL_KEY=${KEY}; ${work}; true`] : startCommand(['sh', '-c', work], '/tmp', STARTER)
  const watching = new Promise<void>(done => setTimeout(done, 0)).then(() => {
    // Looks from the machine, by a word split in two so that the search does not find itself.
    must(run(first, `nohup sh -c 'sleep 4; for p in /proc/[0-9]*; do tr "\\0" " " < $p/cmdline; echo; done > /root/command-lines' >/dev/null 2>&1 &`), 'Not watching')
  })
  await watching
  agent = inPod('agent', (wrong ? '' : startInput({ MODEL_KEY: KEY }).toString()) + 'first line\nsecond line\n', command)
  commandLines = must(run(first, 'cat /root/command-lines; rm /root/command-lines'), 'No list')
})
afterAll(() => removeNamespaces(NAMESPACE))

describe("a workflow step's output @SC-2636", () => {
  test('comes back to the Site, both streams and the secret it printed', () => {
    expect(step.out.split(OUTPUT)).toHaveLength(3)
    expect(step.out).toContain(SECRET)
  })
  test("its values were only ever in the pod's memory", () => {
    expect(must(kubectl(['-n', NAMESPACE, 'exec', 'step', '--', 'sh', '-c', `grep -E ' ${SECRETS_MOUNT} | ${PARAMS_MOUNT} ' /proc/mounts | cut -d' ' -f3 | sort -u`]), 'No mounts')).toBe('tmpfs')
  })
  refuses('step-by-exec', 'is in no file and no log of the machine', () => expect([...heldIn(OUTPUT), ...heldIn(SECRET)]).toEqual([]), SEARCH_MS)
  refuses('step-by-exec', "is not in the pod's log, which the step cannot write to either", () => {
    kubectl(['-n', NAMESPACE, 'exec', 'step', '--', 'sh', '-c', `echo planted > /proc/1/fd/1`])
    expect(kubectl(['-n', NAMESPACE, 'logs', 'step']).out).toBe('')
  })
})

describe('a key given to one process @SC-2636', () => {
  test('reaches it, and leaves its own input whole', () => expect(agent.out).toBe(`first line\nsecond line\nkey ${KEY}`))
  test('the process was seen running', () => expect(commandLines).toContain('sleep 8'))
  refuses('values-on-input', "is not in the pod's description", () => {
    expect(must(kubectl(['-n', NAMESPACE, 'get', 'pods,events', '-o', 'yaml']), 'No description')).not.toContain(KEY)
  })
  refuses('values-on-input', 'is on no command line', () => expect(commandLines).not.toContain(KEY))
  refuses('values-on-input', "is in no file of the machine, Kubernetes' database included", () => expect(heldIn(KEY)).toEqual([]), SEARCH_MS)
  refuses('values-on-input', "is not in the environment of the pod's first process, which every other could read", () => {
    expect(must(kubectl(['-n', NAMESPACE, 'exec', 'agent', '--', 'sh', '-c', 'tr "\\0" "\\n" < /proc/1/environ']), 'No environment')).not.toContain(KEY)
  })
})

describe('the starter @SC-2636', () => {
  const answer = (input: string, ...command: string[]) => inPod('agent', input, [STARTER, ...command])
  test('refuses an input it cannot trust, without repeating it', () => {
    for (const input of ['hidden\n', '99999999999\n', '5\nA=1', '4\nA=12', '3\n=1\0']) {
      const got = answer(input, 'echo', 'started')
      expect(got.ok, input).toBe(false)
      expect(got.out).toContain('agenthix-start: ')
      expect(got.out).not.toMatch(/started|hidden/)
    }
  })
  test('reaps what ends in the pod, so it never fills the limit on processes', () => {
    must(answer('0\n', 'sh', '-c', 'for i in 1 2 3 4 5; do (sleep 1 &); done'), 'Not started')
    expect(must(answer('0\n', 'sh', '-c', 'sleep 3; grep -l "^State:.Z" /proc/[0-9]*/status | wc -l'), 'No count').trim()).toBe('0')
  })
})
