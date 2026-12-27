/**
 * Who sees and changes a place's artefacts and its status update: the one check. A project's are its work's, so for
 * those who do its work and not for a Viewer or a Planner, who have its tasks alone (adr-0231); a person's status
 * update is theirs alone. In a closed project they are read and never changed. Anyone else is told there is none.
 */
import { HttpError } from 'wasp/server'
import { projectStanding, type ProjectStanding } from '../projects/membership'
import { CLOSED_REFUSAL } from '../projects/closedProject'
import type { ArtefactOwner } from './holder'
import { ownerOfRow } from './holder'
import { findPlaceArtefact, type PlaceArtefactRow } from './rows'

export async function standingAt(owner: ArtefactOwner, userId: string): Promise<ProjectStanding> {
  if (owner.kind === 'person') return owner.id === userId ? 'works' : 'none'
  return projectStanding(owner.id, userId)
}

export const PLACE_ARTEFACT_NOT_FOUND = 'Artefact not found'

/** The artefact as this person may see it, or 404. */
export async function placeArtefactFor(id: unknown, userId: string): Promise<{ row: PlaceArtefactRow; mayChange: boolean }> {
  const row = await findPlaceArtefact(id)
  const standing = row ? await standingAt(ownerOfRow(row), userId) : 'none'
  if (!row || standing === 'none') throw new HttpError(404, PLACE_ARTEFACT_NOT_FOUND)
  return { row, mayChange: standing === 'works' }
}

export async function placeArtefactToChange(id: unknown, userId: string): Promise<PlaceArtefactRow> {
  const { row, mayChange } = await placeArtefactFor(id, userId)
  if (!mayChange) throw new HttpError(403, `${CLOSED_REFUSAL} Nothing was changed.`)
  return row
}
