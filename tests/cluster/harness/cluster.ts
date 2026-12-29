/** The test cluster's machines and its Kubernetes API, as the suite uses them (scripts/cluster/cluster.mjs makes it). */
import { MACHINES, address, sh } from '../../../scripts/cluster/machines.mjs'

export type Machine = { name: string; address: string }

/** The Site's machines: the first runs the Kubernetes API. */
export const machines: Machine[] = MACHINES.map(m => ({ name: m.name, address: address(m.name) }))
export const first = machines[0]!
/** Where there is one machine (`TEST_CLUSTER_MACHINES=1`), that one: what is "on another machine" is then on the same. */
export const second = machines[1] ?? first

export type Ran = { ok: boolean; out: string }

const quote = (arg: string) => `'${arg.replaceAll("'", `'\\''`)}'`

/** Runs a script as root on a machine and says how it ended, both outputs together. */
export function run(machine: Machine, script: string, input?: string): Ran {
  const out: string = sh(machine.name, `( ${script}\n) 2>&1; printf '\\nexit:%s' "$?"`, { input, allowFail: true })
  const end = /\n?exit:(\d+)$/.exec(out)
  return { ok: end?.[1] === '0', out: (end ? out.slice(0, end.index) : out).trimEnd() }
}

export function must(ran: Ran, what: string): string {
  if (!ran.ok) throw new Error(`${what}:\n${ran.out}`)
  return ran.out
}

export const kubectl = (args: string[], input?: string): Ran => run(first, `k3s kubectl ${args.map(quote).join(' ')}`, input)

const listOf = (items: object[]) => JSON.stringify({ apiVersion: 'v1', kind: 'List', items })

export const apply = (items: object[]) => must(kubectl(['apply', '-f', '-'], listOf(items)), 'Not applied')

/** Asks the API to make one object, and returns its answer whichever it is. */
export const create = (item: object): Ran => kubectl(['create', '-f', '-'], JSON.stringify(item))

/** Deletes namespaces and everything in them, and waits until they are gone. */
export function removeNamespaces(...names: string[]): void {
  must(kubectl(['delete', 'namespace', ...names, '--ignore-not-found', '--timeout=180s']), 'Not deleted')
}

export async function until(what: string, seconds: number, test: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + seconds * 1000
  while (!(await test())) {
    if (Date.now() > deadline) throw new Error(`Not within ${seconds} seconds: ${what}`)
    await new Promise(r => setTimeout(r, 1000))
  }
}
