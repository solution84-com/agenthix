/** `openOnce` on Docker, through its command line. */
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { refuseContainerInDemo } from '../../../demo/runtime/noContainers'
import { docker } from '../containerLifecycle'
import { onceArgs } from './dockerOnceArgs'
import type { OpenOnce } from './openOnce'
import { processLater } from './processLater'

type Running = {
  spawn: (command: string, args: string[], options: SpawnOptions) => ChildProcess
  call: typeof docker
}

/** A test gives its own `spawn` and `call`. */
export function dockerOnce(running: Partial<Running> = {}): OpenOnce {
  const start = running.spawn ?? ((command, args, options) => spawn(command, args, options))
  const call = running.call ?? ((...given) => docker(...given))
  return ask => {
    refuseContainerInDemo()
    const { args, clientEnv } = onceArgs(ask)
    // The site's own environment reaches only the docker client; the container gets only what `-e` names.
    const open = (its: string[]) => start('docker', its, { env: { ...process.env, ...clientEnv }, stdio: ['pipe', 'pipe', 'pipe'] })
    const { network } = ask
    if (network.kind !== 'proxy') return open(args)
    return processLater(async () => {
      await call(args, ...(Object.keys(clientEnv).length ? [clientEnv] : []))
      await call(['network', 'connect', network.wayOut, ask.name])
    }, () => open(['start', '-a', '-i', ask.name]))
  }
}
