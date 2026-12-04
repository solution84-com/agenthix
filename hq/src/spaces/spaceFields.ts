/**
 * A team space's name, key and description as stored (spaces spec §2, N9). The key is an address segment
 * (`/spaces/finance`), so it is lower case: letters, digits and single hyphens, starting with a letter. As a project's
 * key, it is unique and refused when reserved: `general` is General's, and every `person-…` key is a person space's.
 */
import { HttpError } from 'wasp/server'
import { MAX_PROJECT_DESCRIPTION_LENGTH, MAX_PROJECT_NAME_LENGTH } from '../projects/projectFields'
import { GENERAL_SPACE_KEY } from './defaultSpaces'

const NOTHING_CHANGED = 'Nothing was changed.'
const KEY_FORM = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
export const MIN_SPACE_KEY_LENGTH = 2
export const MAX_SPACE_KEY_LENGTH = 32

export function checkedSpaceName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed) throw new HttpError(400, `A space needs a name. ${NOTHING_CHANGED}`)
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) {
    throw new HttpError(400, `A space's name is at most ${MAX_PROJECT_NAME_LENGTH} characters. ${NOTHING_CHANGED}`)
  }
  return trimmed
}

/** Left out, cleared (empty or null, stored as none), or text that is not long. */
export function checkedSpaceDescription(description: unknown): string | null | undefined {
  if (description === undefined) return undefined
  if (description === null) return null
  if (typeof description !== 'string') throw new HttpError(400, `A space's description must be text. ${NOTHING_CHANGED}`)
  if (description.length > MAX_PROJECT_DESCRIPTION_LENGTH) {
    throw new HttpError(400, `A space's description is at most ${MAX_PROJECT_DESCRIPTION_LENGTH} characters. ${NOTHING_CHANGED}`)
  }
  return description.trim() || null
}

export function isReservedSpaceKey(key: string): boolean {
  return key === GENERAL_SPACE_KEY || key.startsWith('person-')
}

/** The key as stored, lower-cased; refused when malformed or reserved. Whether it is free is the database's to say. */
export function checkedSpaceKey(key: unknown): string {
  const k = typeof key === 'string' ? key.trim().toLowerCase() : ''
  if (k.length < MIN_SPACE_KEY_LENGTH || k.length > MAX_SPACE_KEY_LENGTH || !KEY_FORM.test(k)) {
    throw new HttpError(
      400,
      `A space's key is ${MIN_SPACE_KEY_LENGTH} to ${MAX_SPACE_KEY_LENGTH} lower-case letters, digits and single hyphens, ` +
        `starting with a letter, such as "finance". ${NOTHING_CHANGED}`,
    )
  }
  if (isReservedSpaceKey(k)) {
    throw new HttpError(400, `A space can't have the key "${k}": it is kept for the spaces hq makes itself. Choose a different key. ${NOTHING_CHANGED}`)
  }
  return k
}

export function keyTakenRefusal(key: string): HttpError {
  return new HttpError(409, `The key "${key}" is already in use by another space. Choose a different key. ${NOTHING_CHANGED}`)
}
