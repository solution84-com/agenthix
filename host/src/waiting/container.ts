/**
 * The waiting page in HQ's place: a container of its own, from the host service's image, at HQ's published port and
 * under hq-web's name on the front door's network, where hq-web is not while HQ is closed. It has no files, no Docker
 * socket and no rights. It is a courtesy: when it can't be shown the change goes on, and HQ's address answers nothing.
 */
import { hqPortOf, HQ_WEB_PORT } from '../compose/projects'
import type { ContainerSpec } from '../docker/containers'
import { hostLabels } from '../launcher/record'
import type { Lock } from '../lifecycle/lock'
import { installed, type Context } from '../service/context'
import { installationOf } from '../state/installation'
import type { Waiting } from './page'

export async function showWaiting(ctx: Context, l: Lock, doing: Waiting['doing']): Promise<void> {
  if (l.target !== 'hq') return
  try {
    const { hq } = installed(ctx)
    const own = await ctx.containers.inspect(ctx.names.hostContainer)
    if (!hq || !own) return
    const stuck = doing === 'stuck'
    const says: Waiting = { why: l.why, since: l.at, doing, ...(stuck && l.stage === 'changing' ? { damaged: true } : {}), ...(stuck && l.againAt ? { againAt: l.againAt } : {}) }
    const spec: ContainerSpec = {
      name: ctx.names.waitingContainer, labels: hostLabels(ctx.names), image: own.image, mounts: [], capAdd: [], restart: 'unless-stopped',
      network: ctx.names.edgeNetwork, alias: ctx.names.container('hq-web'), publish: `${hq.settings.bind}:${hqPortOf(installationOf(ctx.state))}:${HQ_WEB_PORT}`,
      bare: true, env: [], command: ['node', '/app/dist/waiting.js', JSON.stringify(says)],
    }
    await endWaiting(ctx)
    await ctx.containers.run(spec)
  } catch (err) {
    ctx.log?.(`The waiting page is not shown: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/** Before HQ opens: it needs the port. */
export async function endWaiting(ctx: Context): Promise<void> {
  if (await ctx.containers.inspect(ctx.names.waitingContainer)) await ctx.containers.remove(ctx.names.waitingContainer)
}
