/**
 * A Computer as the Site starts one (ADR-0243), with the Site's own account and the image it really starts from: that
 * its system comes up with what work needs, that it takes its place among the runs, and what the cluster refuses the
 * Site about one. What it can reach is `i8-computers.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { COMPUTER_SIZE, computerNamespace } from '@agenthix/core'
import type { ClusterApi } from '../../site/src/agents/cluster/api'
import type { Computers } from '../../site/src/computers/computers'
import { computerMachine } from '../../site/src/computers/machine'
import { roomForComputer } from '../../site/src/computers/room'
import { first, kubectl, memoryOf, must, until } from './harness'
import { consoleOf, OF, REF, siteWithComputers } from './harness/computersSite'
import { refuses } from './harness/guards'
import type { StandIn } from './harness/standInSite'

const SITE = 'computers-site'
/** The test machines hold no Computer of the real size beside the cluster itself. */
const SIZE = { ...COMPUTER_SIZE, memoryBytes: 1024 ** 3, memoryKeptFree: 0.1, diskFreePercent: 5 }
const IDS = ['one', 'two']
const ROOT = '/var/lib/agenthix-computers-test'
const DOOR = '10.43.0.98'

let api: ClusterApi
let computers: Computers
let door: StandIn
let leave: (() => Promise<void>) | undefined

const stateOf = async (id: string) => (await computers.found()).find(c => c.id === id)?.state

beforeAll(async () => {
  ({ api, computers, door, leave } = await siteWithComputers({ site: SITE, root: ROOT, address: DOOR, ids: IDS }))
}, 600_000)
afterAll(() => leave?.(), 300_000)

test('one that is too big for every machine is said to be @SC-2639', async () => {
  expect(await roomForComputer(api, { ...COMPUTER_SIZE, memoryBytes: 1024 ** 5 })).toBe('small')
})

test('its system comes up from its own image, and says so on its console @SC-2639', async () => {
  const from = Date.now()
  expect(await computers.start('one', 'ticket-one', OF, SIZE)).toEqual({ machine: first.name })
  await until('the Computer to run', 240, async () => await stateOf('one') === 'running').catch((err: Error) => {
    throw new Error(`${err.message}\n${kubectl(['-n', computerNamespace('one'), 'describe', 'vmi,pods']).out.slice(-4000)}`)
  })
  const machineAfter = Date.now() - from
  await until('its system to come up', 300, () => /Computer is ready/.test(consoleOf('one'))).catch((err: Error) => {
    throw new Error(`${err.message}\n${consoleOf('one').slice(-4000)}`)
  })
  console.log(`its machine ran after ${Math.round(machineAfter / 1000)} s, and its system was up after ${Math.round((Date.now() - from) / 1000)} s`)
  expect(consoleOf('one')).toMatch(/Computer is ready: git \S+, node v24\S*, network yes/)
  // It was let in by the Site's own door, and has the project from there.
  expect(consoleOf('one')).toContain('Cloned shop')
  expect(consoleOf('one')).toContain('This Computer works on "Storefront"')
  expect(consoleOf('one')).not.toContain('ticket-one')
}, 600_000)

test('it does what the Site asks of it, though nothing in it can be reached @SC-2641', () => {
  expect(door.ask({ do: 'save', id: 'one' })).toEqual({ saved: true, branches: [] })
}, 60_000)

const workOf = (name: string) => ({ name, branch: `agent/${name}`, from: {}, author: { name: 'Builder', email: 'builder@agents.invalid' } })
const use = (tool: string, args: Record<string, unknown>, name = 'shop-1') => {
  const answer = door.ask({ do: 'use', id: 'one', work: workOf(name), tool, args } as never) as unknown as { text: string; refused: boolean }
  if (answer.refused) throw new Error(answer.text)
  return answer.text
}

describe('an agent on the Site works in it', () => {
  test('has all of it to use: the work\'s own folder, admin rights and Docker @SC-2641', () => {
    expect(use('computer_run', { command: 'pwd; git branch --show-current; sudo -n id -u' })).toMatch(/\/work\/shop-1\/shop\nagent\/shop-1\n0\n\n\[ended after \d+ s, exit 0\]/)
    expect(use('computer_run', { command: 'docker run --rm alpine:3.24 echo from a container', waitSeconds: 200 })).toContain('from a container')
  }, 300_000)

  test('reads, writes, edits, finds, and commits as the agent @SC-2641', async () => {
    use('computer_write', { path: 'src/total.js', content: 'export const total = 1\n' })
    use('computer_edit', { path: 'src/total.js', old: '= 1', new: '= 2' })
    expect(use('computer_read', { path: 'src/total.js' })).toContain('1\texport const total = 2')
    expect(use('computer_search', { pattern: 'total' })).toContain('src/total.js:1:')
    expect(use('computer_files', { pattern: '*.js' })).toContain('src/total.js')
    expect(() => use('computer_edit', { path: 'src/total.js', old: 'not there', new: '' })).toThrow(/is not in/)
    expect(use('computer_run', { command: 'git add -A && git commit -qm "The total" && git push -q agenthix HEAD' })).toContain('exit 0')
    expect(door.ask({ do: 'branches', id: 'one' })).toEqual({ names: expect.arrayContaining(['agent/shop-1 Builder']) })
  }, 120_000)

  test('another piece of work has a folder and a branch of its own @SC-2641', () => {
    expect(use('computer_run', { command: 'ls; git branch --show-current' }, 'shop-2')).toMatch(/^README\.md\nagent\/shop-2\n/)
  }, 60_000)

  test('a command goes on when the program that started it is started again @SC-2641', async () => {
    const id = /its id is (\S+)\]/.exec(use('computer_run', { command: 'sleep 20; echo it went on', waitSeconds: 0 }))![1]!
    use('computer_run', { command: 'sudo systemctl restart --no-block computer-work', waitSeconds: 0 })
    await new Promise(r => setTimeout(r, 5000))
    expect(use('computer_command', { id, waitSeconds: 60 })).toContain('it went on')
  }, 180_000)

  test("has its project's environment in every command, in any piece of work, and a secret that is a file as one @SC-2645", () => {
    const command = 'echo "$REGION, $DATABASE_PASSWORD"; cat "$DEPLOY_KEY"; stat -c %a "$DEPLOY_KEY"'
    for (const work of ['shop-1', 'shop-2']) expect(use('computer_run', { command }, work)).toContain('eu-west-2, made-up for a test\na made-up key\n600\n')
    expect(consoleOf('one')).toContain('It has the environment "Development"')
    expect(consoleOf('one')).not.toContain('made-up')
  }, 60_000)

  test("the Computer's own secret does not come back with what a command says", () => {
    const said = use('computer_run', { command: 'cat ~/.agenthix.json' })
    expect(said).toContain("this Computer's own secret")
    expect(said).not.toMatch(/"secret":"[A-Za-z0-9_-]{20,}"/)
  }, 60_000)

  test('an app it runs is read by the Site, one in Docker too, and one that is not there is said to be', async () => {
    const page = (port: number) => door.ask({ do: 'page', id: 'one', port } as never) as unknown as { status?: number; body?: string; refused?: string }
    expect(page(3999)).toEqual({ refused: 'nothing answers' })
    use('computer_run', { command: `node -e 'require("http").createServer((q, r) => r.end("the shop")).listen(3000, "127.0.0.1")'`, waitSeconds: 0 })
    await until('the app to answer', 30, () => page(3000).body === 'the shop')
    use('computer_run', { command: 'docker run -d --rm -p 3001:80 alpine:3.24 sh -c "while true; do printf \'HTTP/1.1 200 OK\\r\\nContent-Length: 6\\r\\n\\r\\nboxed!\' | nc -l -p 80; done"', waitSeconds: 60 })
    await until('the app in Docker to answer', 30, () => page(3001).body === 'boxed!')
  }, 180_000)

  test('what it did not commit is saved from its folder @SC-2641', () => {
    use('computer_write', { path: 'left.txt', content: 'not committed\n' }, 'shop-2')
    const saved = door.ask({ do: 'save', id: 'one' })
    expect(saved).toMatchObject({ saved: true })
    expect(JSON.stringify(saved)).toContain('shop-2')
  }, 120_000)
})

test('it is counted with the runs: there is no room for one that would leave too little @SC-2639', async () => {
  const pod = JSON.parse(must(kubectl(['-n', computerNamespace('one'), 'get', 'pods', '-l', 'kubevirt.io=virt-launcher', '-o', 'json']), 'Not read')).items[0]
  expect(pod.spec.priority).toBe(-20)
  // The most that still fits beside it, 256 MiB below and above. Another 1 GB would fit if it weren't counted.
  const { all, unasked } = memoryOf(first)
  const most = (unasked - all * SIZE.memoryKeptFree) * 1024 ** 2 - SIZE.aroundBytes
  expect(await roomForComputer(api, { ...SIZE, memoryBytes: most - 2 ** 28 })).toEqual({ machine: first.name })
  expect(await roomForComputer(api, { ...SIZE, memoryBytes: most + 2 ** 28 })).toBe('memory')
})

describe('the cluster refuses the Site @SC-2639', () => {
  const asks = (change: (spec: any) => void) => {
    const made = computerMachine({ id: 'one', machine: first.name, image: REF, told: {}, size: SIZE }) as { metadata: { name: string }; spec: any }
    made.metadata.name = 'another'
    change(made.spec)
    return api.call('POST', `/apis/kubevirt.io/v1/namespaces/${computerNamespace('one')}/virtualmachineinstances`, { body: made }).then(() => 'made', (err: Error) => err.message)
  }
  const cases: [string, RegExp, (spec: any) => void][] = [
    ["a folder of the machine's as its disk", /nothing of the machine or the cluster/, (s) => { s.volumes[1] = { name: 'told', hostDisk: { path: '/etc/disk.img', type: 'Disk' } } }],
    ['a secret of the cluster as its disk', /nothing of the machine or the cluster/, (s) => { s.volumes[1] = { name: 'told', secret: { secretName: 'x' } } }],
    ["a place before the runs", /comes after every run/, (s) => { s.priorityClassName = 'agenthix-home' }],
    ["the machine's own devices", /none of the machine's devices/, (s) => { s.domain.devices.hostDevices = [{ name: 'x', deviceName: 'y/z' }] }],
  ]
  for (const [what, says, change] of cases) refuses('site-rules', what, async () => expect(await asks(change)).toMatch(says))
})

test('it ends with all it had @SC-2639', async () => {
  await computers.end('one')
  await until('its namespace to go', 120, () => !kubectl(['get', 'ns', computerNamespace('one'), '-o', 'name']).ok)
  expect(await computers.found()).toEqual([])
}, 200_000)
