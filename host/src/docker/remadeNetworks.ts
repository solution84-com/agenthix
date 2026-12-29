/**
 * Docker changes a network's options only by making the network again, and refuses while a container is on it. Compose
 * takes its own project's containers off first, and not the Fleet Console's, which is on HQ's link network too. That
 * network's options change once: when a machine whose HQ ran before its site did gets K3s (compose/projects.ts).
 */
import fs from 'node:fs'
import type { DockerRunner } from './docker'

type Project = { networks?: Record<string, { name?: string; driver_opts?: Record<string, string> } | undefined> }

const ONE = { timeoutMs: 60_000 }

/** Brings a project up through `up`, with other projects' containers off each network that it makes again, and back on after. */
export async function withNetworksFree<T>(run: DockerRunner, project: string, file: string, up: () => Promise<T>): Promise<T> {
  const off = await takenOff(run, project, file)
  try {
    return await up()
  } finally {
    for (const { network, container } of off) {
      const r = await run(['network', 'connect', network, container], ONE)
      if (r.code !== 0) console.error(`${container} could not be put back on the network ${network}: ${r.stderr.trim()}`)
    }
  }
}

async function takenOff(run: DockerRunner, project: string, file: string) {
  const off: { network: string; container: string }[] = []
  if (!fs.existsSync(file)) return off
  for (const n of Object.values((JSON.parse(fs.readFileSync(file, 'utf8')) as Project).networks ?? {})) {
    if (!n?.name || !n.driver_opts) continue
    const is = await run(['network', 'inspect', '--format', '{{json .Options}}', n.name], ONE)
    if (is.code !== 0) continue // There is none yet.
    const options = JSON.parse(is.stdout) as Record<string, string> | null
    if (Object.entries(n.driver_opts).every(([k, v]) => options?.[k] === v)) continue
    // Stopped ones too: they would look for the network that is gone when they start.
    const on = await run(['ps', '--all', '--filter', `network=${n.name}`, '--format', '{{.Names}}\t{{.Label "com.docker.compose.project"}}'], ONE)
    for (const line of on.stdout.split('\n').filter(Boolean)) {
      const [container = '', of] = line.split('\t')
      if (of === project) continue
      const r = await run(['network', 'disconnect', '--force', n.name, container], ONE)
      if (r.code === 0) off.push({ network: n.name, container })
    }
  }
  return off
}
