/**
 * A place is where a secret or a variable belongs: a project, or a person's own storage (ADR-0060), written as the
 * library writes it (`workflows/placeAccess.ts`). The tables write it as `placeType` + `placeId`: `placeWhere`.
 */
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'
import type { WorkflowPlace } from '../workflows/placeAccess'

export type Place = WorkflowPlace

export { isWorkflowPlace as isPlace } from '../workflows/placeAccess'

export const placeWhere = (place: Place) => ({ placeType: place.type, placeId: place.id })

/** One of a place's environments: its own secrets and variables. A place alone is its Default one. */
export type Shelf = Place & { environment?: string }

export const environmentOf = (shelf: Shelf): string => shelf.environment ?? DEFAULT_ENVIRONMENT
export const shelfWhere = (shelf: Shelf) => ({ ...placeWhere(shelf), environment: environmentOf(shelf) })

/**
 * What a secret's value is bound to when it is encrypted: its own row's id and its place. A ciphertext copied into
 * another row, or the same row moved to another place or environment, then fails to decrypt instead of being used
 * (spec part 3, S1). Default is left out, as in every value written before there were environments.
 */
export function secretAssociatedData(secretId: string, place: Shelf): string {
  const environment = environmentOf(place)
  return `place-secret\u0000${secretId}\u0000${place.type}\u0000${place.id}${environment === DEFAULT_ENVIRONMENT ? '' : `\u0000${environment}`}`
}

/** A secret's name where several environments' are told apart: `KEY`, or `KEY (Production)`. */
export const labelOf = (name: string, environment: string): string => (environment === DEFAULT_ENVIRONMENT ? name : `${name} (${environment})`)

export function ofLabel(label: string): { name: string; environment: string } {
  const m = /^(\S+) \((.+)\)$/.exec(label)
  return m ? { name: m[1], environment: m[2] } : { name: label, environment: DEFAULT_ENVIRONMENT }
}
