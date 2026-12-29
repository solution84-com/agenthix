/** The cluster's own command, run on its first machine, where its administrator's credential stays. */
import type { Machine } from './machine'

const KUBECTL = ['k3s', 'kubectl']

export class Kubectl {
  constructor(readonly machine: Machine) {}

  call(args: readonly string[], options?: { input?: string; timeoutMs?: number }): Promise<string> {
    return this.machine.ok([...KUBECTL, ...args], options)
  }

  args(args: readonly string[]): Promise<string[]> {
    return this.machine.args([...KUBECTL, ...args])
  }

  /** `--server-side` keeps no copy of an object, and so of a secret, in its annotations. */
  async apply(objects: readonly object[]): Promise<void> {
    const input = JSON.stringify({ apiVersion: 'v1', kind: 'List', items: objects })
    await this.call(['apply', '--server-side', '--force-conflicts', '--field-manager=agenthix-host', '-f', '-'], { input, timeoutMs: 2 * 60_000 })
  }

  async list<T>(args: readonly string[]): Promise<T[]> {
    return (JSON.parse(await this.call(['get', ...args, '-o', 'json'])) as { items: T[] }).items
  }
}
