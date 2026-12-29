/**
 * How the Site starts work in a pod without Kubernetes keeping what is secret in it (ADR-0241). Kubernetes stores a
 * pod's command and environment in its database and shows them to whoever may read the pod, and the machine keeps
 * everything its first process prints. So a pod starts idle, and each process, a workflow step included, is started
 * in it afterwards: its output comes back only to the Site, and its values go in on its standard input
 * (site/docker/launcher/agenthix-start.c).
 */

/** In the agent and executor images. */
export const STARTER_PATH = '/usr/local/lib/agenthix/bin/agenthix-start'

/** A pod's own command: it prints nothing and waits. */
export const idleCommand = (starter = STARTER_PATH) => [starter, '--idle']

/** The command for one process in a pod. It holds no value: those are `startInput`'s. */
export const startCommand = (command: string[], folder?: string, starter = STARTER_PATH) =>
  [starter, ...(folder ? ['-C', folder] : []), ...command]

/** What the process's standard input begins with: its environment. What the process itself reads follows. */
export function startInput(env: Record<string, string>): Buffer {
  const entries = Object.entries(env).map(([name, value]) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('A name no environment can hold.')
    // Never says which value: the message may be shown.
    if (value.includes('\0')) throw new Error(`The value of ${name} holds a zero byte.`)
    return `${name}=${value}\0`
  })
  const body = Buffer.from(entries.join(''), 'utf8')
  return Buffer.concat([Buffer.from(`${body.length}\n`), body])
}
