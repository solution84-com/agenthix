/** The site's containers on Docker, through its command line. */
import { spawn } from 'node:child_process'
import { refuseContainerInDemo } from '../../../demo/runtime/noContainers'
import { docker, dockerWithin } from '../containerLifecycle'
import type { Containers, Output } from './types'

type Call = (args: string[], timeoutMs?: number) => Promise<Output>

function defaultCall(args: string[], timeoutMs?: number): Promise<Output> {
  return timeoutMs === undefined ? docker(args) : dockerWithin(args, timeoutMs)
}

/** `call` runs one docker command; a test gives its own. */
export function dockerContainers(call: Call = defaultCall): Containers {
  return {
    async list({ labels, show = [], stopped, timeoutMs }) {
      const { stdout } = await call([
        'ps', ...(stopped ? ['-a'] : []),
        ...Object.entries(labels).flatMap(([label, value]) => ['--filter', `label=${label}${value === null ? '' : `=${value}`}`]),
        '--format', ['{{.Names}}', ...show.map(label => `{{.Label "${label}"}}`)].join('\t'),
      ], timeoutMs)
      return stdout.trim().split('\n').filter(Boolean).map(line => {
        const [name = '', ...values] = line.split('\t')
        return { name, labels: Object.fromEntries(show.map((label, i) => [label, values[i] ?? ''])) }
      }).filter(found => found.name)
    },
    async isRunning(name, timeoutMs) {
      const { stdout } = await call(['inspect', '--format', '{{.State.Running}}', name], timeoutMs)
      return stdout.trim() === 'true'
    },
    async facts(name, timeoutMs) {
      const { stdout } = await call(['inspect', '--format', '{{.State.OOMKilled}} {{.HostConfig.Memory}} {{.HostConfig.PidsLimit}}', name], timeoutMs)
      const [oom, memory, pids] = stdout.trim().split(/\s+/)
      return { oomKilled: oom === 'true', memory: Number(memory) || 0, pids: Number(pids) || 0 }
    },
    remove: (name, timeoutMs) => call(['rm', '-f', name], timeoutMs).then(
      () => 'removed' as const,
      (err: unknown) => {
        if (/no such container/i.test(err instanceof Error ? err.message : String(err))) return 'absent' as const
        throw err
      },
    ),
    run: (name, command, { user, timeoutMs } = {}) => call(['exec', ...(user ? ['-u', user] : []), name, ...command], timeoutMs),
    open(name, command, { user, folder, env, signal } = {}) {
      refuseContainerInDemo()
      return spawn('docker', [
        'exec', '-i',
        ...(folder ? ['-w', folder] : []),
        ...Object.keys(env ?? {}).flatMap(k => ['-e', k]),
        ...(user ? ['-u', user] : []),
        name, ...command,
        // The docker client gets the values and its PATH, and nothing else of the site's own environment.
      ], { env: { PATH: process.env.PATH ?? '', ...env }, ...(signal ? { signal } : {}), stdio: ['pipe', 'pipe', 'pipe'] })
    },
  }
}
