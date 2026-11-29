/**
 * What hq may ask this site about an owner's knowledge — addressed by the owner, since knowledge has no `LocationRef`
 * — and the deprecated listing of the `artefacts/` folder the 0.2 layout no longer has. The listings are
 * control-channel methods, registered in `../hq/channelMethods.ts`; the knowledge read streams on the content
 * transport, served by `../hq/content/locationReadHandler.ts` against the schema here.
 *
 * The rules are `./locationFileMethods.ts`'s: params carry an owner and a path and no user id (hq checks entitlement
 * first; ADR-0042), arrive as `unknown` and are parsed through `parseParams`, and nothing that leaves names a path on
 * this disk.
 */
import { z } from 'zod'
import {
  LOCATION_FILE_METHODS,
  WORKSPACE_OWNER_TYPES,
  type Exact,
  type LocationListArtefactsParams,
  type LocationListArtefactsResult,
  type LocationListKnowledgeParams,
  type LocationListKnowledgeResult,
  type LocationReadKnowledgeParams,
} from '@agenthix/core'
import { itemiseKnowledge } from '../knowledge/itemiser'
import { parseParams } from './locationContainment'
import { knowledgeOwnerShape, orgIdIsFixed } from '../knowledge/owner'

const ownerShape = { ownerType: z.enum(WORKSPACE_OWNER_TYPES), ownerId: z.string().min(1) }

export const listArtefactsParams = z.object(ownerShape)
export const listKnowledgeParams = z.object(knowledgeOwnerShape).refine(orgIdIsFixed)
/**
 * A page by its path in the owner's knowledge pages, or with `versionId` one of its kept versions. Read from the
 * owner's knowledge root, beside its `container/` and never mounted (`../knowledge/knowledgeRead.ts`); the
 * organisation's knowledge too.
 */
export const readKnowledgeParams = z
  .object({
    ...knowledgeOwnerShape,
    relPath: z.string().min(1),
    maxBytes: z.number().int().nonnegative(),
    versionId: z.string().min(1).optional(),
  })
  .refine(orgIdIsFixed)

/** Pinned against core's types, as `./locationFileMethods.ts` pins its own. */
const _wireMirrorsCore: [
  Exact<z.infer<typeof listArtefactsParams>, LocationListArtefactsParams>,
  Exact<z.infer<typeof listKnowledgeParams>, LocationListKnowledgeParams>,
  Exact<z.infer<typeof readKnowledgeParams>, LocationReadKnowledgeParams>,
] = [true, true, true]
void _wireMirrorsCore

/**
 * The 0.2 layout has no `artefacts/` folder (storage spec section 7): an artefact is a conversation's record, kept by
 * hq. A peer still on this major may ask, and is answered as for an owner with nothing there; nothing on disk is read.
 */
export async function listArtefacts(params: unknown): Promise<LocationListArtefactsResult> {
  parseParams(listArtefactsParams, params, LOCATION_FILE_METHODS.listArtefacts)
  return { entries: [] }
}

/**
 * The itemiser (`../knowledge/itemiser.ts`): the sections and pages of the owner's knowledge pages, each with its
 * index entry and its problems.
 */
export async function listKnowledge(params: unknown): Promise<LocationListKnowledgeResult> {
  const owner = parseParams(listKnowledgeParams, params, LOCATION_FILE_METHODS.listKnowledge)
  return itemiseKnowledge(owner)
}
