/**
 * What only the machine itself can say, asked as the host service starts and every few minutes: whether it can run
 * virtual machines, which Computers need, and whether its address in the Site's cluster is still its own. K3s is
 * started with that address and doesn't follow a new one, as a machine that gets its address from a router can have.
 */
import { isIPv4 } from 'node:net'
import { isDockersOwnMachine } from '../protections/machine'
import { clusterRecorded } from '../protections/protections'
import type { Context } from '../service/context'
import { installationOf, recordCluster } from '../state/installation'
import { installK3s, machineFacts } from './installCluster'

export type MachineReport = { hardwareVirtualisation?: boolean; virtualMachine?: true; problem?: string }

const reports = new WeakMap<Context, MachineReport>()

/** The last answer; empty before the first, and where there is no machine to ask (Docker Desktop's). */
export function machineReport(ctx: Context): MachineReport {
  const report = reports.get(ctx) ?? {}
  const problem = report.problem ?? behind.get(ctx)
  return { ...report, ...(problem ? { problem } : {}) }
}

/** Why this machine doesn't run its Site's version yet (oneVersion.ts); null once it does. */
const behind = new WeakMap<Context, string>()
export const reportBehind = (ctx: Context, why: string | null): void => { if (why) behind.set(ctx, why); else behind.delete(ctx) }

/** A Site of one machine follows its new address by itself. With others, each of them knows this one by the old. */
async function followAddress(ctx: Context, now: string): Promise<string | undefined> {
  const here = installationOf(ctx.state).cluster
  // No address is a network that is down, which says nothing of the one it will have.
  if (!here || !isIPv4(now) || now === here.address) return undefined
  if (here.joined || here.others?.length) {
    return `This machine's address was ${here.address} when it joined its Site, and is now ${now}, so the Site's machines can't reach each other. ` +
      `Give it ${here.address} again, and keep it fixed in your router's settings.`
  }
  const paths = await ctx.machinePaths()
  if (!paths || !ctx.machineItself) return undefined
  const moved = { ...here, address: now }
  recordCluster(ctx.state, moved)
  try {
    const closed = await clusterRecorded()
    if (closed) throw new Error(closed)
    await installK3s(ctx.machineItself, ctx.state, paths.state, ctx.names.namespace, moved)
  } catch (err) {
    // Recorded as it was, so the next look tries again.
    recordCluster(ctx.state, here)
    throw err
  }
  ctx.log?.(`This machine's address changed from ${here.address} to ${now}, and its Site's cluster follows it.`)
  return undefined
}

export async function lookAtMachine(ctx: Context): Promise<void> {
  if (!ctx.machineItself || isDockersOwnMachine(await ctx.docker.system())) return
  const facts = await machineFacts(ctx.machineItself, ctx.names.namespace)
  const known = { hardwareVirtualisation: facts.kvm, ...(facts.virtualMachine ? { virtualMachine: true as const } : {}) }
  try {
    const problem = await followAddress(ctx, facts.address)
    reports.set(ctx, { ...known, ...(problem ? { problem } : {}) })
  } catch (err) {
    reports.set(ctx, { ...known, problem: `This machine's address changed to ${facts.address}, and its Site's cluster could not follow it: ${err instanceof Error ? err.message : String(err)}` })
  }
}

export function watchMachine(ctx: Context, everyMs: number, log: (line: string) => void): () => void {
  let looking = false
  const look = () => {
    if (looking) return
    looking = true
    lookAtMachine(ctx).catch((err: unknown) => log(`The machine could not be looked at: ${err instanceof Error ? err.message : String(err)}`)).finally(() => { looking = false })
  }
  look()
  const timer = setInterval(look, everyMs)
  return () => clearInterval(timer)
}
