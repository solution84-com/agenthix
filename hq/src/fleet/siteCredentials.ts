/**
 * A site's credential, accepted and removed only by the Fleet Console over its connection (host-management spec §6
 * step 5, §9; adr-0115). The host service made the credential and keeps it; hq is given its hash, so the credential
 * never crosses the network. The site's own id is not known yet: the row holds a placeholder that the site's first
 * connection with the credential replaces (registrationService.ts), as the default site's does.
 *
 * Nothing else creates or removes a non-default site's credential: the organisation admin's approval and removal are
 * refused (sites/actions.ts). Agenthix Cloud adds and removes the sites it runs through hq's machine (cloudSites.ts).
 *
 * A site has the name a fleet admin gave it, and its machine's without one. Two sites of one name are refused, so people
 * can tell them apart; the name is a label only, and nothing is found or trusted by it.
 */
import { randomUUID } from 'node:crypto'
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { revokeSite } from '../sites/revokeSite'
import { ConsoleRefusal } from './consoleMethods'

async function refuseTakenName(tx: Prisma.TransactionClient, name: string, siteRow?: string) {
  const named = await tx.executionSite.findFirst({
    where: { label: { equals: name, mode: 'insensitive' }, status: { not: 'REVOKED' }, ...(siteRow ? { id: { not: siteRow } } : {}) }, select: { label: true },
  })
  if (named) throw new ConsoleRefusal('not_allowed', `A site named ${named.label} is already in HQ. Choose another name.`)
}

/** `executionSiteId` null is hq's own site. */
export async function renameSite(input: { executionSiteId: string | null; name: string }): Promise<{ name: string }> {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('site-register', 0))`
    const site = await tx.executionSite.findFirst({
      where: { ...(input.executionSiteId === null ? { isDefault: true } : { id: input.executionSiteId }), status: { not: 'REVOKED' } }, select: { id: true },
    })
    if (!site) throw new ConsoleRefusal('not_found', 'No such site.')
    await refuseTakenName(tx, input.name, site.id)
    await tx.executionSite.update({ where: { id: site.id }, data: { label: input.name } })
    return { name: input.name }
  })
}

export async function registerSite(input: { hostId: string; credentialHash: string; name?: string }): Promise<{ executionSiteId: string }> {
  const credentialHash = input.credentialHash.toLowerCase()

  const host = await prisma.relayHost.findUnique({ where: { id: input.hostId }, select: { id: true, disconnectedAt: true, machineName: true } })
  if (!host || host.disconnectedAt) throw new ConsoleRefusal('not_found', 'That machine is not in the fleet.')
  const label = input.name ?? host.machineName

  const site = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('site-register', 0))`
    // ADR-0108: a machine carries at most one site.
    const carried = await tx.executionSite.findFirst({ where: { relayHostId: host.id, status: { not: 'REVOKED' } }, select: { label: true } })
    if (carried) throw new ConsoleRefusal('not_allowed', `That machine already carries the site "${carried.label}".`)
    await refuseTakenName(tx, label)
    // Any row with this hash, the default site's included: a credential is one site's.
    if (await tx.executionSite.count({ where: { credentialHash } })) throw new ConsoleRefusal('not_allowed', 'That credential is already in use.')
    return tx.executionSite.create({
      data: { siteId: randomUUID(), label, status: 'REGISTERED', credentialHash, relayHostId: host.id },
    })
  })
  return { executionSiteId: site.id }
}

export async function removeSite(input: { executionSiteId: string }): Promise<{ removed: boolean }> {
  const site = await prisma.executionSite.findUnique({
    where: { id: input.executionSiteId },
    select: { siteId: true, isDefault: true, status: true },
  })
  if (!site) throw new ConsoleRefusal('not_found', 'No such site.')
  if (site.isDefault) throw new ConsoleRefusal('not_allowed', "HQ's own site goes only with HQ.")
  if (site.status === 'REVOKED') return { removed: false }
  await revokeSite(site.siteId, { byFleetConsole: true })
  return { removed: true }
}
