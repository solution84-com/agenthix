/** Where a person's connection reaches a place's artefacts: its person's own standing, narrowed to its projects. */
import type { ConnectionGrant } from '../server/controlplane/types'
import { standingAt } from './access'
import type { ArtefactOwner } from './holder'

/** A person's own status update is drawn from all their projects, so a connection limited to some has none of it (C6). */
const withinLimit = (grant: ConnectionGrant, owner: ArtefactOwner): boolean =>
  grant.projectIds === null || (owner.kind === 'project' && grant.projectIds.includes(owner.id))

export async function grantStanding(grant: ConnectionGrant, owner: ArtefactOwner) {
  return withinLimit(grant, owner) ? standingAt(owner, grant.userId) : 'none'
}

export async function grantMayWrite(grant: ConnectionGrant, owner: ArtefactOwner): Promise<boolean> {
  return grant.groups.has('write_pages') && (await grantStanding(grant, owner)) === 'works'
}
