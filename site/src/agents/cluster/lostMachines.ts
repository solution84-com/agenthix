/**
 * Watches the machine of each container that runs away from its home (ADR-0242). A machine that stops answering keeps
 * every command in it open for ever, as the cluster's API answers for it, so what waits on one is told here: the
 * container is removed, which first takes its project's folders from that machine, and then ends those commands.
 *
 * A machine is lost once Kubernetes has not heard from it for its own time (about 50 seconds), and also when it
 * started again meanwhile, since nothing that ran on it did.
 */
import { Logger } from '../../server/utils/logger'
import type { Containers } from '../runtime/containers/types'
import { ClusterError, type ClusterApi } from './api'
import { podPath, type Pod } from './containers'

const logger = new Logger('LostMachines')

const LOOK_MS = 5_000
/** Longer than Kubernetes takes to call a silent machine lost. */
const SETTLES_WITHIN_MS = 90_000
const ANSWER_MS = 5_000
const REMOVE_MS = 60_000

type Node = { metadata: { name: string }; status?: { nodeInfo?: { bootID?: string }; conditions?: { type: string; status: string }[] } }

/** `null`: the cluster itself did not say. */
type Look = { up: boolean; boot: string } | null

export type Away = {
  /** Whether what just failed there failed because its machine was lost. Its container is gone by then. */
  lost(): Promise<boolean>
  stop(): void
}

type Watched = { machine: string; boot: string; users: number; timer?: ReturnType<typeof setInterval>; looking?: Promise<void>; removed?: Promise<void> }

export class LostMachines {
  private readonly watched = new Map<string, Watched>()

  constructor(
    private readonly api: ClusterApi,
    private readonly on: Pick<Containers, 'run' | 'remove'>,
    /** Told once a lost machine's container is removed. */
    private readonly onRemoved: (container: string) => void,
    private readonly every = LOOK_MS,
    private readonly settlesWithin = SETTLES_WITHIN_MS,
  ) {}

  /** `name`: a container that runs on `machine`. One watch serves every run in it. */
  async watch(name: string, machine: string): Promise<Away> {
    const boot = (await this.look(machine))?.boot ?? ''
    let its = this.watched.get(name)
    if (!its) {
      const fresh: Watched = { machine, boot, users: 0 }
      fresh.timer = setInterval(() => void this.check(name, fresh), this.every)
      fresh.timer.unref()
      this.watched.set(name, its = fresh)
    }
    const watched = its
    watched.users++
    let stopped = false
    return {
      lost: () => this.wasLost(name, watched),
      stop: () => {
        if (stopped) return
        stopped = true
        if (--watched.users === 0) this.forget(name, watched)
      },
    }
  }

  private forget(name: string, watched: Watched): void {
    clearInterval(watched.timer)
    // One started again under this name has a watch of its own.
    if (this.watched.get(name) === watched) this.watched.delete(name)
  }

  private async look(machine: string): Promise<Look> {
    try {
      // All of them: the Site's account may list machines, and not ask for one.
      const { items } = await this.api.call<{ items: Node[] }>('GET', '/api/v1/nodes', { timeoutMs: ANSWER_MS })
      const status = items.find(n => n.metadata.name === machine)?.status
      return { up: status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True') ?? false, boot: status?.nodeInfo?.bootID ?? '' }
    } catch (err) {
      logger.warn(`The cluster did not say how ${machine} is: ${err instanceof Error ? err.message : String(err)}`)
      return null
    }
  }

  private check(name: string, watched: Watched): Promise<void> {
    if (watched.removed) return Promise.resolve()
    return watched.looking ??= (async () => {
      const now = await this.look(watched.machine)
      if (!now) return
      watched.boot ||= now.boot
      if (now.up && now.boot === watched.boot) return
      logger.warn(`${watched.machine} ${now.up ? 'started again' : 'does not answer'}: ${name} is given up there`)
      this.forget(name, watched)
      watched.removed = this.removeFrom(watched.machine, name).then(
        () => {},
        // What starts next in its place removes it first, and says so when it can't.
        (err: unknown) => logger.warn(`${name} was not removed from a lost machine: ${err instanceof Error ? err.message : String(err)}`),
      )
    })().finally(() => { watched.looking = undefined })
  }

  /** Not one that took its name since, on another machine. */
  private async removeFrom(machine: string, name: string): Promise<void> {
    const pod = await this.pod(name)
    if (pod?.spec.nodeName !== machine) return
    await this.on.remove(name, REMOVE_MS)
    this.onRemoved(name)
  }

  private async pod(name: string): Promise<Pod | null> {
    try {
      return await this.api.call<Pod>('GET', podPath(name), { timeoutMs: ANSWER_MS })
    } catch (err) {
      if (err instanceof ClusterError && err.status === 404) return null
      throw err
    }
  }

  private async wasLost(name: string, watched: Watched): Promise<boolean> {
    const until = Date.now() + this.settlesWithin
    for (;;) {
      await this.check(name, watched)
      if (watched.removed) {
        await watched.removed
        return true
      }
      // It failed for a reason of its own when its container still answers, or its machine says that it ended.
      if (await this.ended(name) || await this.answers(name)) return false
      if (Date.now() > until) return false
      await new Promise(r => setTimeout(r, this.every))
    }
  }

  private async ended(name: string): Promise<boolean> {
    const pod = await this.pod(name).catch(() => undefined)
    return pod === null || pod?.status?.phase === 'Failed' || pod?.status?.phase === 'Succeeded'
  }

  private answers(name: string): Promise<boolean> {
    return this.on.run(name, ['true'], { timeoutMs: ANSWER_MS }).then(() => true, () => false)
  }
}
